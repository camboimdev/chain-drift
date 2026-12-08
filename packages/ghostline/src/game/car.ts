/**
 * Car physics: a two-axle ("bicycle") vehicle model with real tyre behaviour.
 *
 * - Each axle makes lateral force from its slip angle through a Pacejka-style
 *   curve: grip rises to a peak around 9° of slip and falls off past it, so a
 *   car that is pushed too far slides instead of turning tighter.
 * - Longitudinal and lateral force share one friction circle per axle. Power
 *   on the driven rear axle, braking or the handbrake all eat into the
 *   cornering grip that axle has left: that is what makes oversteer and drift.
 * - Load moves to the front under braking and to the rear under power, so
 *   lifting mid-corner or trail-braking rotates the car.
 *
 * Deterministic by construction: fixed sub-steps, no randomness. The same
 * inputs replay the same lap, so a server can re-run an input log to check a
 * submitted time.
 */

import { locate, type Track } from "./track";

/** Simulation tick. Physics runs SUBSTEPS integrations per tick. */
export const STEP = 1 / 120;
const SUBSTEPS = 4;
const G = 9.81;

export interface CarSpec {
  id: string;
  name: string;
  /** kg */
  mass: number;
  /** Peak engine power at the wheels, W. */
  power: number;
  /** Tyre friction coefficient on tarmac. */
  grip: number;
  /** Rear grip relative to the front; below 1 the car is looser. */
  rearGrip: number;
  /** Share of the weight on the front axle at rest. */
  frontWeight: number;
  /** Full steering lock, radians. */
  steer: number;
  /** Rear grip while the handbrake is pulled, relative to normal. */
  handbrake: number;
  /** Aerodynamic drag, N per (m/s)². Sets top speed with power. */
  drag: number;
}

export interface Input {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  handbrake: boolean;
}

export const NO_INPUT: Input = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export interface CarState {
  x: number;
  z: number;
  /** Heading in radians; 0 faces +x, increasing turns right. */
  heading: number;
  /** Velocity in the car's frame: forward and to the right, m/s. */
  u: number;
  v: number;
  /** Yaw rate, rad/s, positive turning right. */
  r: number;
  /** Road-wheel angle actually applied, radians. */
  steer: number;
  /** Pedals after the driver's foot travel. */
  throttle: number;
  brake: number;
  /** Longitudinal acceleration, for weight transfer. */
  ax: number;
  trackIndex: number;
  offRoad: boolean;
  /** Angle between where the car points and where it goes, radians. */
  drift: number;
  /** 0..1: how hard the tyres are sliding (drives marks and sound). */
  skid: number;
  /** Rear wheels spinning under power. */
  wheelspin: boolean;
  gear: number;
  rpm: number;
}

const CG_HEIGHT = 0.45;
/** Tyres lose a little friction per extra load, which tames weight-transfer spikes. */
const LOAD_SENSITIVITY = 0.15;
const WHEELBASE = 2.6;
/** Pacejka-style lateral curve: peak near 9.6° of slip, ~85% when fully sliding. */
const PAC_B = 14;
const PAC_C = 1.35;
/** Below this forward speed slip angles are measured against it, to stay stable at rest. */
const SLIP_FLOOR = 3;
const GEAR_TOP = [0, 13, 22, 32, 43, 55, 200];
const IDLE_RPM = 900;
const RED_LINE = 7400;

function lateralCurve(alpha: number): number {
  return Math.sin(PAC_C * Math.atan(PAC_B * alpha));
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function spawn(track: Track): CarState {
  const p = track.samples[0];
  const t = track.tangents[0];
  return {
    x: p.x,
    z: p.z,
    heading: Math.atan2(t.z, t.x),
    u: 0,
    v: 0,
    r: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    ax: 0,
    trackIndex: 0,
    offRoad: false,
    drift: 0,
    skid: 0,
    wheelspin: false,
    gear: 1,
    rpm: IDLE_RPM,
  };
}

export function forwardSpeed(s: CarState): number {
  return s.u;
}

/**
 * How far the wheels may turn at this speed. Lock narrows as speed rises so a
 * keyboard tap does not throw the car, but opens fully when steering into a
 * slide: catching a drift needs real countersteer.
 */
function steerLimit(spec: CarSpec, s: CarState, target: number): number {
  const narrowed = spec.steer * (0.3 + 0.7 / (1 + Math.max(0, s.u) / 22));
  const beta = Math.atan2(s.v, Math.max(Math.abs(s.u), 1));
  const counter = Math.abs(beta) > 0.06 && Math.sign(target) === Math.sign(beta);
  return counter ? spec.steer : narrowed;
}

function driverStep(s: CarState, input: Input, spec: CarSpec, dt: number) {
  const target = clamp(input.steer, -1, 1);
  const want = target * steerLimit(spec, s, target);
  // Hands turn the wheel at a finite rate; letting go returns it quicker.
  const rate = (target === 0 ? 3.2 : 2.4) * spec.steer;
  const steer = s.steer + clamp(want - s.steer, -rate * dt, rate * dt);
  const throttle = s.throttle + clamp(input.throttle - s.throttle, -8 * dt, 5 * dt);
  const brake = s.brake + clamp(input.brake - s.brake, -10 * dt, 7 * dt);
  return { steer, throttle, brake };
}

function integrate(s: CarState, input: Input, spec: CarSpec, dt: number): CarState {
  const { steer, throttle, brake } = driverStep(s, input, spec, dt);
  const m = spec.mass;
  const a = WHEELBASE * (1 - spec.frontWeight); // CG to front axle
  const b = WHEELBASE * spec.frontWeight; // CG to rear axle
  const iz = m * a * b;

  // Vertical load, with weight transfer from the last step's acceleration.
  const transfer = (m * s.ax * CG_HEIGHT) / WHEELBASE;
  const fzF = Math.max(0.1 * m * G, m * G * spec.frontWeight - transfer);
  const fzR = Math.max(0.1 * m * G, m * G * (1 - spec.frontWeight) + transfer);

  const surface = s.offRoad ? 0.62 : 1;
  const muF = spec.grip * surface;
  const muR = spec.grip * spec.rearGrip * surface * (input.handbrake ? spec.handbrake : 1);
  const nominal = 0.5 * m * G;
  const loadMu = (fz: number) => 1 - LOAD_SENSITIVITY * (fz / nominal - 1);
  const maxF = muF * loadMu(fzF) * fzF;
  const maxR = muR * loadMu(fzR) * fzR;

  // Slip angles.
  const uRef = Math.max(Math.abs(s.u), SLIP_FLOOR);
  const dir = s.u >= 0 ? 1 : -1;
  const alphaF = Math.atan2(s.v + a * s.r, uRef) - steer * dir;
  const alphaR = Math.atan2(s.v - b * s.r, uRef);

  // Longitudinal demand: rear-wheel drive, front-biased brakes.
  let fxR = 0;
  let fxF = 0;
  if (throttle > 0) {
    const traction = 0.62 * m * G;
    fxR += throttle * Math.min(traction, spec.power / Math.max(Math.abs(s.u), 1));
  }
  if (brake > 0) {
    if (s.u > 0.4) {
      // Front-biased brakes with ABS: each axle stops just short of locking.
      const total = brake * 1.15 * m * G;
      fxF -= Math.min(total * 0.7, maxF * 0.9);
      fxR -= Math.min(total * 0.3, maxR * 0.9);
    } else {
      // Stopped or rolling back: the brake pedal means reverse.
      fxR -= brake * 0.3 * m * G;
    }
  }
  if (input.handbrake && Math.abs(s.u) > 0.2) fxR -= Math.sign(s.u) * maxR * 0.6;

  // Friction circle per axle: longitudinal first, lateral gets what is left.
  // A spinning or locked axle drops to sliding friction.
  const share = (fx: number, max: number) => {
    if (Math.abs(fx) <= max) return { fx, left: Math.sqrt(max * max - fx * fx), sliding: false };
    const slideFx = Math.sign(fx) * max * 0.82;
    return { fx: slideFx, left: Math.sqrt(Math.max(0, (max * 0.92) ** 2 - slideFx * slideFx)), sliding: true };
  };
  const rear = share(fxR, maxR);
  const front = share(fxF, maxF);
  const wheelspin = rear.sliding && fxR > 0;

  const fyF = clamp(-maxF * lateralCurve(alphaF), -front.left, front.left);
  const fyR = clamp(-maxR * lateralCurve(alphaR), -rear.left, rear.left);

  // Rolling resistance (much higher on grass and gravel) and drag.
  const roll = (0.015 + (s.offRoad ? 0.11 : 0)) * m * G * Math.tanh(s.u / 1.5);
  const aero = spec.drag * s.u * Math.abs(s.u);

  const cos = Math.cos(steer);
  const sin = Math.sin(steer);
  const fx = rear.fx + front.fx * cos - fyF * sin - roll - aero;
  const fy = fyR + fyF * cos + front.fx * sin;
  const mz = a * (fyF * cos + front.fx * sin) - b * fyR;

  const ax = fx / m;
  let u = s.u + (ax + s.v * s.r) * dt;
  let v = s.v + (fy / m - s.u * s.r) * dt;
  let r = s.r + (mz / iz) * dt;

  // Parked: let the car settle instead of creeping on numerical noise.
  if (throttle === 0 && Math.abs(u) < 0.15 && Math.abs(v) < 0.15 && (brake > 0 || input.handbrake)) {
    u = 0;
    v = 0;
    r *= 0.5;
  }

  const heading = s.heading + r * dt;
  const c = Math.cos(heading);
  const sn = Math.sin(heading);
  const x = s.x + (u * c - v * sn) * dt;
  const z = s.z + (u * sn + v * c) * dt;

  // Feedback for the driver: drift angle, how hard the tyres work, the engine.
  const spd = Math.hypot(u, v);
  const drift = spd > 3 ? Math.atan2(v, Math.abs(u)) : 0;
  const slideR = Math.max(0, Math.abs(alphaR) - 0.17) * 3;
  const slideF = Math.max(0, Math.abs(alphaF) - 0.17) * 3;
  const locked = front.sliding && fxF < 0 ? 0.7 : 0;
  const skid = spd > 2 ? clamp(Math.max(slideR, slideF * 0.7, wheelspin ? 0.8 : 0, locked), 0, 1) : 0;

  let gear = 1;
  while (gear < GEAR_TOP.length - 2 && Math.abs(u) > GEAR_TOP[gear]) gear++;
  const lo = GEAR_TOP[gear - 1] * 0.62;
  const hi = GEAR_TOP[gear];
  let rpm = 2400 + clamp((Math.abs(u) - lo) / (hi - lo), 0, 1) * (RED_LINE - 2400);
  if (wheelspin) rpm = Math.min(RED_LINE, rpm + 1800);
  if (Math.abs(u) < 1) rpm = IDLE_RPM + throttle * 2500;

  return {
    x,
    z,
    heading,
    u,
    v,
    r,
    steer,
    throttle,
    brake,
    ax: s.ax + (ax - s.ax) * Math.min(1, 12 * dt),
    trackIndex: s.trackIndex,
    offRoad: s.offRoad,
    drift,
    skid,
    wheelspin,
    gear,
    rpm,
  };
}

/** Advances the car by one tick (SUBSTEPS integrations). Returns a new state. */
export function stepCar(s: CarState, input: Input, spec: CarSpec, track: Track): CarState {
  let next = s;
  const dt = STEP / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) next = integrate(next, input, spec, dt);
  const hit = locate(track, next.x, next.z, next.trackIndex);
  return { ...next, trackIndex: hit.index, offRoad: Math.abs(hit.offset) > track.halfWidth };
}
