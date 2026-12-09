/**
 * Car physics: a two-axle ("bicycle") vehicle model with a real drivetrain.
 *
 * - Each axle makes lateral force from its slip angle through a Pacejka-style
 *   curve, inside one friction circle per axle.
 * - The engine is a spinning mass with a torque curve, a rev limiter and
 *   internal friction. It reaches the rear wheels through a clutch and a
 *   six-speed manual gearbox. The clutch is either locked or slipping: drop
 *   it at idle and the engine stalls.
 * - The rear wheels spin on their own. Their force comes from combined slip
 *   (how much faster or slower the tyre turns than the road, plus its slip
 *   angle), so a bit of wheelspin still corners, while a lot of it, or a
 *   locked wheel, gives up the side grip and the rear steps out.
 * - The handbrake is a lever that clamps the rear wheels. Locked rear tyres
 *   slide against the direction they move, which is what swings the car into
 *   a drift. With the clutch out and a gear in, it drags the engine down too.
 * - Load moves to the front under braking and to the rear under power.
 *
 * Deterministic by construction: fixed sub-steps, no randomness. The same
 * inputs replay the same lap, so a server can re-run an input log to check a
 * submitted time.
 */

import { poseOn } from "./terrain";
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
  /** Peak engine power, W. */
  power: number;
  /** Tyre friction coefficient on tarmac. */
  grip: number;
  /** Rear grip relative to the front; below 1 the car is looser. */
  rearGrip: number;
  /** Share of the weight on the front axle at rest. */
  frontWeight: number;
  /** Full steering lock, radians. */
  steer: number;
  /** Handbrake clamping force at full pull, as a share of the car's weight. */
  handbrake: number;
  /** Aerodynamic drag, N per (m/s)². Sets top speed with power. */
  drag: number;
}

/** Lever positions: -1 reverse, 0 neutral, 1..6 forward gears. */
export type Gear = -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Input {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  /** How hard the handbrake lever is pulled, 0..1. */
  handbrake: number;
  /** Clutch pedal, 0 released (engaged) .. 1 floored (disengaged). */
  clutch: number;
  /** Where the driver is pushing the gear lever. */
  gear: Gear;
  /** Turns the key: restarts a stalled engine with the clutch in or in neutral. */
  ignition: boolean;
}

export const NO_INPUT: Input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, gear: 0, ignition: false };

export interface CarState {
  x: number;
  z: number;
  /** Height of the road or ground under the car, and how the car sits on it. */
  y: number;
  pitch: number;
  roll: number;
  /** Heading in radians; 0 faces +x, increasing turns right. */
  heading: number;
  /** Velocity in the car's frame: forward and to the right, m/s. */
  u: number;
  v: number;
  /** Yaw rate, rad/s, positive turning right. */
  r: number;
  /** Road-wheel angle actually applied, radians. */
  steer: number;
  /** Pedals and lever after the driver's foot and hand travel. */
  throttle: number;
  brake: number;
  clutch: number;
  lever: number;
  /** Gear actually engaged. Differs from the lever while it grinds. */
  gear: Gear;
  /** The lever is pushed into a gear the box refuses (no clutch). */
  grinding: boolean;
  /** Engine speed, rad/s. */
  engine: number;
  stalled: boolean;
  /** Clutch plates turning together. */
  clutchLocked: boolean;
  /** Rear wheel speed, rad/s. */
  wheel: number;
  /** Longitudinal acceleration, for weight transfer. */
  ax: number;
  trackIndex: number;
  offRoad: boolean;
  /** Angle between where the car points and where it goes, radians. */
  drift: number;
  /** 0..1: how hard the tyres are sliding (drives marks and sound). */
  skid: number;
  wheelspin: boolean;
  wheelsLocked: boolean;
  rpm: number;
}

const CG_HEIGHT = 0.45;
/** Tyres lose a little friction per extra load, which tames weight-transfer spikes. */
const LOAD_SENSITIVITY = 0.15;
const WHEELBASE = 2.6;
/** Pacejka-style lateral curve: peak near 9.5° of slip, ~93% when fully sliding. */
const PAC_B = 14;
const PAC_C = 1.35;
const PEAK_SLIP = 0.16;
/** Slip ratio where a tyre pulls hardest. */
const KAPPA_PEAK = 0.1;
/** Same curve shape, normalised so combined slip peaks at 1. */
const COMBINED_B = Math.tan(Math.PI / (2 * PAC_C));
/** Below this forward speed slip angles are measured against it, to stay stable at rest. */
const SLIP_FLOOR = 3;

export const WHEEL_R = 0.32;
/** Both rear wheels, axle and diff, kg·m². */
const WHEEL_INERTIA = 2.2;
const ENGINE_INERTIA = 0.2;
export const GEAR_RATIOS: Record<Gear, number> = { [-1]: -3.3, 0: 0, 1: 3.4, 2: 2.15, 3: 1.55, 4: 1.2, 5: 0.98, 6: 0.82 };
const FINAL_DRIVE = 3.9;
const DRIVELINE = 0.9;
/** Torque the clutch holds fully engaged, N·m. More than any engine here makes. */
const CLUTCH_TORQUE = 650;

const RPM = 60 / (2 * Math.PI);
export const IDLE_RPM = 850;
export const RED_LINE = 7400;
const LIMITER_RPM = 7550;
const STALL_RPM = 420;
const MAX_RPM = 9500;
/** Torque curve as share of peak: [rpm, share]. Peak power lands near 6,500 rpm. */
const TORQUE_CURVE: [number, number][] = [
  [0, 0.35],
  [1000, 0.55],
  [2500, 0.8],
  [4500, 1],
  [6500, 0.93],
  [7600, 0.8],
];

function lateralCurve(alpha: number): number {
  return Math.sin(PAC_C * Math.atan(PAC_B * alpha));
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function torqueShare(rpm: number): number {
  for (let i = 1; i < TORQUE_CURVE.length; i++) {
    const [r1, s1] = TORQUE_CURVE[i];
    if (rpm <= r1) {
      const [r0, s0] = TORQUE_CURVE[i - 1];
      return s0 + ((s1 - s0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return TORQUE_CURVE[TORQUE_CURVE.length - 1][1];
}

/** Peak engine torque that gives the spec's power at 6,500 rpm. */
function peakTorque(spec: CarSpec): number {
  return spec.power / ((6500 / RPM) * torqueShare(6500));
}

/** Clutch engagement from pedal travel: the bite point sits in the middle of the pedal. */
export function engagement(pedal: number): number {
  return clamp((0.8 - pedal) / 0.55, 0, 1);
}

/** Road speed (m/s) at which a gear reaches the given rpm. */
export function speedAt(gear: Gear, rpm: number): number {
  const ratio = GEAR_RATIOS[gear] * FINAL_DRIVE;
  return ratio === 0 ? Infinity : ((rpm / RPM) * WHEEL_R) / Math.abs(ratio);
}

export function spawn(track: Track): CarState {
  const p = track.samples[0];
  const t = track.tangents[0];
  const heading = Math.atan2(t.z, t.x);
  return {
    x: p.x,
    z: p.z,
    ...poseOn(track, p.x, p.z, heading, 0),
    heading,
    u: 0,
    v: 0,
    r: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    clutch: 0,
    lever: 0,
    gear: 0,
    grinding: false,
    engine: IDLE_RPM / RPM,
    stalled: false,
    clutchLocked: false,
    wheel: 0,
    ax: 0,
    trackIndex: 0,
    offRoad: false,
    drift: 0,
    skid: 0,
    wheelspin: false,
    wheelsLocked: false,
    rpm: IDLE_RPM,
  };
}

/**
 * How far the wheels may turn at this speed. At speed the lock stops a little
 * past the angle where the front tyres give their most grip, so a full
 * keyboard press turns the car as hard as it can without washing out. Steering
 * into a slide opens the full lock: catching a drift needs real countersteer.
 */
export function steerLimit(spec: CarSpec, s: CarState, target: number): number {
  const beta = Math.atan2(s.v, Math.max(Math.abs(s.u), 1));
  const counter = Math.abs(beta) > 0.06 && Math.sign(target) === Math.sign(beta);
  if (counter) return spec.steer;
  const u2 = Math.max(s.u * s.u, 1);
  const grip = Math.atan((WHEELBASE * spec.grip * G) / u2) + PEAK_SLIP * 0.25;
  return Math.min(spec.steer, grip);
}

function driverStep(s: CarState, input: Input, spec: CarSpec, dt: number) {
  const target = clamp(input.steer, -1, 1);
  const want = target * steerLimit(spec, s, target);
  // Hands turn the wheel at a finite rate. Letting go, or flicking it the
  // other way, is quicker: the wheel self-centres and helps the hands.
  const reversing = target === 0 || Math.sign(want - s.steer) !== Math.sign(s.steer);
  const rate = (reversing ? 5 : 2.4) * spec.steer;
  const steer = s.steer + clamp(want - s.steer, -rate * dt, rate * dt);
  const throttle = s.throttle + clamp(input.throttle - s.throttle, -8 * dt, 4 * dt);
  const brake = s.brake + clamp(input.brake - s.brake, -10 * dt, 7 * dt);
  // A foot floors the clutch quickly and lets it out over a quarter second.
  const clutch = s.clutch + clamp(input.clutch - s.clutch, -4 * dt, 12 * dt);
  const lever = s.lever + clamp(input.handbrake - s.lever, -10 * dt, 8 * dt);
  return { steer, throttle, brake, clutch, lever };
}

/** The box lets a gear in only with the clutch down; reverse only when nearly stopped. */
function selectGear(s: CarState, input: Input, clutch: number): Gear {
  if (input.gear === s.gear || input.gear === 0) return input.gear;
  const clutchDown = clutch >= 0.75;
  const reverseOk = input.gear !== -1 || Math.abs(s.u) < 1;
  return clutchDown && reverseOk ? input.gear : 0;
}

function integrate(s: CarState, input: Input, spec: CarSpec, dt: number): CarState {
  const { steer, throttle, brake, clutch, lever } = driverStep(s, input, spec, dt);
  const gear = selectGear(s, input, clutch);
  const m = spec.mass;
  const a = WHEELBASE * (1 - spec.frontWeight); // CG to front axle
  const b = WHEELBASE * spec.frontWeight; // CG to rear axle
  // Yaw inertia: a little more than two point masses at the axles (engine, seats, fuel).
  const iz = 1.15 * m * a * b;

  // Vertical load, with weight transfer from the last step's acceleration.
  const transfer = (m * s.ax * CG_HEIGHT) / WHEELBASE;
  const fzF = Math.max(0.1 * m * G, m * G * spec.frontWeight - transfer);
  const fzR = Math.max(0.1 * m * G, m * G * (1 - spec.frontWeight) + transfer);

  const surface = s.offRoad ? 0.62 : 1;
  const nominal = 0.5 * m * G;
  const loadMu = (fz: number) => 1 - LOAD_SENSITIVITY * (fz / nominal - 1);
  const maxF = spec.grip * surface * loadMu(fzF) * fzF;
  const maxR = spec.grip * spec.rearGrip * surface * loadMu(fzR) * fzR;

  // Slip angles.
  const uRef = Math.max(Math.abs(s.u), SLIP_FLOOR);
  const dir = s.u >= 0 ? 1 : -1;
  const alphaF = Math.atan2(s.v + a * s.r, uRef) - steer * dir;
  const alphaR = Math.atan2(s.v - b * s.r, uRef);

  // Front axle: free-rolling, brakes with ABS so they stop just short of locking.
  const pedal = brake * 1.15 * m * G;
  const fxF = Math.abs(s.u) > 0.3 ? -Math.sign(s.u) * Math.min(pedal * 0.7, maxF * 0.9) : 0;
  const leftF = Math.sqrt(maxF * maxF - fxF * fxF);
  const fyF = clamp(-maxF * lateralCurve(alphaF), -leftF, leftF);

  // Engine torque: throttle on the curve, an idle governor, a limiter, friction.
  let engine = s.engine;
  let stalled = s.stalled;
  const rpmNow = engine * RPM;
  const idleOpen = stalled ? 0 : clamp(((IDLE_RPM * 1.05 - rpmNow) / IDLE_RPM) * 2.5, 0, 0.3);
  const limiter = rpmNow > LIMITER_RPM;
  const open = stalled || limiter ? 0 : Math.max(throttle, idleOpen);
  const friction = engine > 0 ? 14 + 0.035 * engine : 0;
  const te = open * peakTorque(spec) * torqueShare(rpmNow) - friction;

  // Gearbox and clutch.
  const ratio = GEAR_RATIOS[gear] * FINAL_DRIVE;
  const capacity = ratio !== 0 ? CLUTCH_TORQUE * engagement(clutch) : 0;
  let clutchLocked = s.clutchLocked && ratio !== 0 && gear === s.gear && Math.abs(te) <= capacity;
  // Torque reaching the rear wheels from the gearbox, and the inertia behind them.
  let drive: number;
  let inertia: number;
  const plateSlip = engine - s.wheel * ratio;
  if (clutchLocked) {
    drive = te * ratio * DRIVELINE;
    inertia = WHEEL_INERTIA + ENGINE_INERTIA * ratio * ratio;
  } else {
    const tc = ratio !== 0 ? capacity * Math.sign(plateSlip) : 0;
    drive = tc * ratio * DRIVELINE;
    inertia = WHEEL_INERTIA;
    engine = Math.max(0, engine + ((te - tc) / ENGINE_INERTIA) * dt);
  }

  // Rear tyres: combined slip from wheel speed against the road and slip angle.
  const kappa = (s.wheel * WHEEL_R - s.u) / uRef;
  const nx = kappa / KAPPA_PEAK;
  const ny = Math.tan(alphaR) / Math.tan(PEAK_SLIP);
  const sigma = Math.hypot(nx, ny);
  const total = maxR * Math.sin(PAC_C * Math.atan(COMBINED_B * sigma));
  const fxR = sigma > 1e-9 ? (total * nx) / sigma : 0;
  const fyR = sigma > 1e-9 ? (-total * ny) / sigma : 0;

  // Spin the wheels: semi-implicit, so a light wheel on a stiff tyre stays stable.
  const stiffness = (maxR * PAC_C * COMBINED_B * WHEEL_R) / (uRef * KAPPA_PEAK);
  const denom = inertia + dt * WHEEL_R * stiffness;
  let wheel = s.wheel + (dt * (drive - fxR * WHEEL_R)) / denom;
  // Brake torque on the rear wheels: service brakes (ABS) plus the handbrake.
  // Brakes slow the wheel and hold it once it stops.
  const rearBrake = Math.min(pedal * 0.3, maxR * 0.9) * WHEEL_R + lever * spec.handbrake * m * G * WHEEL_R;
  const brakeStep = (dt * rearBrake) / denom;
  wheel = Math.abs(wheel) <= brakeStep ? 0 : wheel - Math.sign(wheel) * brakeStep;

  if (clutchLocked) {
    engine = Math.max(0, wheel * ratio);
  } else if (ratio !== 0 && capacity >= Math.abs(te)) {
    // Plates meet: lock them together.
    const after = engine - wheel * ratio;
    if (Math.sign(after) !== Math.sign(plateSlip) || Math.abs(after) < 4) {
      clutchLocked = true;
      engine = Math.max(0, wheel * ratio);
    }
  }

  // Stall below a few hundred rpm; the key brings it back with the drive cut.
  if (!stalled && engine * RPM < STALL_RPM) stalled = true;
  if (stalled && input.ignition && (ratio === 0 || engagement(clutch) === 0)) {
    stalled = false;
    engine = IDLE_RPM / RPM;
    clutchLocked = false;
  }
  engine = Math.min(engine, MAX_RPM / RPM);

  const rolling = (0.015 + (s.offRoad ? 0.11 : 0)) * m * G * Math.tanh(s.u / 1.5);
  const aero = spec.drag * s.u * Math.abs(s.u);
  const cos = Math.cos(steer);
  const sin = Math.sin(steer);
  // Gravity along the slope: uphill slows the car, a camber pushes it sideways.
  const slopeX = m * G * Math.sin(s.pitch);
  const slopeY = m * G * Math.sin(s.roll);
  const others = fxF * cos - fyF * sin - rolling - aero - slopeX;

  const fx = fxR + others;
  const fy = fyR + fyF * cos + fxF * sin - slopeY;
  const mz = a * (fyF * cos + fxF * sin) - b * fyR;

  const ax = fx / m;
  let u = s.u + (ax + s.v * s.r) * dt;
  let v = s.v + (fy / m - s.u * s.r) * dt;
  let r = s.r + (mz / iz) * dt;

  // Held on the brakes: let the car settle instead of creeping on numerical noise.
  const held = rearBrake / WHEEL_R + pedal * 0.7 > Math.abs(drive / WHEEL_R);
  if (held && (brake > 0 || lever > 0) && Math.abs(u) < 0.15 && Math.abs(v) < 0.15) {
    u = 0;
    v = 0;
    r *= 0.5;
    wheel = 0;
  }

  const heading = s.heading + r * dt;
  const c = Math.cos(heading);
  const sn = Math.sin(heading);
  const x = s.x + (u * c - v * sn) * dt;
  const z = s.z + (u * sn + v * c) * dt;

  // Feedback for the driver: drift angle, how hard the tyres work, the engine.
  const spd = Math.hypot(u, v);
  const drift = spd > 3 ? Math.atan2(v, Math.abs(u)) : 0;
  const wheelspin = kappa > 0.25 && wheel * WHEEL_R - u > 1;
  const wheelsLocked = wheel === 0 && Math.abs(u) > 1;
  const slideR = clamp((sigma - 1.3) * 0.6, 0, 1);
  const slideF = Math.max(0, Math.abs(alphaF) - 0.2) * 3;
  const skid = spd > 2 || wheelspin ? clamp(Math.max(slideR, slideF * 0.7, wheelspin ? 0.6 : 0), 0, 1) : 0;

  return {
    x,
    z,
    y: s.y,
    pitch: s.pitch,
    roll: s.roll,
    heading,
    u,
    v,
    r,
    steer,
    throttle,
    brake,
    clutch,
    lever,
    gear,
    grinding: input.gear !== gear,
    engine,
    stalled,
    clutchLocked,
    wheel,
    ax: s.ax + (ax - s.ax) * Math.min(1, 12 * dt),
    trackIndex: s.trackIndex,
    offRoad: s.offRoad,
    drift,
    skid,
    wheelspin,
    wheelsLocked,
    rpm: engine * RPM,
  };
}

/** Advances the car by one tick (SUBSTEPS integrations). Returns a new state. */
export function stepCar(s: CarState, input: Input, spec: CarSpec, track: Track): CarState {
  let next = s;
  const dt = STEP / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) next = integrate(next, input, spec, dt);
  const hit = locate(track, next.x, next.z, next.trackIndex);
  const pose = poseOn(track, next.x, next.z, next.heading, hit.index);
  return { ...next, ...pose, trackIndex: hit.index, offRoad: Math.abs(hit.offset) > track.halfWidth };
}
