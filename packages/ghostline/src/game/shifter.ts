/**
 * The H-pattern gate of a six-speed box with reverse, as the mouse moves the
 * knob through it. Pure geometry: which way the knob may move and which gear
 * a position means. Whether the box accepts that gear is the car's business
 * (see `selectGear` in car.ts): without the clutch it grinds.
 *
 *   1   3   5
 *   |   |   |
 *   +---+---+---+   neutral rail
 *   |   |   |   |
 *   2   4   6   R
 */

import type { Gear } from "./car";

/** Knob position: x along the neutral rail in columns (0..3), y from -1 (up) to 1 (down). */
export interface Knob {
  x: number;
  y: number;
}

/**
 * The driver's hand and the knob it pushes. The hand moves freely with the
 * mouse; the knob follows it as far as the gate allows, and the hand never
 * strays far from the knob, like a hand resting on a real lever. That makes
 * the gate forgiving: a diagonal sweep from 2 to 3 works, and the column is
 * chosen by where the hand is, not by threading an exact line.
 */
export interface Lever {
  hand: Knob;
  knob: Knob;
  /** Column of the gate the knob is in, or null on the neutral rail. */
  column: number | null;
  /** Column the knob just left: going straight through neutral keeps it. Null from rest. */
  last: number | null;
}

export const COLUMNS = 4;
/** The hand must be this far off the rail before the knob drops into a gate. */
const BAND = 0.3;
/** The neutral plane has play: the knob roams this far up and down it. */
const RAIL = 0.3;
/** How far the hand may get from the knob before it drags along. */
const LEASH = 0.45;
/** Crossing neutral, the knob stays in its column unless the hand moved this far sideways. */
const STAY = 0.6;
/** How far into a gate the knob must go before the gear is selected. */
const ENGAGE = 0.7;
/** The rail's rest column, where the spring pulls the knob: the 3-4 plane. */
const REST_COLUMN = 1;

const GATES: [Gear | null, Gear | null][] = [
  [1, 2],
  [3, 4],
  [5, 6],
  [null, -1],
];

export const NEUTRAL_KNOB: Knob = { x: REST_COLUMN, y: 0 };
export const NEUTRAL_LEVER: Lever = { hand: NEUTRAL_KNOB, knob: NEUTRAL_KNOB, column: null, last: null };

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function limits(column: number): [number, number] {
  const [up, down] = GATES[column];
  return [up === null ? 0 : -1, down === null ? 0 : 1];
}

/** Where the knob ends up for a hand position. */
function follow(hand: Knob, column: number | null, last: number | null): { knob: Knob; column: number | null; last: number | null } {
  if (column !== null && Math.abs(hand.y) >= BAND) {
    const [lo, hi] = limits(column);
    return { knob: { x: column, y: clamp(hand.y, lo, hi) }, column, last };
  }
  // On the rail: slide freely across, and drop into the gate under the hand.
  const stays = last !== null && Math.abs(hand.x - last) < STAY;
  const pick = stays ? last : clamp(Math.round(hand.x), 0, COLUMNS - 1);
  if (Math.abs(hand.y) >= BAND) {
    const [lo, hi] = limits(pick);
    const y = clamp(hand.y, lo, hi);
    if (y !== 0) return { knob: { x: pick, y }, column: pick, last: pick };
  }
  const x = clamp(hand.x, 0, COLUMNS - 1);
  return { knob: { x, y: clamp(hand.y, -RAIL, RAIL) }, column: null, last: stays ? last : null };
}

/** Moves the hand by (dx, dy), in columns and half-travels. */
export function moveHand(l: Lever, dx: number, dy: number): Lever {
  const free = { x: clamp(l.hand.x + dx, -0.5, COLUMNS - 0.5), y: clamp(l.hand.y + dy, -1.3, 1.3) };
  const { knob, column, last } = follow(free, l.column, l.last);
  // The hand stays within reach of the knob.
  const ox = free.x - knob.x;
  const oy = free.y - knob.y;
  const len = Math.hypot(ox, oy);
  const k = len > LEASH ? LEASH / len : 1;
  return { hand: { x: knob.x + ox * k, y: knob.y + oy * k }, knob, column, last };
}

/** The gear a knob position selects, or neutral between gates. */
export function gearAt(k: Knob): Gear {
  if (Math.abs(k.y) < ENGAGE) return 0;
  const [up, down] = GATES[Math.round(k.x)];
  return (k.y < 0 ? up : down) ?? 0;
}

/** Lever let go: in neutral the spring brings it back to the 3-4 plane; in gear it stays. */
export function releaseLever(l: Lever): Lever {
  return l.column === null ? NEUTRAL_LEVER : { ...l, hand: l.knob };
}

/** Where to draw each gear's label, in knob coordinates. */
export const GATE_LABELS: { gear: Gear; x: number; y: number }[] = GATES.flatMap(([up, down], x) => [
  ...(up !== null ? [{ gear: up, x, y: -1 }] : []),
  ...(down !== null ? [{ gear: down, x, y: 1 }] : []),
]);

/** The lever with a gear fully in (neutral: the rest position). */
export function leverFor(gear: Gear): Lever {
  const gate = GATE_LABELS.find((g) => g.gear === gear);
  if (!gate) return NEUTRAL_LEVER;
  const knob = { x: gate.x, y: gate.y };
  return { hand: knob, knob, column: gate.x, last: gate.x };
}

export function gearName(g: Gear): string {
  return g === 0 ? "N" : g === -1 ? "R" : String(g);
}
