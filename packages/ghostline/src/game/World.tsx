import { useLayoutEffect, useMemo, useRef, type ReactNode, type Ref } from "react";
import { useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as THREE from "three";
import type { Track } from "./track";
import { terrainHeight } from "./terrain";
import { bendRadii, canvas, canvasTexture, facing, grow, profile, rng, runsOf, samplesIn, strip } from "./roadGeometry";

const CONCRETE = "#CFCBC2";
const STEEL = "#AEB3B5";
const SIGN_GREEN = "#1F5E3B";
const LINE_WHITE = "#ECE9E1";
const LINE_YELLOW = "#E8B91E";
/** Layers on the road sit a hair above each other so they never fight. */
const LIFT = { road: 0.03, line: 0.04, start: 0.045, studs: 0.05 };
/** Lanes end at the white edge line; the paved shoulder runs on to the edge of the road. */
export const EDGE_LINE = 4.3;
/** Metres of road one tile of the asphalt texture covers. */
const ROAD_TILE = 48;
const CENTRE_HALF = 0.2;

/**
 * Asphalt seen from above, one tile 16 m wide: aggregate, polished wheel
 * tracks, an older paved shoulder, patches, cracks and the white edge lines.
 */
function asphaltTexture(halfWidth: number): THREE.CanvasTexture {
  const W = 512;
  const H = 1536;
  const pxPerM = W / (halfWidth * 2);
  const X = (m: number) => (m + halfWidth) * pxPerM;
  const [c, g] = canvas(W, H);
  const r = rng(99);
  g.fillStyle = "#3A3936";
  g.fillRect(0, 0, W, H);
  // The shoulders were laid earlier and have faded.
  g.fillStyle = "#4A4843";
  g.fillRect(0, 0, X(-EDGE_LINE - 0.2), H);
  g.fillRect(X(EDGE_LINE + 0.2), 0, W - X(EDGE_LINE + 0.2), H);
  // Aggregate: thousands of specks, light and dark.
  for (let i = 0; i < 60000; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? `rgba(200,196,186,${0.05 + r() * 0.14})` : `rgba(10,10,9,${0.08 + r() * 0.2})`;
    const s = r() < 0.9 ? 1 : 2;
    g.fillRect(r() * W, r() * H, s, s);
  }
  // Wheel tracks: tyres polish two dark bands in each lane.
  for (const lane of [-1, 1]) {
    for (const track of [1.1, 3.1]) {
      const x = X(lane * track);
      const grad = g.createLinearGradient(x - 0.5 * pxPerM, 0, x + 0.5 * pxPerM, 0);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.5, "rgba(12,12,11,0.22)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(x - 0.5 * pxPerM, 0, pxPerM, H);
    }
  }
  // Patches of newer and older tarmac, clear of the tile's ends so it repeats cleanly.
  for (let i = 0; i < 4; i++) {
    const w = (0.8 + r() * 1.6) * pxPerM;
    const h = (1.2 + r() * 3) * pxPerM;
    const x = X(-halfWidth + 0.5) + r() * (W - w - pxPerM);
    const y = 40 + r() * (H - h - 80);
    g.fillStyle = r() > 0.5 ? "rgba(20,20,19,0.16)" : "rgba(95,92,86,0.12)";
    g.fillRect(x, y, w, h);
    g.strokeStyle = "rgba(15,15,14,0.3)";
    g.lineWidth = 1.5;
    g.strokeRect(x, y, w, h);
  }
  // Cracks: a few meandering hairlines, most along the shoulder seam.
  g.strokeStyle = "rgba(14,14,13,0.65)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) {
    const seam = i < 5;
    let x = seam ? X((r() > 0.5 ? 1 : -1) * (EDGE_LINE + 0.25)) : r() * W;
    let y = 60 + r() * (H - 300);
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 14; k++) {
      x += seam ? (r() - 0.5) * 6 : (r() - 0.5) * 16;
      y += seam ? 8 + r() * 10 : (r() - 0.3) * 10;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Edge lines, a little worn.
  for (const side of [-1, 1]) {
    const x = X(side * EDGE_LINE) - 0.075 * pxPerM;
    g.fillStyle = LINE_WHITE;
    g.fillRect(x, 0, 0.15 * pxPerM, H);
    for (let i = 0; i < 220; i++) {
      g.fillStyle = `rgba(58,57,54,${0.3 + r() * 0.5})`;
      g.fillRect(x + r() * 0.15 * pxPerM, r() * H, 1 + r() * 2, 1 + r() * 3);
    }
  }
  return canvasTexture(c, true);
}

/** Yellow centre marking: a dashed single line or a double solid one, 0.4 m wide. */
function centreTexture(dashed: boolean): THREE.CanvasTexture {
  const W = 32;
  const H = dashed ? 512 : 64;
  const [c, g] = canvas(W, H);
  g.fillStyle = LINE_YELLOW;
  if (dashed) {
    // 4 m of paint every 12 m: the tile covers 12 m.
    g.fillRect(W * 0.35, 0, W * 0.3, H / 3);
  } else {
    g.fillRect(W * 0.08, 0, W * 0.3, H);
    g.fillRect(W * 0.62, 0, W * 0.3, H);
  }
  return canvasTexture(c, true);
}

function checkerTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 32);
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? "#151515" : LINE_WHITE;
      g.fillRect(i * 16, j * 16, 16, 16);
    }
  }
  return canvasTexture(c);
}

/** Overtaking is barred near bends and on the bridge. */
function noPassing(track: Track, bridge: boolean[]): boolean[] {
  const radii = bendRadii(track, 15);
  return grow(
    radii.map((r, i) => Math.abs(r) < 260 || bridge[i]),
    samplesIn(track, 60),
  );
}

function bridgeFlags(track: Track): boolean[] {
  return track.samples.map((p, i) => terrainHeight(track, p.x, p.z, { index: i, d: 0 }) < track.heights[i] - 0.8);
}

export function TrackMesh({ track }: { track: Track }) {
  const hw = track.halfWidth;
  const parts = useMemo(() => {
    const n = track.samples.length;
    const bridge = bridgeFlags(track);
    const solid = noPassing(track, bridge);
    const centre = (flags: boolean[], tex: THREE.Texture, tile: number) =>
      runsOf(flags).map(([a, b]) => ({ g: strip(track, a, b + 1, [-CENTRE_HALF, LIFT.line], [CENTRE_HALF, LIFT.line], tile), tex }));
    const dashed = centreTexture(true);
    const double = centreTexture(false);
    return {
      road: strip(track, 0, n, [-hw, LIFT.road], [hw, LIFT.road], ROAD_TILE),
      asphalt: asphaltTexture(hw),
      edges: [-1, 1].map((s) => strip(track, 0, n, [hw * s, LIFT.road], [hw * s, -0.18])),
      lines: [...centre(solid, double, 2), ...centre(solid.map((f) => !f), dashed, 12)],
      start: strip(track, -1, 1, [-hw, LIFT.start], [hw, LIFT.start], 1.9),
      checker: checkerTexture(),
      bridge,
    };
  }, [track, hw]);

  return (
    <group>
      <mesh geometry={parts.road}>
        <meshStandardMaterial map={parts.asphalt} roughness={0.92} envMapIntensity={0.3} />
      </mesh>
      {parts.edges.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#34332F" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {parts.lines.map((l, i) => (
        <mesh key={i} geometry={l.g}>
          <meshStandardMaterial map={l.tex} transparent alphaTest={0.01} roughness={0.7} envMapIntensity={0.3} depthWrite={false} />
        </mesh>
      ))}
      <mesh geometry={parts.start}>
        <meshStandardMaterial map={parts.checker} roughness={0.7} envMapIntensity={0.3} />
      </mesh>
      <StartGantry track={track} />
      <Bridges track={track} bridge={parts.bridge} />
      <Guardrails track={track} bridge={parts.bridge} />
      <Studs track={track} />
    </group>
  );
}

function gantryTexture(name: string): THREE.CanvasTexture {
  const W = 1024;
  const H = 240;
  const [c, g] = canvas(W, H);
  g.fillStyle = SIGN_GREEN;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = LINE_WHITE;
  g.lineWidth = 7;
  g.strokeRect(12, 12, W - 24, H - 24);
  g.fillStyle = LINE_WHITE;
  g.textBaseline = "middle";
  g.font = "700 92px 'JetBrains Mono', monospace";
  g.fillText("GHOSTLINE", 54, 98);
  g.font = "600 42px 'JetBrains Mono', monospace";
  g.fillText(`${name.toUpperCase()} · LARGADA`, 58, 178);
  // Up arrow on the right, as on a lane sign.
  g.beginPath();
  g.moveTo(W - 120, 50);
  g.lineTo(W - 64, 112);
  g.lineTo(W - 100, 112);
  g.lineTo(W - 100, 192);
  g.lineTo(W - 140, 192);
  g.lineTo(W - 140, 112);
  g.lineTo(W - 176, 112);
  g.closePath();
  g.fill();
  return canvasTexture(c);
}

/** An overhead green sign on a steel portal marks the start and finish. */
function StartGantry({ track }: { track: Track }) {
  const p = track.samples[0];
  const t = track.tangents[0];
  const y = track.heights[0];
  const span = track.halfWidth + 1.4;
  const yaw = facing(t);
  const board = useMemo(() => gantryTexture(track.def.name), [track]);
  return (
    <group position={[p.x, y, p.z]} rotation={[0, yaw, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[span * s, 3.6, 0]}>
          <cylinderGeometry args={[0.22, 0.26, 7.2, 10]} />
          <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {[6.7, 7.5].map((h) => (
        <mesh key={h} position={[0, h, 0.35]}>
          <boxGeometry args={[span * 2, 0.14, 0.14]} />
          <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      <group position={[3, 7.1, 0]}>
        <mesh>
          <boxGeometry args={[9.6, 2.25, 0.12]} />
          <meshStandardMaterial color="#9A9E9F" metalness={0.5} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.07]}>
          <planeGeometry args={[9.6, 2.25]} />
          <meshStandardMaterial map={board} roughness={0.6} envMapIntensity={0.3} />
        </mesh>
      </group>
    </group>
  );
}

/** New Jersey barrier profile, from the road edge outwards: offset, height. */
const NEW_JERSEY: [number, number][] = [
  [0, 0],
  [0.05, 0.08],
  [0.2, 0.33],
  [0.27, 0.82],
  [0.42, 0.82],
  [0.42, -1.25],
];

/** Where the ground drops away under the road: a concrete deck with New Jersey barriers. */
function Bridges({ track, bridge }: { track: Track; bridge: boolean[] }) {
  const parts = useMemo(() => {
    const hw = track.halfWidth;
    return runsOf(bridge, samplesIn(track, 8)).flatMap(([a, b]) => [
      strip(track, a, b, [-hw - 0.42, -1.25], [hw + 0.42, -1.25]),
      ...[-1, 1].flatMap((s) => profile(track, a, b, NEW_JERSEY.map(([o, h]) => [(hw + o) * s, h + LIFT.road] as [number, number]))),
    ]);
  }, [track, bridge]);
  return (
    <group>
      {parts.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={CONCRETE} roughness={0.95} side={THREE.DoubleSide} envMapIntensity={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/** W-beam cross-section, offset from the road edge and height. */
const W_BEAM: [number, number][] = [
  [1.0, 0.48],
  [0.93, 0.56],
  [1.0, 0.64],
  [0.93, 0.72],
  [1.0, 0.8],
];
const POST_EVERY = 4;
const DELINEATOR_EVERY = 25;

/**
 * Steel guardrails on the outside of bends, where the ground falls away
 * beside the road and on the approaches to the bridge; white delineator
 * posts everywhere else.
 */
function Guardrails({ track, bridge }: { track: Track; bridge: boolean[] }) {
  const { beams, posts, delineators } = useMemo(() => {
    const hw = track.halfWidth;
    const { samples, tangents, heights } = track;
    const radii = bendRadii(track, 12);
    const approach = grow(bridge, samplesIn(track, 45));
    const sides = [-1, 1].map((side) => {
      const flags = samples.map((p, i) => {
        if (bridge[i]) return false;
        const outside = Math.abs(radii[i]) < 70 && Math.sign(radii[i]) === -side;
        const t = tangents[i];
        const x = p.x - t.z * (hw + 5) * side;
        const z = p.z + t.x * (hw + 5) * side;
        const drop = heights[i] - terrainHeight(track, x, z, { index: i, d: hw + 5 }) > 1.3;
        return outside || drop || approach[i];
      });
      return { side, flags: grow(flags, samplesIn(track, 10)).map((f, i) => f && !bridge[i]) };
    });
    const beamGeos = sides.flatMap(({ side, flags }) =>
      runsOf(flags).flatMap(([a, b]) => profile(track, a, b, W_BEAM.map(([o, h]) => [(hw + o) * side, h] as [number, number]))),
    );
    const postAt: THREE.Matrix4[] = [];
    const delAt: THREE.Matrix4[] = [];
    const step = samplesIn(track, POST_EVERY);
    const delStep = samplesIn(track, DELINEATOR_EVERY);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (const { side, flags } of sides) {
      for (let i = 0; i < samples.length; i++) {
        const t = tangents[i];
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(t.z, t.x));
        const at = (off: number, h: number) => new THREE.Vector3(samples[i].x - t.z * off * side, heights[i] + h, samples[i].z + t.x * off * side);
        if (flags[i] && i % step === 0) postAt.push(m.clone().compose(at(hw + 1.07, 0.4), q, new THREE.Vector3(1, 1, 1)));
        if (!flags[i] && !bridge[i] && i % delStep === (side > 0 ? 0 : delStep >> 1)) delAt.push(m.clone().compose(at(hw + 0.9, 0.5), q, new THREE.Vector3(1, 1, 1)));
      }
    }
    return { beams: beamGeos, posts: postAt, delineators: delAt };
  }, [track, bridge]);

  return (
    <group>
      {beams.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={STEEL} metalness={0.75} roughness={0.32} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <Instanced matrices={posts} color="#7E8386" metalness={0.5}>
        <boxGeometry args={[0.12, 0.85, 0.16]} />
      </Instanced>
      <Instanced matrices={delineators} color="#F1EFEA">
        <boxGeometry args={[0.1, 1.0, 0.12]} />
      </Instanced>
      <Instanced matrices={delineators.map((m) => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.3, 0)))} color="#141414">
        <boxGeometry args={[0.105, 0.14, 0.125]} />
      </Instanced>
    </group>
  );
}

/** Reflective road studs: yellow on the centre line, white beside the edge lines. */
function Studs({ track }: { track: Track }) {
  const { yellow, white } = useMemo(() => {
    const { samples, tangents, heights } = track;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const yellowAt: THREE.Matrix4[] = [];
    const whiteAt: THREE.Matrix4[] = [];
    const step = samplesIn(track, 8);
    for (let i = 0; i < samples.length; i += step) {
      const t = tangents[i];
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(t.z, t.x));
      const at = (off: number) => new THREE.Vector3(samples[i].x - t.z * off, heights[i] + LIFT.studs, samples[i].z + t.x * off);
      yellowAt.push(m.clone().compose(at(0), q, one));
      if ((i / step) % 2 === 0) for (const s of [-1, 1]) whiteAt.push(m.clone().compose(at(s * (EDGE_LINE - 0.25)), q, one));
    }
    return { yellow: yellowAt, white: whiteAt };
  }, [track]);
  return (
    <group>
      <Instanced matrices={yellow} color={LINE_YELLOW} emissive={0.25}>
        <boxGeometry args={[0.1, 0.02, 0.1]} />
      </Instanced>
      <Instanced matrices={white} color={LINE_WHITE} emissive={0.2}>
        <boxGeometry args={[0.1, 0.02, 0.1]} />
      </Instanced>
    </group>
  );
}

export function Instanced({
  matrices,
  color,
  metalness = 0,
  emissive = 0,
  children,
}: {
  matrices: THREE.Matrix4[];
  color: string;
  metalness?: number;
  emissive?: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.count = matrices.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);
  return (
    <instancedMesh ref={ref as Ref<THREE.InstancedMesh>} args={[undefined, undefined, Math.max(1, matrices.length)]} frustumCulled={false}>
      {children}
      <meshStandardMaterial color={color} metalness={metalness} roughness={0.5} emissive={color} emissiveIntensity={emissive} envMapIntensity={0.4} />
    </instancedMesh>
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
