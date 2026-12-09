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

export const COLUMNS = 4;
/** How close to a column the knob must be to leave the rail into it. */
const SNAP = 0.25;
/** Half-height of the neutral rail. */
const RAIL = 0.12;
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

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function limits(column: number): [number, number] {
  const [up, down] = GATES[column];
  return [up === null ? 0 : -1, down === null ? 0 : 1];
}

/** Moves the knob by (dx, dy), in columns and half-travels, along the gate only. */
export function moveKnob(k: Knob, dx: number, dy: number): Knob {
  let { x, y } = k;
  const onRail = Math.abs(y) <= RAIL;
  if (onRail) {
    x = clamp(x + dx, 0, COLUMNS - 1);
    const column = Math.round(x);
    if (Math.abs(x - column) > SNAP) return { x, y: clamp(y + dy, -RAIL, RAIL) };
    const [lo, hi] = limits(column);
    y = clamp(y + dy, lo, hi);
    // Entering a gate snaps the knob onto its line.
    return { x: Math.abs(y) > RAIL ? column : x, y };
  }
  // In a gate: only along it, and back out onto the rail.
  const [lo, hi] = limits(Math.round(x));
  y = clamp(y + dy, lo, hi);
  return { x: Math.round(x), y };
}

/** The gear a knob position selects, or neutral between gates. */
export function gearAt(k: Knob): Gear {
  if (Math.abs(k.y) < ENGAGE) return 0;
  const [up, down] = GATES[Math.round(k.x)];
  return (k.y < 0 ? up : down) ?? 0;
}

/** Knob let go on the rail: the spring brings it back to the 3-4 plane. */
export function releaseKnob(k: Knob): Knob {
  return Math.abs(k.y) <= RAIL ? NEUTRAL_KNOB : k;
}

/** Where to draw each gear's label, in knob coordinates. */
export const GATE_LABELS: { gear: Gear; x: number; y: number }[] = GATES.flatMap(([up, down], x) => [
  ...(up !== null ? [{ gear: up, x, y: -1 }] : []),
  ...(down !== null ? [{ gear: down, x, y: 1 }] : []),
]);

/** Where the knob sits with a gear fully in (neutral: the rest position). */
export function knobFor(gear: Gear): Knob {
  const gate = GATE_LABELS.find((g) => g.gear === gear);
  return gate ? { x: gate.x, y: gate.y } : NEUTRAL_KNOB;
}

export function gearName(g: Gear): string {
  return g === 0 ? "N" : g === -1 ? "R" : String(g);
}
