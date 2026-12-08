import { useLayoutEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import type { Track } from "./track";
import { INK, PAPER, ACCENT } from "../theme";

const ROAD = "#2A2926";
const GROUND = "#D6D0C2";

/** Seeded generator so the scenery is the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ribbon(track: Track, inner: number, outer: number, colorAt?: (i: number) => THREE.Color) {
  const { samples, tangents } = track;
  const n = samples.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const t = tangents[i];
    const nx = -t.z;
    const nz = t.x;
    pos.push(p.x + nx * inner, 0, p.z + nz * inner, p.x + nx * outer, 0, p.z + nz * outer);
    if (colorAt) {
      const c = colorAt(i);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const a = i * 2;
    const b = ((i + 1) % n) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (colorAt) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function TrackMesh({ track }: { track: Track }) {
  const hw = track.halfWidth;
  const { road, left, right, centre } = useMemo(() => {
    const red = new THREE.Color(ACCENT);
    const white = new THREE.Color(PAPER);
    const asphalt = new THREE.Color(ROAD);
    const kerb = (i: number) => (Math.floor(i / 6) % 2 ? red : white);
    return {
      road: ribbon(track, -hw, hw),
      left: ribbon(track, -hw - 1.2, -hw, kerb),
      right: ribbon(track, hw, hw + 1.2, kerb),
      centre: ribbon(track, -0.15, 0.15, (i) => (Math.floor(i / 8) % 2 ? white : asphalt)),
    };
  }, [track, hw]);

  const start = track.samples[0];
  const t = track.tangents[0];

  return (
    <group>
      <mesh geometry={road}>
        <meshStandardMaterial color={ROAD} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={left} position={[0, 0.02, 0]}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={right} position={[0, 0.02, 0]}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={centre} position={[0, 0.01, 0]}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[start.x, 0.03, start.z]} rotation={[-Math.PI / 2, 0, -Math.atan2(t.z, t.x)]}>
        <planeGeometry args={[2, hw * 2]} />
        <meshStandardMaterial color={PAPER} />
      </mesh>
      <StartGantry track={track} />
    </group>
  );
}

function StartGantry({ track }: { track: Track }) {
  const p = track.samples[0];
  const t = track.tangents[0];
  const hw = track.halfWidth + 2;
  const nx = -t.z;
  const nz = t.x;
  const heading = Math.atan2(t.z, t.x);
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[p.x + nx * hw * s, 3, p.z + nz * hw * s]}>
          <boxGeometry args={[0.6, 6, 0.6]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      ))}
      <mesh position={[p.x, 6.2, p.z]} rotation={[0, -heading, 0]}>
        <boxGeometry args={[0.8, 1.2, hw * 2 + 0.6]} />
        <meshStandardMaterial color={INK} />
      </mesh>
    </group>
  );
}

export function Ground() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
      <planeGeometry args={[4000, 4000]} />
      <meshStandardMaterial color={GROUND} roughness={1} />
    </mesh>
  );
}

/** Low cones and rocks scattered off the road, plus distant hills. */
export function Scenery({ track }: { track: Track }) {
  const trees = useRef<THREE.InstancedMesh>(null);
  const rocks = useRef<THREE.InstancedMesh>(null);

  const placements = useMemo(() => {
    const r = rng(track.def.id);
    const out: { x: number; z: number; s: number; rock: boolean }[] = [];
    const { samples } = track;
    for (let i = 0; i < samples.length; i += 3) {
      if (r() > 0.55) continue;
      const p = samples[i];
      const t = track.tangents[i];
      const side = r() > 0.5 ? 1 : -1;
      const off = track.halfWidth + 6 + r() * 70;
      const x = p.x - t.z * off * side;
      const z = p.z + t.x * off * side;
      // Skip spots that land on another stretch of road.
      const clear = samples.every((q, j) => j % 8 !== 0 || (q.x - x) ** 2 + (q.z - z) ** 2 > (track.halfWidth + 5) ** 2);
      if (clear) out.push({ x, z, s: 0.6 + r() * 1.2, rock: r() > 0.7 });
    }
    return out;
  }, [track]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let ti = 0;
    let ri = 0;
    for (const p of placements) {
      if (p.rock) {
        m.compose(new THREE.Vector3(p.x, p.s * 0.6, p.z), q, new THREE.Vector3(p.s * 2, p.s * 1.2, p.s * 1.6));
        rocks.current?.setMatrixAt(ri++, m);
      } else {
        m.compose(new THREE.Vector3(p.x, p.s * 4, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
        trees.current?.setMatrixAt(ti++, m);
      }
    }
    if (trees.current) {
      trees.current.count = ti;
      trees.current.instanceMatrix.needsUpdate = true;
    }
    if (rocks.current) {
      rocks.current.count = ri;
      rocks.current.instanceMatrix.needsUpdate = true;
    }
  }, [placements]);

  const hills = useMemo(() => {
    const r = rng(track.def.id * 7 + 1);
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + r() * 0.3;
      const d = 900 + r() * 400;
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, w: 180 + r() * 260, h: 60 + r() * 140 };
    });
  }, [track]);

  return (
    <group>
      <instancedMesh ref={trees as Ref<THREE.InstancedMesh>} args={[undefined, undefined, placements.length]}>
        <coneGeometry args={[2.2, 8, 6]} />
        <meshStandardMaterial color="#5E6B55" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={rocks as Ref<THREE.InstancedMesh>} args={[undefined, undefined, placements.length]}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#B9B2A3" flatShading roughness={1} />
      </instancedMesh>
      {hills.map((h, i) => (
        <mesh key={i} position={[h.x, 0, h.z]} scale={[h.w, h.h, h.w]}>
          <coneGeometry args={[1, 1, 5]} />
          <meshStandardMaterial color="#C9C2B2" flatShading roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** The car body; built along +x, which is heading 0 in the physics. */
export function CarModel({ ghost = false, innerRef }: { ghost?: boolean; innerRef?: Ref<THREE.Group> }) {
  const body = ghost ? ACCENT : PAPER;
  const dark = ghost ? ACCENT : INK;
  const mat = ghost ? { transparent: true, opacity: 0.38, depthWrite: false } : {};
  return (
    <group ref={innerRef}>
      <mesh position={[0, 0.75, 0]}>
        <boxGeometry args={[4.3, 0.6, 1.9]} />
        <meshStandardMaterial color={body} roughness={0.5} {...mat} />
      </mesh>
      <mesh position={[-0.3, 1.3, 0]}>
        <boxGeometry args={[2, 0.55, 1.6]} />
        <meshStandardMaterial color={dark} roughness={0.3} {...mat} />
      </mesh>
      <mesh position={[-2.05, 1.25, 0]}>
        <boxGeometry args={[0.3, 0.12, 1.9]} />
        <meshStandardMaterial color={dark} {...mat} />
      </mesh>
      {!ghost && (
        <mesh position={[0, 1.06, 0]}>
          <boxGeometry args={[4.32, 0.05, 0.35]} />
          <meshStandardMaterial color={ACCENT} />
        </mesh>
      )}
      {[
        [1.35, 0.95],
        [1.35, -0.95],
        [-1.35, 0.95],
        [-1.35, -0.95],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.42, z]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 14]} />
          <meshStandardMaterial color={dark} {...mat} />
        </mesh>
      ))}
    </group>
  );
}
