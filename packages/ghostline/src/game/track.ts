/**
 * A closed track built from a few control points.
 *
 * The centreline is a closed Catmull-Rom spline sampled into a dense polyline.
 * Everything else (progress, sectors, off-road, ghost deltas) is measured
 * against that polyline, so physics and rendering agree on one shape.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackDef {
  id: number;
  name: string;
  /** Control points in metres, in driving order. */
  points: Vec2[];
  halfWidth: number;
}

export interface Track {
  def: TrackDef;
  /** Dense centreline samples. */
  samples: Vec2[];
  /** Unit tangent at each sample. */
  tangents: Vec2[];
  /** Distance from the start line to each sample, in metres. */
  dist: number[];
  length: number;
  halfWidth: number;
  /** Sample indices where sector 2 and sector 3 begin. */
  sectorStarts: [number, number];
}

const SAMPLES = 2400;

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

export function buildTrack(def: TrackDef): Track {
  const pts = def.points;
  const n = pts.length;
  const raw: Vec2[] = [];
  const perSeg = Math.ceil(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) raw.push(catmullRom(p0, p1, p2, p3, s / perSeg));
  }

  const dist: number[] = [0];
  for (let i = 1; i < raw.length; i++) {
    dist.push(dist[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  }
  const last = raw[raw.length - 1];
  const length = dist[dist.length - 1] + Math.hypot(raw[0].x - last.x, raw[0].z - last.z);

  const tangents = raw.map((_, i) => {
    const a = raw[(i - 1 + raw.length) % raw.length];
    const b = raw[(i + 1) % raw.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  });

  const third = length / 3;
  const s2 = dist.findIndex((d) => d >= third);
  const s3 = dist.findIndex((d) => d >= 2 * third);

  return { def, samples: raw, tangents, dist, length, halfWidth: def.halfWidth, sectorStarts: [s2, s3] };
}

export interface TrackHit {
  index: number;
  /** Signed lateral offset from the centreline, in metres. */
  offset: number;
  /** Distance along the track at the nearest sample. */
  along: number;
}

/**
 * Nearest centreline sample, searched in a window around the previous one.
 * Cars move a few metres per step, so a local search is exact and cheap.
 */
export function locate(track: Track, x: number, z: number, hint: number, window = 60): TrackHit {
  const { samples } = track;
  const n = samples.length;
  let best = hint;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (hint + k + n) % n;
    const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const t = track.tangents[best];
  const dx = x - samples[best].x;
  const dz = z - samples[best].z;
  const offset = dx * -t.z + dz * t.x;
  return { index: best, offset, along: track.dist[best] };
}

/** Full scan, for the first lookup when there is no hint. */
export function locateGlobal(track: Track, x: number, z: number): TrackHit {
  return locate(track, x, z, 0, Math.ceil(track.samples.length / 2));
}
