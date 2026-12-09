import { describe, expect, it } from "vitest";
import { botLap } from "../game/bot";
import { buildTrack } from "../game/track";
import { CARS, TRACK_OF_THE_DAY } from "./mock";
import { NICHES, defaultBuild, nicheBuild, tunedSpec } from "./customization";

const track = buildTrack(TRACK_OF_THE_DAY);

describe("tuning", () => {
  it("is a no-op at neutral", () => {
    expect(tunedSpec(CARS[0], { balance: 0, slide: 0 })).toEqual(CARS[0]);
  });

  it("trades grip for top speed", () => {
    const grippy = tunedSpec(CARS[0], { balance: 1, slide: 0 });
    expect(grippy.grip).toBeGreaterThan(CARS[0].grip);
    expect(grippy.drag).toBeGreaterThan(CARS[0].drag);
  });

  it("never moves a lap time by more than a few percent", () => {
    const base = botLap("base", track, CARS[0], 1).lapTime;
    for (const balance of [-1, 1]) {
      for (const slide of [-1, 1]) {
        const t = botLap("t", track, tunedSpec(CARS[0], { balance, slide }), 1).lapTime;
        expect(Math.abs(t - base) / base).toBeLessThan(0.05);
      }
    }
  });
});

describe("niches", () => {
  it("each preset is a full build that differs from the default", () => {
    const base = JSON.stringify(defaultBuild());
    for (const n of NICHES) {
      const b = nicheBuild(n);
      expect(Object.keys(b).sort()).toEqual(Object.keys(defaultBuild()).sort());
      expect(JSON.stringify(b)).not.toBe(base);
    }
  });

  it("presets do not share state", () => {
    const a = nicheBuild(NICHES[0]);
    a.tuning.balance = 1;
    expect(nicheBuild(NICHES[0]).tuning.balance).toBe(0);
  });
});
