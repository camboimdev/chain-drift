import { describe, expect, it } from "vitest";
import { CARS, RIVALS, TRACK_OF_THE_DAY } from "../data/mock";
import { botLap } from "./bot";
import { NO_INPUT, spawn, stepCar, STEP, type CarState } from "./car";
import { nearestSample, poseOn, surfaceAt, terrainHeight } from "./terrain";
import { ghostTimeAt } from "./lap";
import { buildTrack } from "./track";

const track = buildTrack(TRACK_OF_THE_DAY);

describe("track", () => {
  it("is a closed loop of plausible length", () => {
    expect(track.length).toBeGreaterThan(1500);
    expect(track.length).toBeLessThan(4000);
  });
});

describe("relief", () => {
  const steepest = (sign: 1 | -1) => {
    let best = 0;
    let at = 0;
    for (let i = 0; i < track.samples.length - 20; i++) {
      const grade = (track.heights[i + 20] - track.heights[i]) * sign;
      if (grade > best) {
        best = grade;
        at = i;
      }
    }
    return at;
  };

  /** A car standing still at sample i, in neutral with no brakes. */
  const parkedAt = (i: number): CarState => {
    const p = track.samples[i];
    const t = track.tangents[i];
    const heading = Math.atan2(t.z, t.x);
    return { ...spawn(track), x: p.x, z: p.z, heading, trackIndex: i, ...poseOn(track, p.x, p.z, heading, i) };
  };

  const coast = (c: CarState, secs: number) => {
    for (let k = 0; k < secs / STEP; k++) c = stepCar(c, NO_INPUT, CARS[0], track);
    return c;
  };

  it("climbs and falls gently over the lap", () => {
    const span = Math.max(...track.heights) - Math.min(...track.heights);
    expect(span).toBeGreaterThan(10);
    expect(span).toBeLessThan(30);
  });

  it("puts the car on the road surface", () => {
    const c = spawn(track);
    expect(c.y).toBeCloseTo(track.heights[0], 2);
    const i = 900;
    const hit = surfaceAt(track, track.samples[i].x, track.samples[i].z, i);
    expect(hit.onRoad).toBe(true);
    expect(hit.y).toBeCloseTo(track.heights[i], 3);
  });

  it("rolls a parked car down a slope, never up one", () => {
    const down = coast(parkedAt(steepest(-1)), 3);
    const up = coast(parkedAt(steepest(1)), 3);
    expect(down.u).toBeGreaterThan(0.5);
    expect(down.pitch).toBeLessThan(0);
    expect(up.u).toBeLessThan(-0.5);
    expect(up.pitch).toBeGreaterThan(0);
  });

  it("meets the road edge without a step", () => {
    const hw = track.halfWidth;
    for (let i = 0; i < track.samples.length; i += 97) {
      const p = track.samples[i];
      const t = track.tangents[i];
      for (const side of [-1, 1]) {
        const x = p.x - t.z * (hw + 1.5) * side;
        const z = p.z + t.x * (hw + 1.5) * side;
        const ground = terrainHeight(track, x, z, nearestSample(track, x, z));
        // Bridges excepted: there the ground drops away on purpose.
        if (ground < track.heights[i] - 0.8) continue;
        expect(Math.abs(ground - track.heights[i])).toBeLessThan(0.3);
      }
    }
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
