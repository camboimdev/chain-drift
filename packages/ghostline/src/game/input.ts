/**
 * Keyboard, gamepad and the on-screen gear lever, merged into one Input read
 * each frame. Pedals and steering come from the keys (or a pad); the clutch
 * is Shift, the key is E, and the gear is wherever the mouse left the lever.
 * Shift + a number is a shortcut for the lever: Shift + 1..6 picks that gear,
 * Shift + R reverse and Shift + 0 neutral. Holding Shift is the clutch, so a
 * shortcut shift is always a clutched one.
 */

import type { Gear, Input } from "./car";

const held = new Set<string>();
let lever: Gear = 0;
const leverListeners = new Set<(gear: Gear) => void>();

const GAME_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "ShiftLeft", "ShiftRight", "KeyE",
]);

/** The on-screen shifter calls this as the knob enters or leaves a gate. */
export function setLever(gear: Gear): void {
  lever = gear;
}

/** Lets the on-screen shifter follow gear changes made from the keyboard. */
export function onLeverShortcut(listener: (gear: Gear) => void): () => void {
  leverListeners.add(listener);
  return () => leverListeners.delete(listener);
}

/** Shift + key → gear, or null when the key is not a gear shortcut. */
export function shortcutGear(code: string): Gear | null {
  const digit = /^(?:Digit|Numpad)([0-6])$/.exec(code);
  if (digit) return Number(digit[1]) as Gear;
  return code === "KeyR" ? -1 : null;
}

function onDown(e: KeyboardEvent) {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  held.add(e.code);
  const gear = e.shiftKey ? shortcutGear(e.code) : null;
  if (gear !== null) {
    e.preventDefault();
    lever = gear;
    leverListeners.forEach((l) => l(gear));
  }
}

function onUp(e: KeyboardEvent) {
  held.delete(e.code);
}

function onBlur() {
  held.clear();
}

export function attachKeyboard(): () => void {
  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("keydown", onDown);
    window.removeEventListener("keyup", onUp);
    window.removeEventListener("blur", onBlur);
    held.clear();
    lever = 0;
  };
}

const DEADZONE = 0.12;

type Driving = Pick<Input, "steer" | "throttle" | "brake" | "handbrake">;

function readPad(): Driving | null {
  const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
  const pad = pads.find((p) => p && p.connected);
  if (!pad) return null;
  const axis = pad.axes[0] ?? 0;
  const steer = Math.abs(axis) < DEADZONE ? 0 : axis;
  // Standard mapping: RT = 7, LT = 6, A = 0.
  const throttle = pad.buttons[7]?.value ?? 0;
  const brake = pad.buttons[6]?.value ?? 0;
  const handbrake = pad.buttons[0]?.value ?? 0;
  if (!steer && !throttle && !brake && !handbrake) return null;
  return { steer, throttle, brake, handbrake };
}

function readKeys(): Driving {
  const left = held.has("KeyA") || held.has("ArrowLeft");
  const right = held.has("KeyD") || held.has("ArrowRight");
  return {
    throttle: held.has("KeyW") || held.has("ArrowUp") ? 1 : 0,
    brake: held.has("KeyS") || held.has("ArrowDown") ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    handbrake: held.has("Space") ? 1 : 0,
  };
}

export function readInput(): Input {
  return {
    ...(readPad() ?? readKeys()),
    clutch: held.has("ShiftLeft") || held.has("ShiftRight") ? 1 : 0,
    gear: lever,
    ignition: held.has("KeyE"),
  };
}
