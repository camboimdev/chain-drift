/**
 * The silhouettes of the three Ghostline cars, as numbers. A body is lofted
 * from these: a plan view with rounded corners, a shoulder line that runs
 * from tail to nose, cross-sections that tuck in at the top, and a glass
 * cabin sitting on the shoulders. Each car gets its own proportions so they
 * read apart at a glance.
 *
 * Lengths are metres. `u` runs from the tail (0) to the nose (1).
 */

export interface CabinShape {
  /** Where the rear glass starts and the windscreen ends, in u. */
  rear: number;
  front: number;
  /** Roof height above the ground at ride height 0. */
  roof: number;
  /** Share of the cabin's length taken by the windscreen and the rear glass. */
  screen: number;
  backlight: number;
  /** Cabin width as a share of the body's at the shoulders, and its tuck at the roof. */
  width: number;
  tuck: number;
}

export interface BodyShape {
  length: number;
  width: number;
  wheelbase: number;
  /** Centre of the wheelbase ahead of the body's centre. */
  axleShift: number;
  /** Sill height above the ground at ride height 0. */
  sill: number;
  /** Shoulder line: [u, height] from tail to nose. */
  shoulder: [number, number][];
  /** Plan-view corner roundness, rear and front: higher is squarer. */
  planRear: number;
  planFront: number;
  /** Cross-section squareness and how much the sides tuck in towards the top. */
  section: number;
  tumble: number;
  cabin: CabinShape;
}

export const SHAPES: Record<string, BodyShape> = {
  // Mira GT: long bonnet, low fastback roof, cabin set back. A grand tourer.
  mira: {
    length: 4.42,
    width: 1.86,
    wheelbase: 2.68,
    axleShift: -0.06,
    sill: 0.24,
    shoulder: [
      [0, 0.66],
      [0.04, 0.84],
      [0.12, 0.9],
      [0.3, 0.9],
      [0.5, 0.87],
      [0.72, 0.82],
      [0.9, 0.76],
      [0.98, 0.64],
      [1, 0.5],
    ],
    planRear: 7,
    planFront: 5,
    section: 3.2,
    tumble: 0.1,
    cabin: { rear: 0.12, front: 0.66, roof: 1.27, screen: 0.36, backlight: 0.4, width: 0.88, tuck: 0.24 },
  },
  // Sora R: short, upright hot hatch with a long roof and a chopped tail.
  sora: {
    length: 4.02,
    width: 1.8,
    wheelbase: 2.56,
    axleShift: 0.02,
    sill: 0.26,
    shoulder: [
      [0, 0.72],
      [0.025, 0.9],
      [0.1, 0.93],
      [0.4, 0.92],
      [0.68, 0.88],
      [0.86, 0.82],
      [0.97, 0.68],
      [1, 0.54],
    ],
    planRear: 9,
    planFront: 5.5,
    section: 3.6,
    tumble: 0.12,
    cabin: { rear: 0.05, front: 0.7, roof: 1.39, screen: 0.32, backlight: 0.14, width: 0.87, tuck: 0.2 },
  },
  // Ondo 4: long, square-shouldered four-door with a proper boot.
  ondo: {
    length: 4.64,
    width: 1.88,
    wheelbase: 2.8,
    axleShift: 0,
    sill: 0.25,
    shoulder: [
      [0, 0.74],
      [0.03, 0.9],
      [0.08, 0.95],
      [0.22, 0.95],
      [0.4, 0.93],
      [0.74, 0.9],
      [0.93, 0.85],
      [0.99, 0.74],
      [1, 0.6],
    ],
    planRear: 10,
    planFront: 7,
    section: 4.5,
    tumble: 0.08,
    cabin: { rear: 0.2, front: 0.66, roof: 1.33, screen: 0.3, backlight: 0.3, width: 0.88, tuck: 0.2 },
  },
};

export function shapeFor(carId: string): BodyShape {
  return SHAPES[carId] ?? SHAPES.mira;
}

/** Catmull-Rom through the control points, clamped at the ends. */
export function profile(points: [number, number][], u: number): number {
  if (u <= points[0][0]) return points[0][1];
  const last = points.length - 1;
  if (u >= points[last][0]) return points[last][1];
  let i = 0;
  while (points[i + 1][0] < u) i++;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(last, i + 2)];
  const t = (u - p1[0]) / (p2[0] - p1[0]);
  // Tangents scaled to the segment so uneven spacing does not overshoot.
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * (p2[0] - p1[0]);
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * (p2[0] - p1[0]);
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
