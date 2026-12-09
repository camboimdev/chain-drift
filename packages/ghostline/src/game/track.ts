/**
 * A closed track built from a few control points.
 *
 * The centreline is a closed Catmull-Rom spline sampled into a dense polyline.
 * Everything else (progress, sectors, off-road, ghost deltas, the height of
 * the road) is measured against that polyline, so physics and rendering agree
 * on one shape.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackPoint extends Vec2 {
  /** Road height in metres. Omitted means flat at 0. */
  y?: number;
}

export interface TrackDef {
  id: number;
  name: string;
  /** Control points in metres, in driving order. */
  points: TrackPoint[];
  halfWidth: number;
  /** A river crossing the scenery, upstream first. The road bridges it. */
  river?: Vec2[];
}

export interface Track {
  def: TrackDef;
  /** Dense centreline samples. */
  samples: Vec2[];
  /** Unit tangent at each sample. */
  tangents: Vec2[];
  /** Road height at each sample, metres. The road is flat across. */
  heights: number[];
  /** Distance from the start line to each sample, in metres. */
  dist: number[];
  length: number;
  halfWidth: number;
  /** Sample indices where sector 2 and sector 3 begin. */
  sectorStarts: [number, number];
}

const SAMPLES = 2400;

function catmullRom(p0: TrackPoint, p1: TrackPoint, p2: TrackPoint, p3: TrackPoint, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return {
    x: f(p0.x, p1.x, p2.x, p3.x),
    z: f(p0.z, p1.z, p2.z, p3.z),
    y: f(p0.y ?? 0, p1.y ?? 0, p2.y ?? 0, p3.y ?? 0),
  };
}

export function buildTrack(def: TrackDef): Track {
  const pts = def.points;
  const n = pts.length;
  // Sample the spline densely, then resample at even spacing, so that a
  // number of samples means the same distance everywhere on the track.
  const dense: { x: number; z: number; y: number }[] = [];
  const perSeg = Math.ceil((SAMPLES * 8) / n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) dense.push(catmullRom(p0, p1, p2, p3, s / perSeg));
  }
  dense.push(dense[0]);
  const run: number[] = [0];
  for (let i = 1; i < dense.length; i++) run.push(run[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z));
  const length = run[run.length - 1];

  const raw: Vec2[] = [];
  const heights: number[] = [];
  const dist: number[] = [];
  for (let k = 0, j = 0; k < SAMPLES; k++) {
    const d = (k / SAMPLES) * length;
    while (run[j + 1] < d) j++;
    const f = (d - run[j]) / (run[j + 1] - run[j] || 1);
    const a = dense[j];
    const b = dense[j + 1];
    raw.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
    heights.push(a.y + (b.y - a.y) * f);
    dist.push(d);
  }

  const tangents = raw.map((_, i) => {
    const a = raw[(i - 1 + raw.length) % raw.length];
    const b = raw[(i + 1) % raw.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  });

  const third = length / 3;
  const s2 = dist.findIndex((d) => d >= third);
  const s3 = dist.findIndex((d) => d >= 2 * third);

  return { def, samples: raw, tangents, heights, dist, length, halfWidth: def.halfWidth, sectorStarts: [s2, s3] };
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
