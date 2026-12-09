import { describe, expect, it } from "vitest";
import { CARS } from "../data/mock";
import { Gearbox } from "./bot";
import { NO_INPUT, spawn, stepCar, STEP, type CarState, type Input } from "./car";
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

const I = (o: Partial<Input>): Input => ({ ...NO_INPUT, ...o });
type Phase = [number, (c: CarState) => Input];

/** Runs (seconds, driver) phases, calling `watch` after every tick. */
function drive(phases: Phase[], watch?: (c: CarState, phase: number) => void, from = spawn(pad)): CarState {
  let c = from;
  phases.forEach(([secs, driver], phase) => {
    for (let k = 0; k < Math.round(secs / STEP); k++) {
      c = stepCar(c, driver(c), CARS[0], pad);
      watch?.(c, phase);
    }
  });
  return c;
}

/** A driver that leaves the clutch and lever to the bot's gearbox. */
function auto(box: Gearbox, o: Partial<Input>) {
  return (c: CarState) => ({ ...box.drive(c, { throttle: 0, brake: 0, steer: 0, ...o }), handbrake: o.handbrake ?? 0 });
}

/** Up to speed on the gearbox, then hold the gear it is in. */
function cruise(kmh: number): CarState {
  const box = new Gearbox();
  let c = spawn(pad);
  while (c.u < kmh / 3.6) c = stepCar(c, box.drive(c, { throttle: 1, brake: 0, steer: 0 }), CARS[0], pad);
  return c;
}

const deg = (rad: number) => (Math.abs(rad) * 180) / Math.PI;

describe("drivetrain", () => {
  it("launches like a quick road car through the gears and tops out at a sane speed", () => {
    const box = new Gearbox();
    let t100 = 0;
    let t = 0;
    let top = 0;
    drive([[45, auto(box, { throttle: 1 })]], (c) => {
      t += STEP;
      if (!t100 && c.u >= 100 / 3.6) t100 = t;
      top = Math.max(top, c.u * 3.6);
    });
    expect(t100).toBeGreaterThan(4);
    expect(t100).toBeLessThan(7.5);
    expect(top).toBeGreaterThan(200);
    expect(top).toBeLessThan(270);
  });

  it("refuses a gear without the clutch, and grinds", () => {
    const c = drive([[0.5, () => I({ gear: 1 })]]);
    expect(c.gear).toBe(0);
    expect(c.grinding).toBe(true);
    const ok = drive([[0.5, () => I({ gear: 1, clutch: 1 })]]);
    expect(ok.gear).toBe(1);
    expect(ok.grinding).toBe(false);
  });

  it("stalls when the clutch is dropped at idle, and the key restarts it", () => {
    const stalled = drive([
      [0.5, () => I({ gear: 1, clutch: 1 })],
      [1.5, () => I({ gear: 1, clutch: 0 })],
    ]);
    expect(stalled.stalled).toBe(true);
    const running = drive([[0.4, () => I({ gear: 1, clutch: 1, ignition: true })]], undefined, stalled);
    expect(running.stalled).toBe(false);
  });

  it("pulls away on a slipped clutch with some throttle", () => {
    const c = drive([
      [0.5, () => I({ gear: 1, clutch: 1 })],
      [0.4, () => I({ gear: 1, clutch: 1, throttle: 0.6 })],
      [1, () => I({ gear: 1, clutch: 0.6, throttle: 0.6 })],
      [2, () => I({ gear: 1, clutch: 0, throttle: 0.4 })],
    ]);
    expect(c.stalled).toBe(false);
    expect(c.u).toBeGreaterThan(5);
  });
});

describe("handling", () => {
  it("holds a steady corner without stepping out", () => {
    let worst = 0;
    drive([[4, () => I({ gear: 3, throttle: 0.3, steer: 0.5 })]], (c) => (worst = Math.max(worst, deg(c.drift))), cruise(60));
    expect(worst).toBeLessThan(8);
  });

  it("stays planted on a full keyboard steer at speed", () => {
    let worst = 0;
    const from = cruise(110);
    drive([[3, () => I({ gear: from.gear, throttle: 0.4, steer: 1 })]], (c) => (worst = Math.max(worst, deg(c.drift))), from);
    expect(worst).toBeLessThan(6);
  });

  it("steps the rear out under full power in second gear (power oversteer)", () => {
    let worst = 0;
    const from = cruise(45);
    drive([[2, () => I({ gear: from.gear, throttle: 1, steer: 1 })]], (c) => (worst = Math.max(worst, deg(c.drift))), from);
    expect(from.gear).toBe(2);
    expect(worst).toBeGreaterThan(20);
  });

  it("starts a drift on the handbrake with the clutch in, and a countersteer catches it", () => {
    let peak = 0;
    const from = cruise(80);
    const g = from.gear;
    const end = drive(
      [
        [0.2, () => I({ gear: g, clutch: 1, steer: 1, handbrake: 1 })],
        [0.15, () => I({ gear: g, clutch: 1, steer: 1 })],
        [0.3, () => I({ gear: g, throttle: 0.2, steer: -0.8 })],
        [2.5, () => I({ gear: g, throttle: 0.3 })],
      ],
      (c) => (peak = Math.max(peak, deg(c.drift))),
      from,
    );
    expect(peak).toBeGreaterThan(12);
    expect(deg(end.drift)).toBeLessThan(3);
    expect(end.u).toBeGreaterThan(8);
    expect(end.stalled).toBe(false);
  });

  it("locks the rear and kills the engine on a long handbrake with the clutch out", () => {
    const from = cruise(40);
    let locked = false;
    const end = drive([[4, () => I({ gear: from.gear, handbrake: 1 })]], (c) => (locked ||= c.wheelsLocked), from);
    expect(locked).toBe(true);
    expect(end.stalled).toBe(true);
  });

  it("is deterministic", () => {
    const phases = (): Phase[] => {
      const box = new Gearbox();
      return [[3, auto(box, { throttle: 1 })], [2, auto(box, { throttle: 1, steer: 1, handbrake: 1 })]];
    };
    expect(drive(phases())).toEqual(drive(phases()));
  });
});
