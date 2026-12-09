import { forwardRef, useImperativeHandle, useMemo } from "react";
import * as THREE from "three";

/** How many tyre-mark segments stay on the road before the oldest are reused. */
const SEGMENTS = 6000;
const HALF_WIDTH = 0.13;

export interface SkidMarksHandle {
  /** Lays a segment of rubber from a to b, darker the harder the tyre slid. */
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, strength: number): void;
}

export const SkidMarks = forwardRef<SkidMarksHandle>(function SkidMarks(_, ref) {
  const { geometry, cursor } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SEGMENTS * 4 * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(SEGMENTS * 4 * 3), 3));
    const idx = new Uint32Array(SEGMENTS * 6);
    for (let i = 0; i < SEGMENTS; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    return { geometry: g, cursor: { next: 0, used: 0 } };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      add(ax, ay, az, bx, by, bz, strength) {
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 0.01 || len > 4) return;
        const nx = (-dz / len) * HALF_WIDTH;
        const nz = (dx / len) * HALF_WIDTH;
        const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
        const col = geometry.getAttribute("color") as THREE.BufferAttribute;
        const i = cursor.next * 4;
        // Just above the tarmac, which sits a few centimetres over the road height.
        const lift = 0.04;
        pos.setXYZ(i, ax + nx, ay + lift, az + nz);
        pos.setXYZ(i + 1, ax - nx, ay + lift, az - nz);
        pos.setXYZ(i + 2, bx + nx, by + lift, bz + nz);
        pos.setXYZ(i + 3, bx - nx, by + lift, bz - nz);
        // Blend from asphalt grey to near-black rubber.
        const shade = 0.16 - 0.12 * Math.min(1, strength);
        for (let k = 0; k < 4; k++) col.setXYZ(i + k, shade, shade, shade * 0.95);
        pos.needsUpdate = true;
        col.needsUpdate = true;
        cursor.next = (cursor.next + 1) % SEGMENTS;
        cursor.used = Math.min(SEGMENTS, cursor.used + 1);
        geometry.setDrawRange(0, cursor.used * 6);
        geometry.computeBoundingSphere();
      },
    }),
    [geometry, cursor],
  );

  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={1}>
      <meshBasicMaterial side={THREE.DoubleSide} vertexColors transparent opacity={0.75} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
});
