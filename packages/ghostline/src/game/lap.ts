/**
 * One timed lap: progress along the track, sector splits and the ghost
 * recording of the car that drove it.
 */

import { STEP, type CarState } from "./car";
import type { Track } from "./track";

export interface GhostFrame {
  /** Seconds since the start. */
  t: number;
  x: number;
  z: number;
  heading: number;
  /** Distance driven along the track, metres. */
  d: number;
}

export interface Ghost {
  name: string;
  lapTime: number;
  sectors: [number, number, number];
  frames: GhostFrame[];
}

/** Frames are kept at 20 Hz and interpolated on playback. */
const RECORD_EVERY = 6;

export class LapClock {
  steps = 0;
  /** Samples driven, unwrapped: n means one full lap. */
  private progress = 0;
  private lastIndex = 0;
  private splits: number[] = [];
  readonly frames: GhostFrame[] = [];
  finished = false;
  private readonly track: Track;

  constructor(track: Track) {
    this.track = track;
  }

  get time(): number {
    return this.steps * STEP;
  }

  /** Metres driven along the centreline since the start. */
  get distance(): number {
    const n = this.track.samples.length;
    const p = Math.max(0, this.progress);
    const laps = Math.floor(p / n);
    return laps * this.track.length + this.track.dist[p % n];
  }

  get sectorTimes(): number[] {
    return this.splits.map((t, i) => t - (i === 0 ? 0 : this.splits[i - 1]));
  }

  /** Call after every physics step. */
  tick(car: CarState): void {
    if (this.finished) return;
    this.steps++;
    const n = this.track.samples.length;
    let diff = car.trackIndex - this.lastIndex;
    if (diff < -n / 2) diff += n;
    if (diff > n / 2) diff -= n;
    this.progress += diff;
    this.lastIndex = car.trackIndex;

    const [s2, s3] = this.track.sectorStarts;
    if (this.splits.length === 0 && this.progress >= s2) this.splits.push(this.time);
    if (this.splits.length === 1 && this.progress >= s3) this.splits.push(this.time);
    if (this.splits.length === 2 && this.progress >= n) {
      this.splits.push(this.time);
      this.finished = true;
    }

    if (this.steps % RECORD_EVERY === 0 || this.finished) {
      this.frames.push({ t: this.time, x: car.x, z: car.z, heading: car.heading, d: this.distance });
    }
  }

  toGhost(name: string): Ghost {
    const s = this.sectorTimes;
    return { name, lapTime: this.time, sectors: [s[0], s[1], s[2]], frames: this.frames };
  }
}

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
}

/** Ghost pose at time t, interpolated between recorded frames. */
export function ghostPose(ghost: Ghost, t: number): GhostFrame {
  const f = ghost.frames;
  if (t <= f[0].t) return f[0];
  if (t >= f[f.length - 1].t) return f[f.length - 1];
  let lo = 0;
  let hi = f.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = f[lo];
  const b = f[hi];
  const k = (t - a.t) / (b.t - a.t);
  return {
    t,
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
    heading: lerpAngle(a.heading, b.heading, k),
    d: a.d + (b.d - a.d) * k,
  };
}

/** When the ghost had driven distance d, in seconds. */
export function ghostTimeAt(ghost: Ghost, d: number): number {
  const f = ghost.frames;
  if (d <= f[0].d) return f[0].t;
  if (d >= f[f.length - 1].d) return f[f.length - 1].t;
  let lo = 0;
  let hi = f.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f[mid].d <= d) lo = mid;
    else hi = mid;
  }
  const a = f[lo];
  const b = f[hi];
  const span = b.d - a.d;
  return span <= 0 ? a.t : a.t + ((d - a.d) / span) * (b.t - a.t);
}

export function formatLap(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}

export function formatDelta(dt: number): string {
  const sign = dt < 0 ? "−" : "+";
  return `${sign}${Math.abs(dt).toFixed(2)} s`;
}
