/**
 * Free camera around the car, driven by the mouse: drag to look around, wheel
 * to zoom, double-click to snap back. After a moment without input it eases
 * back behind the car on its own.
 */

export interface Orbit {
  /** Extra yaw and pitch on top of the chase position, radians. */
  yaw: number;
  pitch: number;
  /** Distance behind the car, metres. */
  distance: number;
  /** Seconds since the last mouse input. */
  idle: number;
}

const RETURN_AFTER = 1.6;
const MIN_PITCH = -0.15;
const MAX_PITCH = 1.1;

export function createOrbit(): Orbit {
  return { yaw: 0, pitch: 0.18, distance: 10, idle: RETURN_AFTER };
}

export function attachOrbit(el: HTMLElement, orbit: Orbit): () => void {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const down = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    orbit.yaw -= (e.clientX - lastX) * 0.006;
    orbit.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, orbit.pitch + (e.clientY - lastY) * 0.004));
    lastX = e.clientX;
    lastY = e.clientY;
    orbit.idle = 0;
  };
  const up = (e: PointerEvent) => {
    dragging = false;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    orbit.distance = Math.max(5, Math.min(24, orbit.distance + e.deltaY * 0.01));
  };
  const reset = () => {
    orbit.yaw = 0;
    orbit.idle = RETURN_AFTER;
  };

  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("dblclick", reset);
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("wheel", wheel);
    el.removeEventListener("dblclick", reset);
  };
}

/** Eases the free yaw back to zero once the mouse has been still a while. */
export function settleOrbit(orbit: Orbit, dt: number): void {
  orbit.idle += dt;
  if (orbit.idle > RETURN_AFTER) {
    // Take the short way round.
    orbit.yaw = Math.atan2(Math.sin(orbit.yaw), Math.cos(orbit.yaw));
    orbit.yaw *= Math.exp(-2.5 * dt);
    orbit.pitch += (0.18 - orbit.pitch) * (1 - Math.exp(-2 * dt));
  }
}
