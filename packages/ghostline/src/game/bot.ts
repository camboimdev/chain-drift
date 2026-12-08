/**
 * A simple driver that follows the centreline. It drives the same physics as
 * the player, so the mock ghosts are real laps rather than drawn paths.
 */

import { STEP, spawn, stepCar, forwardSpeed, type CarSpec, type CarState, type Input } from "./car";
import { LapClock, type Ghost } from "./lap";
import type { Track } from "./track";

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** How much the track turns over the next `metres`, in radians. */
function bendAhead(track: Track, index: number, metres: number): number {
  const n = track.samples.length;
  const stepLen = track.length / n;
  const k = Math.max(1, Math.round(metres / stepLen));
  const a = track.tangents[index];
  const b = track.tangents[(index + k) % n];
  return Math.abs(wrapAngle(Math.atan2(b.z, b.x) - Math.atan2(a.z, a.x)));
}

function botInput(s: CarState, track: Track, pace: number): Input {
  const n = track.samples.length;
  const stepLen = track.length / n;
  const v = forwardSpeed(s);
  const look = Math.round((10 + v * 0.45) / stepLen);
  const target = track.samples[(s.trackIndex + look) % n];
  const want = Math.atan2(target.z - s.z, target.x - s.x);
  const err = wrapAngle(want - s.heading);
  const steer = Math.max(-1, Math.min(1, err * 3));

  const bend = Math.max(bendAhead(track, s.trackIndex, 40), bendAhead(track, s.trackIndex, 80) * 0.8);
  const targetSpeed = Math.max(16, (60 - bend * 48) * pace);
  return {
    throttle: v < targetSpeed ? 1 : 0,
    brake: v > targetSpeed + 3 ? 1 : 0,
    steer,
    handbrake: false,
  };
}

/** Drives one lap and returns it as a ghost. */
export function botLap(name: string, track: Track, spec: CarSpec, pace: number): Ghost {
  let car = spawn(track);
  const clock = new LapClock(track);
  const cap = Math.round(300 / STEP);
  while (!clock.finished && clock.steps < cap) {
    car = stepCar(car, botInput(car, track, pace), spec, track);
    clock.tick(car);
  }
  return clock.toGhost(name);
}
