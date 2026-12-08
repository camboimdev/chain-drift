import { describe, expect, it } from "vitest";
import { CARS } from "../data/mock";
import { spawn, stepCar, STEP, type CarState, type Input } from "./car";
import { buildTrack } from "./track";

// A huge, nearly straight test pad so the car never leaves the tarmac.
const pad = buildTrack({
  id: 0,
  name: "pad",
  halfWidth: 500,
  points: Array.from({ length: 12 }, (_, i) => ({
    x: Math.cos((i / 12) * Math.PI * 2) * 3000,
    z: Math.sin((i / 12) * Math.PI * 2) * 3000,
  })),
});

const I = (o: Partial<Input>): Input => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...o });

/** Runs a list of (seconds, input) phases, calling `watch` after every tick. */
function drive(phases: [number, Input][], watch?: (c: CarState, phase: number) => void): CarState {
  let c = spawn(pad);
  phases.forEach(([secs, input], phase) => {
    for (let k = 0; k < Math.round(secs / STEP); k++) {
      c = stepCar(c, input, CARS[0], pad);
      watch?.(c, phase);
    }
  });
  return c;
}

const deg = (rad: number) => (Math.abs(rad) * 180) / Math.PI;

describe("car physics", () => {
  it("launches like a quick road car and tops out at a sane speed", () => {
    let t100 = 0;
    let t = 0;
    const end = drive([[30, I({ throttle: 1 })]], (c) => {
      t += STEP;
      if (!t100 && c.u >= 100 / 3.6) t100 = t;
    });
    expect(t100).toBeGreaterThan(4);
    expect(t100).toBeLessThan(7.5);
    expect(end.u * 3.6).toBeGreaterThan(190);
    expect(end.u * 3.6).toBeLessThan(260);
  });

  it("holds a steady corner without stepping out", () => {
    let worst = 0;
    drive([[3, I({ throttle: 1 })], [4, I({ throttle: 0.3, steer: 0.5 })]], (c, p) => {
      if (p === 1) worst = Math.max(worst, deg(c.drift));
    });
    expect(worst).toBeLessThan(8);
  });

  it("steps the rear out under full power and full lock (power oversteer)", () => {
    let worst = 0;
    drive([[2.5, I({ throttle: 1 })], [1.5, I({ throttle: 1, steer: 1 })]], (c, p) => {
      if (p === 1) worst = Math.max(worst, deg(c.drift));
    });
    expect(worst).toBeGreaterThan(20);
  });

  it("starts a drift on a handbrake tap, and a countersteer catches it", () => {
    let peak = 0;
    const end = drive(
      [
        [5, I({ throttle: 1 })],
        [0.4, I({ steer: 1, handbrake: true })],
        [1.2, I({ throttle: 0.4, steer: -0.7 })],
        [2, I({ throttle: 0.3 })],
      ],
      (c, p) => {
        if (p >= 1) peak = Math.max(peak, deg(c.drift));
      },
    );
    expect(peak).toBeGreaterThan(20);
    expect(deg(end.drift)).toBeLessThan(8);
    expect(end.u).toBeGreaterThan(10);
  });

  it("is deterministic", () => {
    const phases: [number, Input][] = [[3, I({ throttle: 1 })], [2, I({ throttle: 1, steer: 1, handbrake: true })]];
    expect(drive(phases)).toEqual(drive(phases));
  });
});
