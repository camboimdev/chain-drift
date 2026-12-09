/**
 * A driver for the rival ghosts. It drives the same physics as the player, so
 * the mock ghosts are real laps rather than drawn paths. It plans speed from
 * the bends ahead, steers by pure pursuit, catches slides and eases the
 * throttle when the rear lets go, like a tidy club racer. It works the clutch
 * and the gear lever itself, with the same rules the player's box has.
 */

import { STEP, spawn, speedAt, steerLimit, stepCar, type CarSpec, type CarState, type Gear, type Input } from "./car";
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

const UPSHIFT_RPM = 7000;
const DOWNSHIFT_RPM = 3300;
const LAUNCH_RPM = 3600;

/**
 * A heel-and-toe driver's left foot and right hand: launches on a slipping
 * clutch, shifts up near the red line, blips the throttle on the way down.
 * Feed it pedal intents; it returns the full input with clutch and gear.
 */
export class Gearbox {
  private target: Gear = 0;
  private shifting = false;

  drive(car: CarState, intent: { throttle: number; brake: number; steer: number }): Input {
    const input: Input = { ...intent, handbrake: 0, clutch: 0, gear: this.target, ignition: car.stalled };
    const crawling = car.u < speedAt(1, 2600);

    if (this.shifting) {
      input.clutch = 1;
      // Rev-match a downshift with a blip; lift for an upshift.
      input.throttle = this.target < car.gear || car.gear === 0 ? (car.rpm < 5200 ? 0.55 : 0) : 0;
      if (car.gear === this.target && car.clutch >= 0.75) this.shifting = false;
      return input;
    }

    if (this.target === 0 || (crawling && this.target > 1)) return this.shift(1, input);
    if (!car.clutchLocked) return this.launch(car, intent, input, crawling);
    if (this.target < 6 && car.rpm > UPSHIFT_RPM) return this.shift((this.target + 1) as Gear, input);
    const lower = (this.target - 1) as Gear;
    if (this.target > 1 && car.rpm < DOWNSHIFT_RPM && car.u < speedAt(lower, 6600)) return this.shift(lower, input);

    return input;
  }

  /** Clutch not yet biting: rev up, then feed it in on a slip, or just let it out. */
  private launch(car: CarState, intent: { brake: number }, input: Input, crawling: boolean): Input {
    if (!crawling) return { ...input, clutch: 0 };
    if (intent.brake > 0) return { ...input, clutch: 1, throttle: 0 };
    return { ...input, clutch: car.rpm < LAUNCH_RPM * 0.8 ? 1 : 0.6, throttle: car.rpm < LAUNCH_RPM ? 1 : 0.4 };
  }

  private shift(to: Gear, input: Input): Input {
    this.target = to;
    this.shifting = true;
    return { ...input, gear: to, clutch: 1, throttle: 0 };
  }
}

function botInput(s: CarState, track: Track, spec: CarSpec, pace: number, box: Gearbox): Input {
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
  const steer = Math.max(-1, Math.min(1, wheel / steerLimit(spec, s, Math.sign(wheel))));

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
  return box.drive(s, { throttle, brake, steer });
}

function drive(track: Track, spec: CarSpec, pace: number, onStep?: (car: CarState) => void) {
  let car = spawn(track);
  const clock = new LapClock(track);
  const box = new Gearbox();
  const cap = Math.round(300 / STEP);
  while (!clock.finished && clock.steps < cap) {
    car = stepCar(car, botInput(car, track, spec, pace, box), spec, track);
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

