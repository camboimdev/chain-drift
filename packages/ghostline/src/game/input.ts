/** Keyboard and gamepad, merged into one Input read each frame. */

import type { Input } from "./car";

const held = new Set<string>();

const GAME_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space",
]);

function onDown(e: KeyboardEvent) {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  held.add(e.code);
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
  };
}

const DEADZONE = 0.12;

function readPad(): Input | null {
  const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
  const pad = pads.find((p) => p && p.connected);
  if (!pad) return null;
  const axis = pad.axes[0] ?? 0;
  const steer = Math.abs(axis) < DEADZONE ? 0 : axis;
  // Standard mapping: RT = 7, LT = 6, A = 0.
  const throttle = pad.buttons[7]?.value ?? 0;
  const brake = pad.buttons[6]?.value ?? 0;
  const handbrake = pad.buttons[0]?.pressed ?? false;
  if (!steer && !throttle && !brake && !handbrake) return null;
  return { steer, throttle, brake, handbrake };
}

export function readInput(): Input {
  const pad = readPad();
  if (pad) return pad;
  const left = held.has("KeyA") || held.has("ArrowLeft");
  const right = held.has("KeyD") || held.has("ArrowRight");
  return {
    throttle: held.has("KeyW") || held.has("ArrowUp") ? 1 : 0,
    brake: held.has("KeyS") || held.has("ArrowDown") ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    handbrake: held.has("Space"),
  };
}
