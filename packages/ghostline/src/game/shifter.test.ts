import { describe, expect, it } from "vitest";
import { shortcutGear } from "./input";
import { NEUTRAL_KNOB, gearAt, knobFor, moveKnob, releaseKnob, type Knob } from "./shifter";

const path = (moves: [number, number][], from: Knob = NEUTRAL_KNOB) =>
  moves.reduce((k, [dx, dy]) => moveKnob(k, dx, dy), from);

describe("H-pattern shifter", () => {
  it("rests in neutral on the 3-4 plane", () => {
    expect(gearAt(NEUTRAL_KNOB)).toBe(0);
  });

  it("finds every gear through the gate", () => {
    expect(gearAt(path([[-1, 0], [0, -1]]))).toBe(1);
    expect(gearAt(path([[-1, 0], [0, 1]]))).toBe(2);
    expect(gearAt(path([[0, -1]]))).toBe(3);
    expect(gearAt(path([[0, 1]]))).toBe(4);
    expect(gearAt(path([[1, 0], [0, -1]]))).toBe(5);
    expect(gearAt(path([[1, 0], [0, 1]]))).toBe(6);
    expect(gearAt(path([[2, 0], [0, 1]]))).toBe(-1);
  });

  it("cannot cut across between gates or go up into reverse's blank", () => {
    const third = path([[0, -1]]);
    expect(path([[1, 0]], third)).toEqual(third);
    expect(gearAt(path([[2, 0], [0, -1]]))).toBe(0);
    // Halfway between columns, the knob cannot leave the rail.
    expect(gearAt(path([[-0.5, 0], [0, -1]]))).toBe(0);
  });

  it("springs back to the middle only when let go in neutral", () => {
    const first = path([[-1, 0], [0, -1]]);
    expect(releaseKnob(first)).toEqual(first);
    expect(releaseKnob(path([[1, 0]]))).toEqual(NEUTRAL_KNOB);
  });

  it("puts the knob in the right gate for a keyboard shortcut", () => {
    for (const g of [-1, 0, 1, 2, 3, 4, 5, 6] as const) expect(gearAt(knobFor(g))).toBe(g);
  });

  it("maps Shift + digit, R and 0 to gears", () => {
    expect(shortcutGear("Digit1")).toBe(1);
    expect(shortcutGear("Numpad6")).toBe(6);
    expect(shortcutGear("Digit0")).toBe(0);
    expect(shortcutGear("KeyR")).toBe(-1);
    expect(shortcutGear("Digit7")).toBeNull();
    expect(shortcutGear("KeyW")).toBeNull();
  });
});
