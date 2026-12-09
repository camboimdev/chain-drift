/**
 * Serra do Cipó's scenery: the plateau the track runs on, the valley around
 * it, the river, the campo rupestre (pale quartzite outcrops, golden grass,
 * twisted cerrado trees, canela-de-ema) and the ridges of the Espinhaço on
 * the horizon. Heights come from terrain.ts, the same function the car
 * drives on.
 */

import { useLayoutEffect, useMemo, useRef, type Ref } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Track } from "./track";
import { fbm, nearestSample, POND_RADIUS, RIVER_HALF, riverOf, terrainHeight } from "./terrain";

/** Haze at the horizon: fog, sky and the farthest ridge all fade into it. */
export const HAZE = "#E9E3D5";
const SKY_TOP = "#86A9C2";
const SUN_GLOW = "#F6E7C8";
/** Where the sun sits: low in the north-west, late afternoon. */
export const SUN_DIR = new THREE.Vector3(-0.62, 0.36, -0.7).normalize();

const GRASS = new THREE.Color("#9A7E42");
const GRASS_PALE = new THREE.Color("#B49A58");
const GRASS_GREEN = new THREE.Color("#6E7444");
const ROCK = new THREE.Color("#A9A396");
const DIRT = new THREE.Color("#8E7552");
const BANK = new THREE.Color("#4C5A36");
const VALLEY = new THREE.Color("#66764F");

/** Seeded generator so the scenery is the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Grid coordinates: fine over the plateau, stretching out towards the far valley. */
function axis(min: number, max: number, step: number, reach: number): number[] {
  const out: number[] = [];
  for (let v = min; v < max; v += step) out.push(v);
  out.push(max);
  let s = step;
  let lo = min;
  let hi = max;
  const before: number[] = [];
  while (hi - max < reach) {
    s *= 1.17;
    lo -= s;
    hi += s;
    before.push(lo);
    out.push(hi);
  }
  return [...before.reverse(), ...out];
}

interface Ground {
  geometry: THREE.BufferGeometry;
}

const grounds = new WeakMap<Track, Ground>();

/** The terrain mesh, built once per track (it outlives restarts). */
function groundOf(track: Track): Ground {
  const cached = grounds.get(track);
  if (cached) return cached;
  const xs0 = track.samples.map((p) => p.x);
  const zs0 = track.samples.map((p) => p.z);
  const margin = 280;
  const xs = axis(Math.min(...xs0) - margin, Math.max(...xs0) + margin, 5, 2400);
  const zs = axis(Math.min(...zs0) - margin, Math.max(...zs0) + margin, 5, 2400);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const dist = new Float32Array(nx * nz);
  const river = riverOf(track);
  const riverD = new Float32Array(nx * nz).fill(1e6);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = xs[i];
      const z = zs[j];
      const near = nearestSample(track, x, z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = terrainHeight(track, x, z, near);
      pos[k * 3 + 2] = z;
      dist[k] = near.d;
    }
  }
  if (river) {
    // Distance to the water, only to colour the banks.
    for (let k = 0; k < nx * nz; k++) {
      const x = pos[k * 3];
      const z = pos[k * 3 + 2];
      let best = 1e6;
      for (let p = 0; p < river.points.length; p += 2) {
        const q = river.points[p];
        best = Math.min(best, (q.x - x) ** 2 + (q.z - z) ** 2);
      }
      riverD[k] = Math.sqrt(best);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  const normals = g.getAttribute("normal") as THREE.BufferAttribute;
  const col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  const hw = track.halfWidth;
  for (let k = 0; k < nx * nz; k++) {
    const x = pos[k * 3];
    const y = pos[k * 3 + 1];
    const z = pos[k * 3 + 2];
    const d = dist[k];
    const patch = fbm(x / 35, z / 35, 3);
    c.copy(GRASS).lerp(GRASS_PALE, Math.max(0, patch - 0.45) * 2.2);
    c.lerp(GRASS_GREEN, Math.max(0, 0.5 - fbm(x / 140 + 4, z / 140, 2)) * 1.4);
    // The valley floor is greener and wetter than the plateau.
    c.lerp(VALLEY, Math.min(1, Math.max(0, -y - 30) / 50));
    // Bare quartzite where the ground is steep.
    const steep = 1 - normals.getY(k);
    c.lerp(ROCK, Math.min(1, Math.max(0, steep - 0.08) * 4));
    // Worn dirt along the edge of the road.
    if (d < hw + 4.5) c.lerp(DIRT, Math.min(1, (hw + 4.5 - d) / 2.5) * 0.85);
    if (riverD[k] < RIVER_HALF + 10) c.lerp(BANK, Math.min(1, (RIVER_HALF + 10 - riverD[k]) / 8) * 0.8);
    col[k * 3] = c.r;
    col[k * 3 + 1] = c.g;
    col[k * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const ground = { geometry: g };
  grounds.set(track, ground);
  return ground;
}

export function Terrain({ track }: { track: Track }) {
  const { geometry } = groundOf(track);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors roughness={1} envMapIntensity={0.25} />
    </mesh>
  );
}

/** The river as a ribbon on its water level, and the pond it rises from. */
export function Water({ track }: { track: Track }) {
  const geometry = useMemo(() => {
    const river = riverOf(track);
    if (!river) return null;
    const { points, water } = river;
    const pos: number[] = [];
    const idx: number[] = [];
    const half = RIVER_HALF + 1.5;
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      const p = points[i];
      pos.push(p.x + nx * half, water[i], p.z + nz * half, p.x - nx * half, water[i], p.z - nz * half);
      if (i < points.length - 1) {
        const k = i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    // Pond: a fan around the source.
    const centre = pos.length / 3;
    const src = points[0];
    pos.push(src.x, water[0], src.z);
    const ring = 40;
    for (let i = 0; i <= ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      pos.push(src.x + Math.cos(a) * (POND_RADIUS + 1), water[0], src.z + Math.sin(a) * (POND_RADIUS + 1));
      if (i < ring) idx.push(centre, centre + 2 + i, centre + 1 + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [track]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#7F9EA4" roughness={0.12} metalness={0.25} side={THREE.DoubleSide} />
    </mesh>
  );
}

interface Placed {
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
  kind: "rock" | "tree" | "riverTree" | "canela" | "tuft";
}

/** Scatters the campo rupestre over the plateau, keeping clear of road and water. */
function placeScenery(track: Track): Placed[] {
  const r = rng(track.def.id * 31 + 5);
  const river = riverOf(track);
  const hw = track.halfWidth;
  const out: Placed[] = [];
  const xs = track.samples.map((p) => p.x);
  const zs = track.samples.map((p) => p.z);
  const x0 = Math.min(...xs) - 320;
  const x1 = Math.max(...xs) + 320;
  const z0 = Math.min(...zs) - 320;
  const z1 = Math.max(...zs) + 320;
  const riverDist = (x: number, z: number) => {
    if (!river) return Infinity;
    let best = Infinity;
    for (let p = 0; p < river.points.length; p += 2) {
      const q = river.points[p];
      best = Math.min(best, (q.x - x) ** 2 + (q.z - z) ** 2);
    }
    const src = river.points[0];
    return Math.min(Math.sqrt(best) - RIVER_HALF, Math.hypot(src.x - x, src.z - z) - POND_RADIUS);
  };
  const put = (x: number, z: number, kind: Placed["kind"], s: number, minRoad: number) => {
    const near = nearestSample(track, x, z);
    if (near.d < hw + minRoad) return;
    const rd = riverDist(x, z);
    if (rd < 3) return;
    if (kind === "riverTree" && rd > 26) return;
    out.push({ x, y: terrainHeight(track, x, z, near), z, s, rot: r() * Math.PI * 2, kind });
  };

  // Outcrops: clusters of tilted quartzite slabs where the noise says so.
  for (let x = x0; x < x1; x += 7) {
    for (let z = z0; z < z1; z += 7) {
      const m = fbm(x / 70 + 11, z / 70 - 4, 3);
      if (m > 0.6 && r() < (m - 0.6) * 5) put(x + r() * 6, z + r() * 6, "rock", 0.7 + r() * 1.6 + (m - 0.6) * 4, 7);
    }
  }
  // Cerrado trees: sparse, a little denser in the hollows.
  for (let i = 0; i < 1400; i++) {
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    if (fbm(x / 120, z / 120 + 9, 2) > 0.52) put(x, z, "tree", 0.7 + r() * 0.8, 6);
  }
  // Gallery forest along the river.
  if (river) {
    for (let p = 0; p < river.points.length; p++) {
      for (const side of [-1, 1]) {
        if (r() > 0.75) continue;
        const q = river.points[p];
        const off = RIVER_HALF + 4 + r() * 16;
        const a = r() * Math.PI * 2;
        put(q.x + Math.cos(a) * off * side, q.z + Math.sin(a) * off * side, "riverTree", 0.9 + r() * 0.9, 6);
      }
    }
  }
  // Canela-de-ema, the plant of the Cipó, in loose groups.
  for (let i = 0; i < 1600; i++) {
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    if (fbm(x / 50 - 3, z / 50 + 1, 2) > 0.55) put(x, z, "canela", 0.7 + r() * 0.7, 4);
  }
  // Grass tufts close to the road: they give the speed something to read against.
  const { samples, tangents } = track;
  for (let i = 0; i < samples.length; i += 1) {
    for (let k = 0; k < 2; k++) {
      const side = r() > 0.5 ? 1 : -1;
      const off = hw + 3 + r() * r() * 40;
      const t = tangents[i];
      put(samples[i].x - t.z * off * side + r() * 2, samples[i].z + t.x * off * side + r() * 2, "tuft", 0.6 + r() * 0.9, 2.5);
    }
  }
  return out;
}

function Instances({
  items,
  geometry,
  color,
  vary,
  transform,
  doubleSided = false,
}: {
  items: Placed[];
  geometry: THREE.BufferGeometry;
  color: string;
  vary: number;
  transform: (p: Placed, m: THREE.Matrix4) => void;
  doubleSided?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const base = new THREE.Color(color);
    const c = new THREE.Color();
    const r = rng(items.length + 7);
    items.forEach((p, i) => {
      transform(p, m);
      mesh.setMatrixAt(i, m);
      const k = 1 + (r() - 0.5) * vary;
      mesh.setColorAt(i, c.copy(base).multiplyScalar(k));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items, color, vary, transform]);
  return (
    <instancedMesh ref={ref as Ref<THREE.InstancedMesh>} args={[geometry, undefined, items.length]} frustumCulled={false}>
      <meshStandardMaterial flatShading roughness={1} envMapIntensity={0.25} side={doubleSided ? THREE.DoubleSide : THREE.FrontSide} />
    </instancedMesh>
  );
}

const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const sc = new THREE.Vector3();

/** Quartzite strata dip the same way across the serra. */
const STRATA = new THREE.Euler(0.42, 0, 0.18);

const rockAt = (p: Placed, m: THREE.Matrix4) => {
  e.set(STRATA.x + Math.sin(p.rot) * 0.15, p.rot * 0.3 + 0.9, STRATA.z + Math.cos(p.rot * 3) * 0.15);
  q.setFromEuler(e);
  m.compose(v.set(p.x, p.y + p.s * 0.25, p.z), q, sc.set(p.s * (1.6 + Math.sin(p.rot * 5) * 0.6), p.s * 0.9, p.s * 1.2));
};
const trunkAt = (p: Placed, m: THREE.Matrix4) => {
  e.set(Math.sin(p.rot) * 0.18, p.rot, Math.cos(p.rot) * 0.18);
  q.setFromEuler(e);
  const h = p.kind === "riverTree" ? 2.4 : 1.6;
  m.compose(v.set(p.x, p.y + h * p.s * 0.5, p.z), q, sc.set(p.s, p.s * h, p.s));
};
const crownAt = (p: Placed, m: THREE.Matrix4) => {
  e.set(0, p.rot, 0);
  q.setFromEuler(e);
  const tall = p.kind === "riverTree";
  const h = tall ? 2.4 : 1.6;
  const w = tall ? 2.8 : 2.8;
  m.compose(
    v.set(p.x + Math.sin(p.rot) * 0.3 * p.s, p.y + h * p.s + (tall ? 1.4 : 0.6) * p.s, p.z),
    q,
    sc.set(w * p.s, (tall ? 2 : 1.2) * p.s, w * p.s * 0.85),
  );
};
const canelaAt = (p: Placed, m: THREE.Matrix4) => {
  e.set(Math.sin(p.rot) * 0.12, p.rot, Math.cos(p.rot) * 0.12);
  q.setFromEuler(e);
  m.compose(v.set(p.x, p.y, p.z), q, sc.set(p.s, p.s, p.s));
};
const tuftAt = (p: Placed, m: THREE.Matrix4) => {
  e.set(0, p.rot, 0);
  q.setFromEuler(e);
  m.compose(v.set(p.x, p.y - 0.05, p.z), q, sc.set(p.s * 1.3, p.s, p.s * 1.3));
};

/** Canela-de-ema: a dark fibrous stem topped by a tuft of spiky leaves. */
function canelaGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.06, 0.1, 1.3, 5);
  stem.translate(0, 0.65, 0);
  const top = new THREE.ConeGeometry(0.45, 0.55, 7);
  top.rotateX(Math.PI);
  top.translate(0, 1.45, 0);
  const merged = mergeGeometries([stem, top]);
  return merged;
}

/** A clump of grass: thin blades fanning out and leaning from one root. */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const r = rng(17);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + r() * 0.5;
    const lean = 0.12 + r() * 0.25;
    const h = 0.45 + r() * 0.35;
    const w = 0.05;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    // Base across the blade, tip out and up.
    pos.push(-cz * w, 0, cx * w, cz * w, 0, -cx * w, cx * lean, h, cz * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Concatenates non-indexed copies of simple geometries. */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const p of parts) {
    const flat = p.index ? p.toNonIndexed() : p;
    pos.push(...(flat.getAttribute("position").array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function Scenery({ track }: { track: Track }) {
  const groups = useMemo(() => {
    const all = placeScenery(track);
    return {
      rocks: all.filter((p) => p.kind === "rock"),
      trees: all.filter((p) => p.kind === "tree" || p.kind === "riverTree"),
      dryTrees: all.filter((p) => p.kind === "tree"),
      riverTrees: all.filter((p) => p.kind === "riverTree"),
      canela: all.filter((p) => p.kind === "canela"),
      tufts: all.filter((p) => p.kind === "tuft"),
    };
  }, [track]);
  const geo = useMemo(
    () => ({
      rock: new THREE.BoxGeometry(1, 1, 1),
      trunk: new THREE.CylinderGeometry(0.1, 0.16, 1, 5),
      crown: new THREE.IcosahedronGeometry(0.5, 0),
      canela: canelaGeometry(),
      tuft: tuftGeometry(),
    }),
    [],
  );
  return (
    <group>
      <Instances items={groups.rocks} geometry={geo.rock} color="#C2BCAF" vary={0.3} transform={rockAt} />
      <Instances items={groups.trees} geometry={geo.trunk} color="#5A4C3E" vary={0.2} transform={trunkAt} />
      <Instances items={groups.dryTrees} geometry={geo.crown} color="#7A7A52" vary={0.25} transform={crownAt} />
      <Instances items={groups.riverTrees} geometry={geo.crown} color="#566B47" vary={0.25} transform={crownAt} />
      <Instances items={groups.canela} geometry={geo.canela} color="#3F3A30" vary={0.3} transform={canelaAt} />
      <Instances items={groups.tufts} geometry={geo.tuft} color="#9C8146" vary={0.35} transform={tuftAt} doubleSided />
    </group>
  );
}

/** A ridge line as an elevation angle (radians) around the compass. */
function ridgeProfile(seed: number, low: number, high: number, sharp: number) {
  return (a: number) => {
    const x = Math.cos(a) * 6 + seed;
    const z = Math.sin(a) * 6 - seed;
    const n = fbm(x, z, 5);
    const crest = Math.pow(n, sharp);
    return low + (high - low) * crest;
  };
}

const RIDGES = [
  { radius: 3300, low: 0.03, high: 0.13, sharp: 1.5, seed: 3, color: "#CDD2CF" },
  { radius: 3200, low: 0.015, high: 0.08, sharp: 1.8, seed: 21, color: "#AEB8B4" },
  { radius: 3100, low: 0.005, high: 0.045, sharp: 2.1, seed: 47, color: "#8F9C93" },
];

/** Sky dome and layered ridges, centred on the camera so they sit at the horizon. */
export function Horizon() {
  const group = useRef<THREE.Group>(null);
  const { sky, ridges } = useMemo(() => {
    const skyGeo = new THREE.SphereGeometry(3600, 48, 24);
    const pos = skyGeo.getAttribute("position") as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const haze = new THREE.Color(HAZE);
    const top = new THREE.Color(SKY_TOP);
    const glow = new THREE.Color(SUN_GLOW);
    const c = new THREE.Color();
    const dir = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      const up = Math.max(0, dir.y);
      c.copy(haze).lerp(top, Math.pow(up, 0.55));
      const sun = Math.max(0, dir.dot(SUN_DIR));
      c.lerp(glow, Math.pow(sun, 6) * 0.85);
      if (dir.y < 0) c.copy(haze);
      col.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));

    const ridgeGeos = RIDGES.map((rd) => {
      const profile = ridgeProfile(rd.seed, rd.low, rd.high, rd.sharp);
      const segs = 720;
      const p: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = Math.cos(a) * rd.radius;
        const z = Math.sin(a) * rd.radius;
        p.push(x, -600, z, x, Math.tan(profile(a)) * rd.radius, z);
        if (i < segs) {
          const k = i * 2;
          idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(idx);
      return { geometry: g, color: rd.color };
    });
    return { sky: skyGeo, ridges: ridgeGeos };
  }, []);

  useFrame(({ camera }) => {
    group.current?.position.set(camera.position.x, camera.position.y, camera.position.z);
  });

  return (
    <group ref={group}>
      <mesh geometry={sky} renderOrder={-3}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
      </mesh>
      {ridges.map((r, i) => (
        <mesh key={i} geometry={r.geometry} renderOrder={-2 + i * 0.1}>
          <meshBasicMaterial color={r.color} side={THREE.DoubleSide} fog={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
