/**
 * What the body and wheels of the drawn car do, on top of where the physics
 * puts it: front wheels follow the steering, every wheel turns with the road
 * (or not, when locked or spinning), and the body rides on springs, diving
 * under braking, squatting under power and leaning out of corners.
 *
 * Purely visual: the physics already moves weight between the axles; this
 * only shows it.
 */

import { WHEEL_R, type CarState } from "./car";

export interface CarMotion {
  /** Road-wheel angle, radians, positive right. */
  steer: number;
  /** Tread travelled by the front and rear tyres, metres (sets wheel spin). */
  frontTread: number;
  rearTread: number;
  /** Body attitude, radians: pitch positive nose-up, roll positive leaning right. */
  pitch: number;
  roll: number;
  /** Body drop on the springs, metres. */
  heave: number;
  pitchRate: number;
  rollRate: number;
  heaveRate: number;
}

/** Natural frequency and damping of the springs: a firm road car with a little bounce. */
const OMEGA = 9;
const ZETA = 0.42;
/** Radians of pitch and roll per m/s² of acceleration. */
const PITCH_GAIN = 0.0045;
const ROLL_GAIN = 0.0042;
/** Metres the body sinks per m/s² of braking or cornering. */
const HEAVE_GAIN = 0.0025;
const MAX_ANGLE = 0.09;

export function createMotion(): CarMotion {
  return { steer: 0, frontTread: 0, rearTread: 0, pitch: 0, roll: 0, heave: 0, pitchRate: 0, rollRate: 0, heaveRate: 0 };
}

function spring(x: number, rate: number, target: number, dt: number): [number, number] {
  const acc = OMEGA * OMEGA * (target - x) - 2 * ZETA * OMEGA * rate;
  const nextRate = rate + acc * dt;
  return [x + nextRate * dt, nextRate];
}

export function updateMotion(m: CarMotion, car: CarState, dt: number): void {
  m.steer = car.steer;
  m.frontTread += car.u * dt;
  m.rearTread += car.wheel * WHEEL_R * dt;

  // Sideways acceleration toward the corner's centre.
  const ay = car.u * car.r;
  const clampA = (a: number) => Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a));
  // Braking (ax < 0) dips the nose; power lifts it. The body leans away from the turn.
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    [m.pitch, m.pitchRate] = spring(m.pitch, m.pitchRate, clampA(car.ax * PITCH_GAIN), h);
    [m.roll, m.rollRate] = spring(m.roll, m.rollRate, clampA(-ay * ROLL_GAIN), h);
    [m.heave, m.heaveRate] = spring(m.heave, m.heaveRate, -Math.min(0.06, (Math.max(0, -car.ax) + Math.abs(ay) * 0.4) * HEAVE_GAIN), h);
  }
}
