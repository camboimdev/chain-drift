/**
 * The ground the track runs over: one height function that physics and
 * rendering share, so the car sits exactly on what the player sees.
 *
 * The road sets the heights. Around it the ground follows the road loosely,
 * gets rougher further out, and falls away into a valley past the plateau,
 * which leaves the horizon open. A river is cut into the ground and the road
 * crosses it on a bridge. Everything is seeded, so every visit is the same.
 */

import { locate, type Track, type Vec2 } from "./track";

/** Every COARSE-th centreline sample is used for global searches and the base field. */
const COARSE = 12;
/** The flat road surface reaches past the edge of the tarmac by the kerb. */
export const SHOULDER = 1.3;
/** Ground under the road sits this far below it, so it never shows through. */
const UNDER_ROAD = 0.08;
/** River: water this far below the bed's surroundings, bed this far under the water. */
const RIVER_CUT = 2.4;
const RIVER_BED = 1.1;
export const RIVER_HALF = 6;
const RIVER_BANK = 16;
export const POND_RADIUS = 24;

export interface Nearest {
  index: number;
  /** Distance to that centreline sample, metres. */
  d: number;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Polynomial smooth minimum: like Math.min with the corner rounded over k metres. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

function hash(ix: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** Fractal noise in 0..1. */
export function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x, z) * amp;
    norm += amp;
    x = x * 2.03 + 17.1;
    z = z * 2.03 - 9.4;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Nearest centreline sample from anywhere: a coarse scan, then a fine one around the winner. */
export function nearestSample(track: Track, x: number, z: number): Nearest {
  const { samples } = track;
  const n = samples.length;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i += COARSE) {
    const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const hit = locate(track, x, z, best, COARSE);
  const p = samples[hit.index];
  return { index: hit.index, d: Math.hypot(p.x - x, p.z - z) };
}

/** Road height blended over the nearby centreline, so the ground has no seams between stretches. */
function baseField(track: Track, x: number, z: number): number {
  const { samples, heights } = track;
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < samples.length; i += COARSE) {
    const d2 = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2 + 400;
    const w = 1 / (d2 * d2);
    sum += heights[i] * w;
    weight += w;
  }
  return sum / weight;
}

/** The ground before the river is cut into it. */
function landHeight(track: Track, x: number, z: number, near: Nearest): number {
  const hw = track.halfWidth;
  const d = near.d;
  const roadY = track.heights[near.index];
  const rough = (fbm(x / 90, z / 90) - 0.5) * 2;
  const amp = 0.8 + 8 * smoothstep(hw + 6, 150, d);
  // Rocky hills on parts of the plateau rim frame the track and leave gaps to the horizon.
  const rim = Math.max(0, fbm(x / 260 - 5, z / 260 + 2, 3) - 0.47) * 110 * smoothstep(70, 230, d) * (1 - smoothstep(330, 520, d));
  const plateau = -95 * smoothstep(260, 620, d);
  const farHills = 80 * fbm(x / 520 + 7, z / 520 + 3, 3) * smoothstep(700, 1300, d);
  const ground = baseField(track, x, z) + rough * amp + rim + plateau + farHills;
  const w = smoothstep(hw + SHOULDER + 0.2, hw + 18, d);
  return roadY - UNDER_ROAD + (ground - roadY + UNDER_ROAD) * w;
}

export interface River {
  /** Densified centreline, upstream first. */
  points: Vec2[];
  /** Water surface at each point, never rising downstream. */
  water: number[];
  /** Bounds of everything the river cuts, to skip the search far from it. */
  box: { x0: number; x1: number; z0: number; z1: number };
}

const rivers = new WeakMap<Track, River | null>();

/** The river's course and water level, computed once per track. */
export function riverOf(track: Track): River | null {
  if (rivers.has(track)) return rivers.get(track) ?? null;
  const course = track.def.river;
  let river: River | null = null;
  if (course && course.length > 1) {
    const points: Vec2[] = [];
    for (let i = 0; i < course.length - 1; i++) {
      const a = course[i];
      const b = course[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4));
      for (let s = 0; s < steps; s++) points.push({ x: a.x + ((b.x - a.x) * s) / steps, z: a.z + ((b.z - a.z) * s) / steps });
    }
    points.push(course[course.length - 1]);
    const water: number[] = [];
    let level = Infinity;
    for (const p of points) {
      level = Math.min(level, landHeight(track, p.x, p.z, nearestSample(track, p.x, p.z)) - RIVER_CUT);
      water.push(level);
    }
    const reach = RIVER_BANK + POND_RADIUS + 4;
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    const box = { x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, z0: Math.min(...zs) - reach, z1: Math.max(...zs) + reach };
    river = { points, water, box };
  }
  rivers.set(track, river);
  return river;
}

/** Distance to the river and the water level beside that spot. */
function riverAt(river: River, x: number, z: number): { d: number; water: number } {
  const { points, water } = river;
  let bestD = Infinity;
  let bestW = water[0];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < bestD) {
      bestD = d;
      bestW = water[i] + (water[i + 1] - water[i]) * t;
    }
  }
  // The river rises from a pond at its source.
  const src = points[0];
  const pond = Math.hypot(src.x - x, src.z - z) - (POND_RADIUS - RIVER_HALF);
  if (pond < bestD) {
    bestD = Math.max(0, pond);
    bestW = water[0];
  }
  return { d: bestD, water: bestW };
}

/** Ground height anywhere, given the nearest centreline sample. */
export function terrainHeight(track: Track, x: number, z: number, near: Nearest): number {
  const land = landHeight(track, x, z, near);
  const river = riverOf(track);
  if (!river) return land;
  const { box } = river;
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return land;
  const r = riverAt(river, x, z);
  if (r.d > RIVER_BANK + 4) return land;
  const bank = r.water - RIVER_BED + 5 * smoothstep(RIVER_HALF - 2, RIVER_BANK, r.d) ** 1.5;
  return smin(land, bank, 1.5);
}

export interface SurfaceHit {
  y: number;
  index: number;
  onRoad: boolean;
}

/** Height under a point: the road where there is road, the ground elsewhere. */
export function surfaceAt(track: Track, x: number, z: number, hint: number, window = 60): SurfaceHit {
  const hit = locate(track, x, z, hint, window);
  const { samples, tangents, heights } = track;
  const n = samples.length;
  const i = hit.index;
  const p = samples[i];
  if (Math.abs(hit.offset) <= track.halfWidth + SHOULDER) {
    const t = tangents[i];
    const along = (x - p.x) * t.x + (z - p.z) * t.z;
    const j = (i + (along >= 0 ? 1 : -1) + n) % n;
    const seg = Math.hypot(samples[j].x - p.x, samples[j].z - p.z) || 1;
    return { y: heights[i] + (heights[j] - heights[i]) * Math.min(1, Math.abs(along) / seg), index: i, onRoad: true };
  }
  const near = { index: i, d: Math.hypot(p.x - x, p.z - z) };
  return { y: terrainHeight(track, x, z, near), index: i, onRoad: false };
}

export interface Pose {
  y: number;
  /** Nose-up angle, radians. */
  pitch: number;
  /** Right-side-up angle, radians. */
  roll: number;
}

const HALF_BASE = 1.35;
const HALF_TRACK = 0.82;
const MAX_TILT = 0.6;

/** How a car standing at (x, z) facing `heading` sits on the surface. */
export function poseOn(track: Track, x: number, z: number, heading: number, hint: number): Pose {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const at = (f: number, l: number) => surfaceAt(track, x + c * f - s * l, z + s * f + c * l, hint, 16).y;
  const front = at(HALF_BASE, 0);
  const back = at(-HALF_BASE, 0);
  const right = at(0, HALF_TRACK);
  const left = at(0, -HALF_TRACK);
  const clampTilt = (a: number) => Math.min(MAX_TILT, Math.max(-MAX_TILT, a));
  return {
    y: (front + back + right + left) / 4,
    pitch: clampTilt(Math.atan2(front - back, 2 * HALF_BASE)),
    roll: clampTilt(Math.atan2(right - left, 2 * HALF_TRACK)),
  };
}
