import { describe, expect, it } from "vitest";
import { CARS, RIVALS, TRACK_OF_THE_DAY } from "../data/mock";
import { botLap } from "./bot";
import { ghostTimeAt } from "./lap";
import { buildTrack } from "./track";

const track = buildTrack(TRACK_OF_THE_DAY);

describe("track", () => {
  it("is a closed loop of plausible length", () => {
    expect(track.length).toBeGreaterThan(1500);
    expect(track.length).toBeLessThan(4000);
  });
});

describe("bot laps", () => {
  const laps = RIVALS.map((r) => botLap(r.name, track, CARS[0], r.pace));

  it("finish the lap with three sectors that add up", () => {
    for (const g of laps) {
      expect(g.frames.length).toBeGreaterThan(100);
      expect(g.sectors.reduce((a, b) => a + b, 0)).toBeCloseTo(g.lapTime, 5);
      expect(g.lapTime).toBeLessThan(200);
    }
  });

  it("are slower when the pace is lower", () => {
    expect(laps[0].lapTime).toBeLessThan(laps[1].lapTime);
    expect(laps[1].lapTime).toBeLessThan(laps[2].lapTime);
  });

  it("are deterministic", () => {
    const again = botLap(RIVALS[0].name, track, CARS[0], RIVALS[0].pace);
    expect(again.lapTime).toBe(laps[0].lapTime);
    expect(again.frames.at(-1)).toEqual(laps[0].frames.at(-1));
  });

  it("map distance back to time", () => {
    const g = laps[0];
    expect(ghostTimeAt(g, 0)).toBe(g.frames[0].t);
    expect(ghostTimeAt(g, track.length)).toBeCloseTo(g.lapTime, 1);
  });
});
