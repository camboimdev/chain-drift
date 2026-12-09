/**
 * Geometry for the drawn cars, built from a BodyShape at load time: a smooth
 * lofted body, a glass cabin, decal skins for paint art and lights, and
 * turned wheels. Everything is procedural, so a car is a few thousand
 * triangles and no downloads.
 *
 * Frame: x forward, y up, z to the car's right; the body is centred on x = 0
 * with its wheels on the ground at y = 0.
 */

import * as THREE from "three";
import { profile, type BodyShape } from "./carShape";

const STATIONS = 120;
const RING = 44;
const CABIN_STATIONS = 48;
const CABIN_RING = 36;

export interface Fit {
  /** Body drop from ride height, metres (negative lowers). */
  ride: number;
  wheelRadius: number;
  /** Extra half-width over the arches: flares or a widebody kit. */
  flare: number;
  /** Rear deck kicks up into a spoiler. */
  ducktail: boolean;
}

/** The analytic body a build sits on: everything else is placed from it. */
export interface Body {
  shape: BodyShape;
  fit: Fit;
  axles: [number, number];
  archHalf: number;
  archTop: number;
  xAt(u: number): number;
  uAt(x: number): number;
  shoulder(u: number): number;
  bottom(u: number): number;
  /** Half-width of the body at u, before the section tucks in. */
  halfWidth(u: number): number;
  /** Half-width at u and height y (inside the section), or 0 outside it. */
  sideAt(u: number, y: number): number;
  flareBump(x: number): number;
}

const SECTION_BOTTOM = 2.6;
const sectionTop = (n: number) => n * 1.9;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function sPow(x: number, p: number): number {
  return Math.sign(x) * Math.pow(Math.abs(x), p);
}

export function makeBody(shape: BodyShape, fit: Fit): Body {
  const L = shape.length;
  const axles: [number, number] = [shape.axleShift + shape.wheelbase / 2, shape.axleShift - shape.wheelbase / 2];
  const archHalf = fit.wheelRadius + 0.1;
  const archTop = Math.max(2 * fit.wheelRadius + 0.06 + Math.min(0, fit.ride) * 0.4, fit.wheelRadius + 0.2);
  const xAt = (u: number) => -L / 2 + u * L;
  const uAt = (x: number) => (x + L / 2) / L;

  const flareBump = (x: number) => {
    let b = 0;
    for (const ax of axles) b = Math.max(b, Math.exp(-Math.pow(Math.abs(x - ax) / (archHalf * 1.05), 4)));
    return b;
  };
  const shoulder = (u: number) => {
    const kick = fit.ducktail ? 0.07 * smoothstep(0.14, 0.03, u) * smoothstep(0, 0.03, u) : 0;
    return profile(shape.shoulder, u) + kick + fit.ride;
  };
  const sill = (u: number) => shape.sill + 0.1 * smoothstep(0.9, 1, u) + 0.08 * smoothstep(0.08, 0, u) + fit.ride;
  const bottom = (u: number) => {
    const x = xAt(u);
    let y = sill(u);
    for (const ax of axles) {
      const d = Math.abs(x - ax);
      if (d < archHalf) y = Math.max(y, sill(u) + (archTop - sill(u)) * Math.sqrt(1 - (d / archHalf) ** 2));
    }
    return Math.min(y, shoulder(u) - 0.06);
  };
  const halfWidth = (u: number) => {
    const p = u < 0.5 ? shape.planRear : shape.planFront;
    const e = Math.abs(2 * u - 1);
    const plan = Math.pow(Math.max(0, 1 - Math.pow(e, p)), 1 / p);
    // Every car has a little muscle over its wheels; kits add more.
    return plan * (shape.width / 2) + (fit.flare + 0.028) * flareBump(xAt(u)) * plan;
  };
  // The section's own sill: the arches lift the bottom, but the side still
  // reaches down to the sill line beside them.
  const sideAt = (u: number, y: number) => {
    const lo = sill(u);
    const hi = shoulder(u);
    if (y < lo || y > hi) return 0;
    const yc = (lo + hi) / 2;
    const h = (hi - lo) / 2;
    const s = (y - yc) / h;
    const n = s > 0 ? sectionTop(shape.section) : SECTION_BOTTOM;
    const z = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), n)), 1 / n);
    return halfWidth(u) * z * (1 - shape.tumble * Math.max(0, s) ** 2);
  };

  return { shape, fit, axles, archHalf, archTop, xAt, uAt, shoulder, bottom, halfWidth, sideAt, flareBump };
}

/** A ring of points around one cross-section, starting at the bottom centre. */
function ring(halfW: number, lo: number, hi: number, n: number, tumble: number, count: number, out: number[][]) {
  const yc = (lo + hi) / 2;
  const h = (hi - lo) / 2;
  out.length = 0;
  for (let j = 0; j < count; j++) {
    const phi = -Math.PI / 2 + (j / count) * Math.PI * 2;
    // A crisp shoulder up top, a softer roll under the sills.
    const e = Math.sin(phi) > 0 ? sectionTop(n) : SECTION_BOTTOM;
    const s = sPow(Math.sin(phi), 2 / e);
    let z = sPow(Math.cos(phi), 2 / e) * halfW;
    z *= 1 - tumble * Math.max(0, s) ** 2 - 0.08 * Math.max(0, -s) ** 3;
    out.push([z, yc + h * s]);
  }
}

/**
 * Lofts the body. Vertex colours carry the paint (so panels can differ) and
 * darken the arch lips a touch; the material colour stays white.
 */
export function bodyGeometry(body: Body, panelColor: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry {
  const { shape } = body;
  const pos: number[] = [];
  const col: number[] = [];
  const pts: number[][] = [];
  for (let i = 0; i <= STATIONS; i++) {
    // Pack stations towards the nose and tail, where the shape turns fastest.
    const t = i / STATIONS;
    const u = 0.5 - 0.5 * Math.cos(Math.PI * t) * 0.35 + (t - 0.5) * 0.65;
    const x = body.xAt(u);
    const lo = body.bottom(u);
    const hi = body.shoulder(u);
    ring(body.halfWidth(u), lo, hi, shape.section, shape.tumble, RING, pts);
    for (const [z, y] of pts) {
      pos.push(x, y, z);
      const c = panelColor(x, y, z);
      col.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < STATIONS; i++) {
    for (let j = 0; j < RING; j++) {
      const a = i * RING + j;
      const b = i * RING + ((j + 1) % RING);
      const c = (i + 1) * RING + j;
      const d = (i + 1) * RING + ((j + 1) % RING);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const CABIN_GLASS = 0;
export const CABIN_ROOF = 1;
export const CABIN_PILLAR = 2;

/** The greenhouse: glass all round, a painted roof panel and blacked-out pillars. */
export function cabinGeometry(body: Body): THREE.BufferGeometry {
  const c = body.shape.cabin;
  const pos: number[] = [];
  const meta: { c: number; s: number; side: number }[] = [];
  for (let i = 0; i <= CABIN_STATIONS; i++) {
    const k = i / CABIN_STATIONS;
    const u = c.rear + (c.front - c.rear) * k;
    const x = body.xAt(u);
    const base = body.shoulder(u) - 0.035;
    let t = 1;
    if (k > 1 - c.screen) t = (1 - k) / c.screen;
    else if (k < c.backlight) t = k / c.backlight;
    const ease = 1 - Math.pow(1 - t, 2.4);
    const roof = c.roof + body.fit.ride - 0.025 * (2 * k - 1) ** 2;
    const top = base + (roof - base) * ease;
    const wBase = body.halfWidth(u) * (1 - body.shape.tumble) * c.width;
    const wTop = wBase * (1 - c.tuck);
    // Section from well inside the body up to the roof, rounded at the top.
    const h = Math.max(0.001, top - base);
    for (let j = 0; j < CABIN_RING; j++) {
      const phi = -Math.PI / 2 + (j / CABIN_RING) * Math.PI * 2;
      const s = sPow(Math.sin(phi), 2 / 4.2);
      const lift = Math.max(0, s);
      const w = wBase + (wTop - wBase) * lift;
      const z = sPow(Math.cos(phi), 2 / 4.2) * w * (s < 0 ? 0.9 : 1);
      const y = base + h * s;
      pos.push(x, y, z);
      meta.push({ c: k, s, side: Math.abs(z) / Math.max(w, 1e-6) });
    }
  }
  const glass: number[] = [];
  const roofIdx: number[] = [];
  const pillar: number[] = [];
  const mid = c.backlight + (1 - c.screen - c.backlight) * 0.55;
  for (let i = 0; i < CABIN_STATIONS; i++) {
    for (let j = 0; j < CABIN_RING; j++) {
      const a = i * CABIN_RING + j;
      const b = i * CABIN_RING + ((j + 1) % CABIN_RING);
      const cc = (i + 1) * CABIN_RING + j;
      const d = (i + 1) * CABIN_RING + ((j + 1) % CABIN_RING);
      const m = meta[a];
      const kMid = (m.c + meta[cc].c) / 2;
      const roofPanel = m.s > 0.9 && kMid > c.backlight + 0.03 && kMid < 1 - c.screen - 0.01;
      const side = m.s <= 0.9;
      const bPillar = side && Math.abs(kMid - mid) < 0.022;
      const aPillar = side && kMid > 1 - c.screen - 0.025 && kMid < 1 - c.screen + 0.01;
      const cPillar = side && kMid > c.backlight - 0.01 && kMid < c.backlight + 0.03;
      // The rear glass is inset: painted sail panels either side of it.
      const sail = kMid < c.backlight && m.s > 0.2 && m.side > 0.66;
      const list = roofPanel || sail ? roofIdx : bPillar || aPillar || cPillar ? pillar : glass;
      list.push(a, cc, b, b, cc, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...glass, ...roofIdx, ...pillar]);
  g.addGroup(0, glass.length, CABIN_GLASS);
  g.addGroup(glass.length, roofIdx.length, CABIN_ROOF);
  g.addGroup(glass.length + roofIdx.length, pillar.length, CABIN_PILLAR);
  g.computeVertexNormals();
  return g;
}

export type Face = "front" | "rear" | "left" | "right" | "top";

/**
 * A thin skin over the faces of `geometry` that point mostly one way, with
 * UVs projected flat from that side. Paint art and lights are drawn on
 * canvases and shown through these skins, so they follow the curves.
 */
export function decalGeometry(
  geometry: THREE.BufferGeometry,
  face: Face,
  uv: (p: THREE.Vector3) => [number, number],
  offset = 0.004,
): THREE.BufferGeometry {
  const posA = geometry.getAttribute("position");
  const norA = geometry.getAttribute("normal");
  const index = geometry.getIndex()!;
  const out: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const vn = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(posA, index.getX(t + k));
    e1.subVectors(p[1], p[0]);
    e2.subVectors(p[2], p[0]);
    n.crossVectors(e1, e2);
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    // Faces may belong to two skins near a corner; the art keeps clear of those.
    const hit =
      face === "front" ? n.x > 0.45 : face === "rear" ? n.x < -0.45 : face === "right" ? n.z > 0.3 && ay < 0.85 : face === "left" ? n.z < -0.3 && ay < 0.85 : n.y > 0.55 && ax < 0.7 && az < 0.7;
    void ax;
    if (!hit) continue;
    for (let k = 0; k < 3; k++) {
      vn.fromBufferAttribute(norA, index.getX(t + k));
      const q = p[k].clone().addScaledVector(vn, offset);
      out.push(q.x, q.y, q.z);
      nor.push(vn.x, vn.y, vn.z);
      uvs.push(...uv(p[k]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/** A box with rounded edges: a rounded rectangle extruded with a bevel. */
export function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const s = new THREE.Shape();
  const x = -w / 2 + rr;
  const y = -h / 2 + rr;
  const iw = w - 2 * rr;
  const ih = h - 2 * rr;
  s.moveTo(x, y);
  s.lineTo(x + iw, y);
  s.lineTo(x + iw, y + ih);
  s.lineTo(x, y + ih);
  s.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.001, d - 2 * rr),
    bevelEnabled: true,
    bevelThickness: rr,
    bevelSize: rr,
    bevelSegments: 3,
    curveSegments: 4,
  });
  g.translate(0, 0, -(d - 2 * rr) / 2);
  g.computeVertexNormals();
  return g;
}

/** A plate following the nose in plan, for splitters and lips. */
export function noseBlade(body: Body, from: number, reach: number, thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const steps = 24;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const u = from + (1 - from) * (i / steps);
    pts.push([body.xAt(u) + reach * (i / steps) ** 2, body.halfWidth(u) + reach * 0.4]);
  }
  s.moveTo(pts[0][0], -pts[0][1]);
  for (const [x, z] of pts) s.lineTo(x, -z);
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(pts[i][0], pts[i][1]);
  s.lineTo(pts[0][0] - 0.05, pts[0][1]);
  s.lineTo(pts[0][0] - 0.05, -pts[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Turns a cross-section profile [radius, axial] round the wheel's axis (z). */
function lathe(points: [number, number][], segments: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    points.map(([r, a]) => new THREE.Vector2(r, a)),
    segments,
  );
  g.rotateX(Math.PI / 2);
  return g;
}

/** A tyre with real sidewalls and rounded shoulders. Outer face towards +z. */
export function tyreGeometry(radius: number, rim: number, width: number): THREE.BufferGeometry {
  const w = width / 2;
  const sh = Math.min(0.045, (radius - rim) * 0.45);
  const pts: [number, number][] = [
    [rim + 0.005, w * 0.82],
    [rim + (radius - rim) * 0.35, w],
    [radius - sh, w * 0.98],
    [radius - sh * 0.3, w - sh * 0.3],
    [radius, w - sh],
    [radius, -w + sh],
    [radius - sh * 0.3, -w + sh * 0.3],
    [radius - sh, -w * 0.98],
    [rim + (radius - rim) * 0.35, -w],
    [rim + 0.005, -w * 0.82],
  ];
  // Lathe faces point outward when the profile climbs the axis.
  return lathe(pts.reverse(), 40);
}

/** Rim barrel with a lip; `dish` sets how far the face sits behind the lip. */
export function rimGeometry(rim: number, width: number, dish: number): THREE.BufferGeometry {
  const w = width / 2;
  const pts: [number, number][] = [
    [rim * 0.94, w - dish],
    [rim * 0.97, w - dish * 0.3],
    [rim * 0.97, w - 0.004],
    [rim + 0.012, w],
    [rim + 0.012, w - 0.02],
    [rim * 0.99, w - 0.03],
    [rim * 0.99, -w * 0.8],
  ];
  return lathe(pts, 36);
}

/** One spoke: tapered from hub to rim, extruded towards the viewer. */
export function spokeGeometry(inner: number, outer: number, hubW: number, rimW: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(inner, -hubW / 2);
  s.lineTo(outer, -rimW / 2);
  s.lineTo(outer, rimW / 2);
  s.lineTo(inner, hubW / 2);
  s.lineTo(inner, -hubW / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  g.computeVertexNormals();
  return g;
}

/** An airfoil wing section extruded across the car. */
export function wingGeometry(chord: number, thick: number, span: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 16;
  // NACA-like thickness, flat underside lifted slightly at the trailing edge.
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const yt = 5 * thick * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4);
    const x = chord / 2 - t * chord;
    if (i === 0) s.moveTo(x, yt);
    else s.lineTo(x, yt + t * 0.02);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const yt = 5 * thick * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4);
    s.lineTo(chord / 2 - t * chord, -yt * 0.35 + t * 0.02);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -span / 2);
  g.computeVertexNormals();
  return g;
}

/** A soft white ellipse on black, used as an alpha map: contact shadow and underglow. */
export function softSpotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, 128, 128);
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.5, "#8a8a8a");
  g.addColorStop(1, "#000");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
