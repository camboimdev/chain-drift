/**
 * A driver for the rival ghosts. It drives the same physics as the player, so
 * the mock ghosts are real laps rather than drawn paths. It plans speed from
 * the bends ahead, steers by pure pursuit, catches slides and eases the
 * throttle when the rear lets go, like a tidy club racer.
 */

import { STEP, spawn, stepCar, type CarSpec, type CarState, type Input } from "./car";
import { LapClock, type Ghost } from "./lap";
import type { Track } from "./track";

const G = 9.81;
const WHEELBASE = 2.6;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Curvature (1/m) of the centreline around sample i. */
function curvature(track: Track, i: number, span: number): number {
  const n = track.samples.length;
  const a = track.tangents[(i - span + n) % n];
  const b = track.tangents[(i + span) % n];
  const turn = Math.abs(wrapAngle(Math.atan2(b.z, b.x) - Math.atan2(a.z, a.x)));
  const len = (2 * span * track.length) / n;
  return turn / len;
}

/** Fastest speed now that still lets the car slow for every bend ahead. */
function targetSpeed(track: Track, s: CarState, spec: CarSpec, pace: number): number {
  const n = track.samples.length;
  const stepLen = track.length / n;
  const mu = spec.grip * Math.min(1, spec.rearGrip + 0.03) * pace;
  const decel = 0.6 * mu * G;
  let best = 90;
  for (let d = 0; d <= 160; d += 4) {
    const i = (s.trackIndex + Math.round(d / stepLen)) % n;
    const k = curvature(track, i, Math.max(2, Math.round(6 / stepLen)));
    const vCorner = k > 1e-4 ? Math.sqrt((0.74 * mu * G) / k) : 90;
    best = Math.min(best, Math.sqrt(vCorner * vCorner + 2 * decel * d));
  }
  return best;
}

function botInput(s: CarState, track: Track, spec: CarSpec, pace: number): Input {
  const n = track.samples.length;
  const stepLen = track.length / n;
  const spd = Math.hypot(s.u, s.v);

  // Pure pursuit towards a point ahead on the centreline.
  const ld = 7 + spd * 0.45;
  const target = track.samples[(s.trackIndex + Math.round(ld / stepLen)) % n];
  const alpha = wrapAngle(Math.atan2(target.z - s.z, target.x - s.x) - s.heading);
  let wheel = Math.atan((2 * WHEELBASE * Math.sin(alpha)) / ld);
  // Countersteer: point the wheels where the car is actually going.
  wheel += s.drift * 0.6;
  const lock = spec.steer * (0.3 + 0.7 / (1 + Math.max(0, s.u) / 22));
  const steer = Math.max(-1, Math.min(1, wheel / (Math.abs(s.drift) > 0.06 ? spec.steer : lock)));

  const want = targetSpeed(track, s, spec, pace);
  const sliding = Math.abs(s.drift) > 0.07 || s.wheelspin;
  let throttle = 0;
  let brake = 0;
  // Squeeze the throttle in proportion to how straight the wheels are, and
  // back off when the rear starts to go, so power never steps the car out.
  const straight = 1 - Math.min(1, Math.abs(steer) * 1.4);
  if (s.u < want - 0.5) throttle = sliding ? 0.1 : 0.25 + 0.75 * straight;
  else if (s.u > want + 1) brake = Math.min(1, (s.u - want) / 2.5);
  else throttle = sliding ? 0.05 : 0.25;
  return { throttle, brake, steer, handbrake: false };
}

function drive(track: Track, spec: CarSpec, pace: number, onStep?: (car: CarState) => void) {
  let car = spawn(track);
  const clock = new LapClock(track);
  const cap = Math.round(300 / STEP);
  while (!clock.finished && clock.steps < cap) {
    car = stepCar(car, botInput(car, track, spec, pace), spec, track);
    clock.tick(car);
    onStep?.(car);
  }
  return clock;
}

/** Drives one lap and returns it as a ghost. */
export function botLap(name: string, track: Track, spec: CarSpec, pace: number): Ghost {
  return drive(track, spec, pace).toGhost(name);
}

/** For tests and tuning: one bot lap with how often it left the road. */
export function botLapStats(track: Track, spec: CarSpec, pace: number) {
  let off = 0;
  let maxDrift = 0;
  const clock = drive(track, spec, pace, (car) => {
    if (car.offRoad) off++;
    maxDrift = Math.max(maxDrift, Math.abs(car.drift));
  });
  return { finished: clock.finished, lapTime: clock.time, offRoadShare: off / clock.steps, maxDrift };
}

