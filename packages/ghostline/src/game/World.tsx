import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as THREE from "three";
import type { Track } from "./track";
import { terrainHeight } from "./terrain";
import { INK, PAPER, ACCENT } from "../theme";

const ROAD = "#2A2926";
const CONCRETE = "#DAD5CA";
/** Layers on the road sit a hair above each other so they never fight. */
const LIFT = { road: 0.03, line: 0.045, kerb: 0.05, start: 0.055 };

function ribbon(track: Track, inner: number, outer: number, lift: number, colorAt?: (i: number) => THREE.Color) {
  const { samples, tangents, heights } = track;
  const n = samples.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const t = tangents[i];
    const nx = -t.z;
    const nz = t.x;
    const y = heights[i] + lift;
    pos.push(p.x + nx * inner, y, p.z + nz * inner, p.x + nx * outer, y, p.z + nz * outer);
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

/** A strip between two (offset, height-above-road) edges over a run of samples. */
function strip(track: Track, from: number, to: number, a: [number, number], b: [number, number]) {
  const { samples, tangents, heights } = track;
  const n = samples.length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0, i = from; i <= to; i++, k++) {
    const j = (i + n) % n;
    const p = samples[j];
    const t = tangents[j];
    const y = heights[j];
    pos.push(p.x - t.z * a[0], y + a[1], p.z + t.x * a[0], p.x - t.z * b[0], y + b[1], p.z + t.x * b[0]);
    if (i < to) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function TrackMesh({ track }: { track: Track }) {
  const hw = track.halfWidth;
  const { road, left, right, centre, start } = useMemo(() => {
    const red = new THREE.Color(ACCENT);
    const white = new THREE.Color(PAPER);
    const asphalt = new THREE.Color(ROAD);
    const kerb = (i: number) => (Math.floor(i / 6) % 2 ? red : white);
    const n = track.samples.length;
    return {
      road: ribbon(track, -hw, hw, LIFT.road),
      left: ribbon(track, -hw - 1.2, -hw, LIFT.kerb, kerb),
      right: ribbon(track, hw, hw + 1.2, LIFT.kerb, kerb),
      centre: ribbon(track, -0.15, 0.15, LIFT.line, (i) => (Math.floor(i / 8) % 2 ? white : asphalt)),
      start: strip(track, n - 1, n + 1, [-hw, LIFT.start], [hw, LIFT.start]),
    };
  }, [track, hw]);

  return (
    <group>
      <mesh geometry={road}>
        <meshStandardMaterial color={ROAD} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={left}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={right}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={centre}>
        <meshStandardMaterial vertexColors roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={start}>
        <meshStandardMaterial color={PAPER} side={THREE.DoubleSide} />
      </mesh>
      <StartGantry track={track} />
      <Bridges track={track} />
      <Chevrons track={track} />
    </group>
  );
}

function bannerTexture(text: string, w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = INK;
  g.fillRect(0, 0, w, h);
  g.fillStyle = ACCENT;
  g.fillRect(0, h - 8, w, 8);
  g.fillStyle = PAPER;
  g.font = `700 ${Math.round(h * 0.42)}px 'JetBrains Mono', monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h * 0.47);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Yaw that turns a plane's face back along the direction of travel. */
const facing = (t: { x: number; z: number }) => Math.atan2(-t.x, -t.z);

function StartGantry({ track }: { track: Track }) {
  const p = track.samples[0];
  const t = track.tangents[0];
  const y = track.heights[0];
  const hw = track.halfWidth + 2;
  const nx = -t.z;
  const nz = t.x;
  const yaw = facing(t);
  const banner = useMemo(() => bannerTexture(`GHOSTLINE · ${track.def.name.toUpperCase()}`, 1024, 96), [track]);
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[p.x + nx * hw * s, y + 4.5, p.z + nz * hw * s]}>
          <boxGeometry args={[0.6, 9, 0.6]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      ))}
      <group position={[p.x, y + 9.2, p.z]} rotation={[0, yaw, 0]}>
        <mesh>
          <boxGeometry args={[hw * 2 + 0.6, 1.3, 0.8]} />
          <meshStandardMaterial color={INK} />
        </mesh>
        {[1, -1].map((s) => (
          <mesh key={s} position={[0, 0, 0.41 * s]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[hw * 2 + 0.4, 1.2]} />
            <meshBasicMaterial map={banner} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Where the ground drops away under the road, the road becomes a bridge with parapets. */
function Bridges({ track }: { track: Track }) {
  const parts = useMemo(() => {
    const { samples, heights } = track;
    const n = samples.length;
    const over = samples.map((p, i) => terrainHeight(track, p.x, p.z, { index: i, d: 0 }) < heights[i] - 0.8);
    const runs: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      if (over[i] && !over[(i - 1 + n) % n]) {
        let j = i;
        while (over[(j + 1) % n] && j - i < n) j++;
        runs.push([i - 8, j + 8]);
      }
    }
    const hw = track.halfWidth;
    const edge = hw + 1.25;
    const deck = -1.3;
    return runs.flatMap(([a, b]) => [
      { g: strip(track, a, b, [-edge, deck], [edge, deck]), color: CONCRETE },
      ...[-1, 1].flatMap((s) => [
        { g: strip(track, a, b, [edge * s, deck], [edge * s, 0.06]), color: CONCRETE },
        { g: strip(track, a, b, [(edge + 0.05) * s, 0], [(edge + 0.05) * s, 0.95]), color: CONCRETE },
        { g: strip(track, a, b, [(edge - 0.3) * s, 0.95], [(edge + 0.05) * s, 0.95]), color: INK },
        { g: strip(track, a, b, [(edge - 0.3) * s, 0.06], [(edge - 0.3) * s, 0.95]), color: CONCRETE },
      ]),
    ]);
  }, [track]);
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.g}>
          <meshStandardMaterial color={p.color} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function chevronTexture(right: boolean): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = ACCENT;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = PAPER;
  g.lineWidth = 22;
  g.lineJoin = "miter";
  for (let k = 0; k < 2; k++) {
    const x = 70 + k * 80;
    const d = right ? 1 : -1;
    g.beginPath();
    g.moveTo(x - 22 * d, 22);
    g.lineTo(x + 22 * d, h / 2);
    g.lineTo(x - 22 * d, h - 22);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Red chevron boards on the outside of the tightest bends. */
function Chevrons({ track }: { track: Track }) {
  const boards = useMemo(() => {
    const { samples, tangents } = track;
    const n = samples.length;
    const stepLen = track.length / n;
    const span = Math.round(8 / stepLen);
    const out: { x: number; y: number; z: number; yaw: number; right: boolean }[] = [];
    let last = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = tangents[(i - span + n) % n];
      const b = tangents[(i + span) % n];
      const cross = a.x * b.z - a.z * b.x;
      const turn = Math.atan2(Math.abs(cross), a.x * b.x + a.z * b.z);
      const radius = (2 * span * stepLen) / Math.max(1e-6, turn);
      if (radius > 30 || i - last < Math.round(11 / stepLen)) continue;
      last = i;
      const right = cross > 0;
      const off = (track.halfWidth + 4) * (right ? -1 : 1);
      const t = tangents[i];
      const x = samples[i].x - t.z * off;
      const z = samples[i].z + t.x * off;
      out.push({ x, z, y: terrainHeight(track, x, z, { index: i, d: Math.abs(off) }), yaw: facing(t) + (right ? -0.35 : 0.35), right });
    }
    return out;
  }, [track]);
  const tex = useMemo(() => ({ right: chevronTexture(true), left: chevronTexture(false) }), []);
  return (
    <group>
      {boards.map((b, i) => (
        <group key={i} position={[b.x, b.y, b.z]} rotation={[0, b.yaw, 0]}>
          <mesh position={[0, 1.55, 0]}>
            <planeGeometry args={[2.2, 1.1]} />
            <meshStandardMaterial map={b.right ? tex.right : tex.left} side={THREE.DoubleSide} />
          </mesh>
          {[-0.8, 0.8].map((x) => (
            <mesh key={x} position={[x, 0.55, -0.03]}>
              <boxGeometry args={[0.08, 1.1, 0.08]} />
              <meshStandardMaterial color={INK} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Soft studio reflections so metallic and chrome paint read as such. */
export function StudioEnvironment() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}
