/**
 * Paint art and lights, drawn on canvases and wrapped onto the body through
 * decal skins (see decalGeometry). Each face of the car gets a colour canvas
 * and, where something glows, an emission canvas.
 *
 * The Ghostline signature lives here: a thin line in the driver's ghost
 * colour that runs the length of the shoulders, links the headlights across
 * the nose and underlines the full-width tail-light bar.
 */

import type { Build } from "../data/customization";
import type { Body } from "./carGeometry";

/** Height range the side canvases cover, metres. */
export const SIDE_H = 1.25;
/** Front and rear canvases cover this much either side of the centre line. */
export function endHalf(body: Body): number {
  return body.shape.width / 2 + body.fit.flare + 0.1;
}
export const END_H = 1.1;

const SEAM = "rgba(0,0,0,0.38)";
const TRIM = "#141414";

export interface Art {
  color: HTMLCanvasElement;
  glow?: HTMLCanvasElement;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Draws text that reads correctly from outside on either side of the car. */
function sideText(c: CanvasRenderingContext2D, text: string, x: number, y: number, mirror: boolean) {
  c.save();
  c.translate(x, y);
  if (mirror) c.scale(-1, 1);
  c.fillText(text, 0, 0);
  c.restore();
}

/**
 * One side of the car. The canvas maps x from tail (left edge) to nose (right
 * edge) on both sides; on the left side glyphs are drawn mirrored so they
 * still read from outside.
 */
export function sideArt(body: Body, b: Build, side: 1 | -1): Art {
  const W = 1024;
  const H = Math.round((W * SIDE_H) / body.shape.length);
  const [color, c] = canvas(W, H);
  const [glow, g] = canvas(W, H);
  const px = (u: number) => u * W;
  const py = (y: number) => (1 - y / SIDE_H) * H;
  const mirror = side < 0;
  const { axles, archHalf } = body;
  const uFront = body.uAt(axles[0]);
  const uRear = body.uAt(axles[1]);

  // Fills the band between two heights that follow the shoulder line.
  const band = (fill: string, under: number, over: number, from = 0.03, to = 0.97, ctx = c) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const u = from + ((to - from) * i) / steps;
      const y = body.shoulder(u) - over;
      if (i === 0) ctx.moveTo(px(u), py(y));
      else ctx.lineTo(px(u), py(y));
    }
    for (let i = steps; i >= 0; i--) {
      const u = from + ((to - from) * i) / steps;
      ctx.lineTo(px(u), py(body.shoulder(u) - under));
    }
    ctx.closePath();
    ctx.fill();
  };
  const depth = (u: number) => body.shoulder(u) - body.bottom(u);

  if (b.livery === "twoTone") {
    c.fillStyle = b.accent;
    c.beginPath();
    c.moveTo(0, H);
    for (let i = 0; i <= 64; i++) {
      const u = i / 64;
      c.lineTo(px(u), py(body.bottom(u) + 0.5 * (body.shoulder(u) - body.bottom(u)) * 0.9 + 0.02));
    }
    c.lineTo(W, H);
    c.closePath();
    c.fill();
  }
  if (b.livery === "side") band(b.accent, 0.21, 0.15);
  if (b.livery === "retro") {
    band(b.accent, 0.36, 0.2);
    band("#F3F1EC", 0.39, 0.36);
  }
  if (b.livery === "flames") {
    // Classic hot-rod licks: a solid base on the front wing, tongues streaming back.
    const mid = (u: number) => body.shoulder(u) - depth(u) * 0.5;
    const tongues = [
      { dy: 0.1, len: 0.34, th: 0.05 },
      { dy: 0.03, len: 0.5, th: 0.06 },
      { dy: -0.05, len: 0.4, th: 0.055 },
      { dy: -0.11, len: 0.26, th: 0.045 },
      { dy: 0.15, len: 0.2, th: 0.035 },
    ];
    const u0 = 0.9;
    for (const [fill, grow] of [[b.accent, 0.012], ["#F2C230", -0.012]] as const) {
      c.fillStyle = fill;
      for (const t of tongues) {
        const len = t.len + grow * 2;
        const th = Math.max(0.012, t.th + grow);
        const yc = mid(u0) + t.dy;
        const tip = u0 - len;
        c.beginPath();
        c.moveTo(px(u0 + 0.06), py(yc + th));
        c.bezierCurveTo(px(u0 - len * 0.4), py(yc + th * 1.3), px(tip + len * 0.25), py(yc + th * 0.2 + 0.03), px(tip), py(yc + 0.035));
        c.bezierCurveTo(px(tip + len * 0.3), py(yc - th * 0.4), px(u0 - len * 0.45), py(yc - th * 1.2), px(u0 + 0.06), py(yc - th));
        c.closePath();
        c.fill();
      }
    }
  }

  // Door shut lines and handles: the cabin's B-pillar sits between the doors.
  const cab = body.shape.cabin;
  const doorFront = cab.front - cab.screen * (cab.front - cab.rear) * 0.35;
  const doorRear = Math.max(uRear + body.archHalf / body.shape.length + 0.02, cab.rear + cab.backlight * (cab.front - cab.rear));
  c.strokeStyle = SEAM;
  c.lineWidth = 2;
  for (const u of [doorFront, doorRear, (doorFront + doorRear) / 2 + 0.015]) {
    if (u === (doorFront + doorRear) / 2 + 0.015 && body.shape.cabin.backlight < 0.2 && body.shape.length < 4.2) continue;
    c.beginPath();
    c.moveTo(px(u), py(body.shoulder(u) - 0.02));
    c.lineTo(px(u - 0.004), py(body.bottom(u) + 0.04));
    c.stroke();
  }
  c.fillStyle = TRIM;
  for (const u of [doorFront - 0.06, (doorFront + doorRear) / 2 - 0.04]) {
    roundRect(c, px(u) - 18, py(body.shoulder(u) - 0.1), 36, 6, 3);
    c.fill();
  }
  // Wheel-arch lips: a darker edge where the paint turns under.
  c.strokeStyle = "rgba(0,0,0,0.25)";
  c.lineWidth = 3;
  for (const ax of axles) {
    c.beginPath();
    for (let i = 0; i <= 24; i++) {
      const x = ax - archHalf + (2 * archHalf * i) / 24;
      const u = body.uAt(x);
      const y = body.bottom(u) + 0.012;
      if (i === 0) c.moveTo(px(u), py(y));
      else c.lineTo(px(u), py(y));
    }
    c.stroke();
  }

  if (b.number && (b.livery === "retro" || b.livery === "stripes" || b.livery === "side" || b.livery === "mismatch")) {
    const u = (doorFront + doorRear) / 2;
    const y = body.shoulder(u) - depth(u) * 0.42;
    const r = Math.min(depth(u) * 0.3, 0.2) * (H / SIDE_H);
    c.fillStyle = "#F3F1EC";
    c.beginPath();
    c.arc(px(u), py(y), r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#111111";
    c.font = `700 ${Math.round(r * 1.15)}px 'JetBrains Mono', monospace`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    sideText(c, b.number.slice(0, 3), px(u), py(y) + r * 0.08, mirror);
  }

  // The ghost line: shoulder to tail, in the ghost colour, glowing.
  for (const ctx of [c, g]) band(b.trail, 0.075, 0.062, uRear - 0.02, uFront + 0.06, ctx);

  // A quiet wordmark low on the rear quarter.
  c.fillStyle = "rgba(0,0,0,0.42)";
  c.font = "600 15px 'JetBrains Mono', monospace";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const wu = (uRear + doorRear) / 2 + 0.02;
  sideText(c, "GHOSTLINE", px(wu), py(body.bottom(wu) + 0.07), mirror);

  return { color, glow };
}

function headlightRects(body: Body, b: Build) {
  const id = body.shape.cabin.backlight < 0.2 ? "hatch" : body.shape.planFront > 4.5 ? "square" : "swept";
  const top = body.shoulder(0.975);
  const half = body.halfWidth(0.94);
  const h = id === "hatch" ? 0.13 : id === "square" ? 0.11 : 0.075;
  const w = id === "square" ? 0.34 : 0.3;
  return { y: top - 0.05 - h / 2, h, w, z: half * 0.6, r: id === "hatch" ? h / 2 : 0.02, smoked: b.headlights === "smoked" };
}

/** The nose: headlights joined by the ghost line, a grille and an intake. */
export function frontArt(body: Body, b: Build): Art {
  const W = 512;
  const half = endHalf(body);
  const H = Math.round((W * END_H) / (2 * half));
  const [color, c] = canvas(W, H);
  const [glow, g] = canvas(W, H);
  const pz = (z: number) => ((half - z) / (2 * half)) * W;
  const py = (y: number) => (1 - y / END_H) * H;
  const s = W / (2 * half);
  const lamp = b.headlights === "yellow" ? "#FFD34D" : b.headlights === "smoked" ? "#9A9A9A" : "#FFFFFF";
  const hl = headlightRects(body, b);

  const bottom = body.bottom(0.985);
  // Grille and lower intake.
  c.fillStyle = TRIM;
  roundRect(c, pz(0.42), py(hl.y - hl.h / 2 - 0.02), 0.84 * s, 0.09 * s, 10);
  c.fill();
  roundRect(c, pz(0.58), py(bottom + 0.16), 1.16 * s, 0.1 * s, 14);
  c.fill();
  c.fillStyle = "rgba(255,255,255,0.08)";
  for (let i = 0; i < 9; i++) c.fillRect(pz(0.56 - i * 0.14), py(bottom + 0.15), 2, 0.08 * s);

  for (const side of [-1, 1]) {
    const zc = side * hl.z;
    // Lens housing, then the lamp, then the ghost-line DRL inside it.
    c.fillStyle = "#15191C";
    roundRect(c, pz(zc + hl.w / 2), py(hl.y + hl.h / 2), hl.w * s, hl.h * s, hl.r * s);
    c.fill();
    for (const ctx of [c, g]) {
      ctx.fillStyle = lamp;
      ctx.globalAlpha = ctx === g && hl.smoked ? 0.45 : 1;
      roundRect(ctx, pz(zc + hl.w * 0.28), py(hl.y + hl.h * 0.3), hl.w * 0.42 * s, hl.h * 0.55 * s, 8);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = b.trail;
      ctx.fillRect(pz(zc + hl.w / 2), py(hl.y - hl.h / 2 + 0.012), hl.w * s, 0.014 * s);
    }
  }
  // The ghost line across the nose, from lamp to lamp.
  for (const ctx of [c, g]) {
    ctx.fillStyle = b.trail;
    ctx.fillRect(pz(hl.z - hl.w / 2), py(hl.y - hl.h / 2 + 0.012), (2 * hl.z - hl.w) * s, 0.008 * s);
  }
  return { color, glow };
}

/** The tail: a full-width light bar over the ghost line, the plate and a diffuser. */
export function rearArt(body: Body, b: Build): Art {
  const W = 512;
  const half = endHalf(body);
  const H = Math.round((W * END_H) / (2 * half));
  const [color, c] = canvas(W, H);
  const [glow, g] = canvas(W, H);
  const pz = (z: number) => ((z + half) / (2 * half)) * W;
  const py = (y: number) => (1 - y / END_H) * H;
  const s = W / (2 * half);
  const top = body.shoulder(0.02);
  const bottom = body.bottom(0.015);
  const span = body.halfWidth(0.06) * 0.86;
  const barY = top - 0.07;

  c.fillStyle = "#2A0D0B";
  roundRect(c, pz(-span), py(barY + 0.045), 2 * span * s, 0.09 * s, 8);
  c.fill();
  for (const ctx of [c, g]) {
    ctx.fillStyle = "#E0261B";
    roundRect(ctx, pz(-span + 0.02), py(barY + 0.02), (2 * span - 0.04) * s, 0.04 * s, 6);
    ctx.fill();
    for (const side of [-1, 1]) {
      roundRect(ctx, pz(side > 0 ? span - 0.26 : -span + 0.02), py(barY + 0.04), 0.24 * s, 0.08 * s, 6);
      ctx.fill();
    }
    ctx.fillStyle = b.trail;
    ctx.fillRect(pz(-span), py(barY - 0.055), 2 * span * s, 0.01 * s);
  }

  // Plate.
  const plateY = bottom + 0.19;
  c.fillStyle = "#F3F1EC";
  roundRect(c, pz(-0.26), py(plateY + 0.065), 0.52 * s, 0.13 * s, 4);
  c.fill();
  c.strokeStyle = "#111111";
  c.lineWidth = 2;
  c.stroke();
  c.fillStyle = "#111111";
  c.font = `700 ${Math.round(0.085 * s)}px 'JetBrains Mono', monospace`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(b.plate.slice(0, 8).toUpperCase(), pz(0), py(plateY) + 1);

  // Diffuser.
  c.fillStyle = TRIM;
  roundRect(c, pz(-span * 0.9), py(bottom + 0.09), 1.8 * span * s, 0.1 * s, 6);
  c.fill();
  c.fillStyle = "rgba(255,255,255,0.1)";
  for (let i = -3; i <= 3; i++) c.fillRect(pz(i * 0.14) - 1, py(bottom + 0.09), 2, 0.1 * s);
  return { color, glow };
}

/** Seen from above: stripes over bonnet and boot, bonnet vents, a bonnet roundel. */
export function topArt(body: Body, b: Build): Art | null {
  const stripes = b.livery === "stripes" || b.livery === "retro";
  const vents = b.hood === "vented";
  if (!stripes && !vents) return null;
  const W = 1024;
  const half = endHalf(body);
  const H = Math.round((W * 2 * half) / body.shape.length);
  const [color, c] = canvas(W, H);
  const px = (x: number) => ((x + body.shape.length / 2) / body.shape.length) * W;
  const pz = (z: number) => ((z + half) / (2 * half)) * H;
  const s = W / body.shape.length;

  if (b.livery === "stripes") {
    c.fillStyle = b.accent;
    for (const z of [-0.2, 0.2]) c.fillRect(0, pz(z - 0.1), W, 0.2 * s);
  }
  if (b.livery === "retro") {
    c.fillStyle = b.accent;
    c.fillRect(0, pz(-0.32), W, 0.64 * s);
    c.fillStyle = "#F3F1EC";
    c.fillRect(0, pz(-0.36), W, 0.04 * s);
    c.fillRect(0, pz(0.32), W, 0.04 * s);
  }
  if (vents) {
    c.fillStyle = TRIM;
    const x0 = body.xAt(0.8);
    for (const z of [-0.34, 0.34]) {
      for (let i = 0; i < 5; i++) {
        roundRect(c, px(x0 - 0.24 + i * 0.07), pz(z - 0.15), 0.035 * s, 0.3 * s, 6);
        c.fill();
      }
    }
  }
  if (b.livery === "retro" && b.number) {
    const x = body.xAt(0.82);
    c.fillStyle = "#F3F1EC";
    c.beginPath();
    c.arc(px(x), pz(0), 0.2 * s, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#111111";
    c.font = `700 ${Math.round(0.22 * s)}px 'JetBrains Mono', monospace`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    // Read from in front of the car: the top of the glyphs faces the windscreen.
    c.save();
    c.translate(px(x), pz(0));
    c.rotate(-Math.PI / 2);
    c.fillText(b.number.slice(0, 3), 0, 2);
    c.restore();
  }
  return { color };
}
