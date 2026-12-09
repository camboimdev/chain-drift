import { describe, expect, it } from "vitest";
import { shortcutGear } from "./input";
import { NEUTRAL_LEVER, gearAt, leverFor, moveHand, releaseLever, type Lever } from "./shifter";

/** Moves the hand in small steps, like a mouse does. */
const path = (moves: [number, number][], from: Lever = NEUTRAL_LEVER) =>
  moves.reduce((l, [dx, dy]) => {
    const steps = 20;
    for (let i = 0; i < steps; i++) l = moveHand(l, dx / steps, dy / steps);
    return l;
  }, from);
const gear = (l: Lever) => gearAt(l.knob);

describe("H-pattern shifter", () => {
  it("rests in neutral on the 3-4 plane", () => {
    expect(gear(NEUTRAL_LEVER)).toBe(0);
  });

  it("finds every gear through the gate", () => {
    expect(gear(path([[-1, 0], [0, -1]]))).toBe(1);
    expect(gear(path([[-1, 0], [0, 1]]))).toBe(2);
    expect(gear(path([[0, -1]]))).toBe(3);
    expect(gear(path([[0, 1]]))).toBe(4);
    expect(gear(path([[1, 0], [0, -1]]))).toBe(5);
    expect(gear(path([[1, 0], [0, 1]]))).toBe(6);
    expect(gear(path([[2, 0], [0, 1]]))).toBe(-1);
  });

  it("forgives a sloppy hand: diagonal sweeps and missing the column line", () => {
    // 2 to 3 in one diagonal sweep.
    expect(gear(path([[1, -2]], leverFor(2)))).toBe(3);
    // 4 to 5, same.
    expect(gear(path([[1, -2]], leverFor(4)))).toBe(5);
    // A curved sweep from rest up and to the left.
    expect(gear(path([[-0.6, -0.25], [-0.15, -1]]))).toBe(1);
    // Aiming for 1 but stopping a third of a column short still finds 1.
    expect(gear(path([[-0.7, 0], [0, -1]]))).toBe(1);
  });

  it("goes straight through neutral without changing column", () => {
    // 3 to 4 with the hand drifting sideways on the way.
    expect(gear(path([[0.4, 2]], leverFor(3)))).toBe(4);
    expect(gear(path([[0, 2]], leverFor(5)))).toBe(6);
  });

  it("cannot cut across between gates or go up into reverse's blank", () => {
    const third = leverFor(3);
    expect(gear(path([[1, 0]], third))).toBe(3);
    expect(gear(path([[2, 0], [0, -1]]))).toBe(0);
  });

  it("springs back to the middle only when let go in neutral", () => {
    const first = path([[-1, 0], [0, -1]]);
    expect(gear(releaseLever(first))).toBe(1);
    expect(releaseLever(path([[1, 0]]))).toEqual(NEUTRAL_LEVER);
  });

  it("puts the lever in the right gate for a keyboard shortcut", () => {
    for (const g of [-1, 0, 1, 2, 3, 4, 5, 6] as const) expect(gear(leverFor(g))).toBe(g);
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
