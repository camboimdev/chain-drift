/**
 * Shared helpers for things built along the road: strips that follow the
 * centreline, bend radii, and runs of samples that share a property.
 * The track is evenly resampled, so a count of samples is a distance.
 */

import * as THREE from "three";
import type { Track } from "./track";

/** Metres between two centreline samples. */
export const stepOf = (track: Track) => track.length / track.samples.length;

/** Samples covering a distance in metres. */
export const samplesIn = (track: Track, metres: number) => Math.max(1, Math.round(metres / stepOf(track)));

/** Yaw that turns a plane's face back along the direction of travel, towards an oncoming driver. */
export const facing = (t: { x: number; z: number }) => Math.atan2(-t.x, -t.z);

/**
 * A strip between two cross-section points (offset right of the centreline,
 * height above the road) over samples from..to (may run past the ends of the
 * loop). UVs: u across the strip, v in metres along the road divided by `tile`.
 */
export function strip(track: Track, from: number, to: number, a: [number, number], b: [number, number], tile = 1) {
  const { samples, tangents, heights } = track;
  const n = samples.length;
  const step = stepOf(track);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let k = 0, i = from; i <= to; i++, k++) {
    const j = ((i % n) + n) % n;
    const p = samples[j];
    const t = tangents[j];
    const y = heights[j];
    pos.push(p.x - t.z * a[0], y + a[1], p.z + t.x * a[0], p.x - t.z * b[0], y + b[1], p.z + t.x * b[0]);
    const v = (k * step) / tile;
    uv.push(0, v, 1, v);
    if (i < to) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Strips along a whole cross-section profile (a polyline of offset/height points). */
export function profile(track: Track, from: number, to: number, points: [number, number][]) {
  return points.slice(1).map((p, i) => strip(track, from, to, points[i], p));
}

/**
 * Signed bend radius at each sample, from how much the heading turns over
 * `span` metres either side. Positive turns right.
 */
export function bendRadii(track: Track, span = 8): number[] {
  const { tangents } = track;
  const n = tangents.length;
  const k = samplesIn(track, span);
  const len = 2 * k * stepOf(track);
  return tangents.map((_, i) => {
    const a = tangents[(i - k + n) % n];
    const b = tangents[(i + k) % n];
    const cross = a.x * b.z - a.z * b.x;
    const turn = Math.atan2(Math.abs(cross), a.x * b.x + a.z * b.z);
    return (Math.sign(cross) || 1) * (len / Math.max(1e-6, turn));
  });
}

/** Contiguous runs [first, last] of samples where `flag` holds, grown by `pad` samples. Runs may wrap. */
export function runsOf(flags: boolean[], pad = 0): [number, number][] {
  const n = flags.length;
  const start = flags.findIndex((f) => !f);
  if (start < 0) return [[0, n - 1]];
  const out: [number, number][] = [];
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (flags[i] && !flags[(i - 1 + n) % n]) {
      let j = i;
      while (flags[(j + 1) % n]) j++;
      out.push([i - pad, j + pad]);
    }
  }
  return out;
}

/** Samples within `metres` of any flagged sample, along the road. */
export function grow(flags: boolean[], samples: number): boolean[] {
  const n = flags.length;
  const out = new Array<boolean>(n).fill(false);
  flags.forEach((f, i) => {
    if (!f) return;
    for (let k = -samples; k <= samples; k++) out[(i + k + n) % n] = true;
  });
  return out;
}

/** Seeded generator so roadside details are the same on every visit. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

export function canvasTexture(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
