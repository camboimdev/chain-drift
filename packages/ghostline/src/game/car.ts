/**
 * Arcade car model.
 *
 * Deterministic by construction: a fixed time step, no randomness and only
 * plain arithmetic plus Math.sin/cos/exp, so the same inputs replay the same
 * lap. That is what will let a server re-run a submitted input log to check a
 * time once laps are worth something.
 */

import { locate, type Track } from "./track";

export const STEP = 1 / 120;

export interface CarSpec {
  id: string;
  name: string;
  /** Forward acceleration at standstill, m/s². */
  engine: number;
  /** Top speed on tarmac, m/s. */
  vmax: number;
  /** How fast sideways slip dies away; higher = more grip. */
  grip: number;
  /** Grip while the handbrake is held; lower = longer drifts. */
  driftGrip: number;
  /** Yaw rate at full lock, rad/s. */
  turn: number;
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
  /** Heading in radians; 0 faces +x. */
  heading: number;
  vx: number;
  vz: number;
  /** Smoothed steering actually applied to the wheels. */
  steer: number;
  /** Nearest centreline sample, kept for the local track search. */
  trackIndex: number;
  offRoad: boolean;
  /** Absolute sideways speed, used for drift feedback. */
  slip: number;
}

const BRAKE = 26;
const REVERSE_MAX = 8;
const DRAG = 0.12;
const OFFROAD_DRAG = 1.4;
const STEER_RATE = 5;

export function spawn(track: Track): CarState {
  const p = track.samples[0];
  const t = track.tangents[0];
  return {
    x: p.x,
    z: p.z,
    heading: Math.atan2(t.z, t.x),
    vx: 0,
    vz: 0,
    steer: 0,
    trackIndex: 0,
    offRoad: false,
    slip: 0,
  };
}

export function forwardSpeed(s: CarState): number {
  return s.vx * Math.cos(s.heading) + s.vz * Math.sin(s.heading);
}

/** Advances the car by one fixed step. Returns a new state. */
export function stepCar(s: CarState, input: Input, spec: CarSpec, track: Track): CarState {
  const dt = STEP;
  const fx = Math.cos(s.heading);
  const fz = Math.sin(s.heading);
  const rx = -fz;
  const rz = fx;

  let vF = s.vx * fx + s.vz * fz;
  let vR = s.vx * rx + s.vz * rz;

  const steer = s.steer + Math.max(-1, Math.min(1, input.steer - s.steer)) * Math.min(1, STEER_RATE * dt);

  // Longitudinal: engine fades towards top speed, brake then reverse.
  const vmax = s.offRoad ? spec.vmax * 0.55 : spec.vmax;
  if (input.throttle > 0) vF += input.throttle * spec.engine * Math.max(0, 1 - vF / vmax) * dt;
  if (input.brake > 0) {
    if (vF > 0.5) vF = Math.max(0, vF - input.brake * BRAKE * dt);
    else vF = Math.max(-REVERSE_MAX, vF - input.brake * spec.engine * 0.5 * dt);
  }
  if (input.handbrake) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 4 * dt);
  vF -= vF * (DRAG + (s.offRoad ? OFFROAD_DRAG : 0)) * dt;

  // Lateral: grip bleeds sideways slip; the handbrake keeps it alive (drift).
  const grip = input.handbrake ? spec.driftGrip : s.offRoad ? spec.grip * 0.5 : spec.grip;
  vR *= Math.exp(-grip * dt);

  // Yaw: needs speed to turn, tightens at low speed, a bit sharper in a drift.
  const speedFactor = Math.max(-1, Math.min(1, vF / 6)) / (1 + Math.abs(vF) / 45);
  const yaw = steer * spec.turn * speedFactor * (input.handbrake ? 1.15 : 1);
  const heading = s.heading + yaw * dt;

  const nfx = Math.cos(heading);
  const nfz = Math.sin(heading);
  const vx = nfx * vF + -nfz * vR;
  const vz = nfz * vF + nfx * vR;
  const x = s.x + vx * dt;
  const z = s.z + vz * dt;

  const hit = locate(track, x, z, s.trackIndex);
  return {
    x,
    z,
    heading,
    vx,
    vz,
    steer,
    trackIndex: hit.index,
    offRoad: Math.abs(hit.offset) > track.halfWidth,
    slip: Math.abs(vR),
  };
}
