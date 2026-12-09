/**
 * A Ghostline car: a lofted body with its own silhouette per model, a glass
 * cabin, paint art and lights wrapped onto the curves, turned wheels with
 * brakes behind them, and every kit part from the build. Light enough to draw
 * two at once in a race (a few thousand triangles each, no downloads).
 *
 * Built along +x (heading 0 in the physics), wheels on the ground at y = 0.
 * Given a CarMotion, the front wheels steer, the wheels turn and the body
 * rides on its springs.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import type { Build, Finish, WheelStyle } from "../data/customization";
import { ACCENT } from "../theme";
import { END_H, SIDE_H, endHalf, frontArt, rearArt, sideArt, topArt, type Art } from "./carArt";
import {
  CABIN_GLASS,
  CABIN_PILLAR,
  CABIN_ROOF,
  bodyGeometry,
  cabinGeometry,
  decalGeometry,
  makeBody,
  noseBlade,
  rimGeometry,
  roundedBox,
  softSpotTexture,
  spokeGeometry,
  tyreGeometry,
  wingGeometry,
  type Body,
  type Face,
} from "./carGeometry";
import { shapeFor } from "./carShape";
import type { CarMotion } from "./suspension";

const TRIM = "#151515";
const MISMATCH = ["#C9B18A", "#7FA88B", "#E4682B"];

function finishProps(finish: Finish) {
  switch (finish) {
    case "gloss":
      return { roughness: 0.22, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.04 };
    case "matte":
      return { roughness: 0.85, metalness: 0, clearcoat: 0 };
    case "metallic":
      return { roughness: 0.3, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.06 };
    case "pearl":
      return { roughness: 0.28, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.8, iridescenceIOR: 1.5, sheen: 0.4 };
    case "satin":
      return { roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 };
    case "chrome":
      return { roughness: 0.04, metalness: 1, clearcoat: 1, clearcoatRoughness: 0 };
  }
}

/** Owns GPU resources made in a memo and frees them when they change. */
function useDisposable<T extends { dispose(): void }>(make: () => T, deps: unknown[]): T {
  const value = useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------- Wheels ---------- */

interface WheelLook {
  radius: number;
  rim: number;
  width: number;
  style: WheelStyle;
  color: string;
  caliper: string;
  whiteLetter: boolean;
}

function spokeLayout(style: WheelStyle) {
  switch (style) {
    case "multispoke":
      return { sets: [{ count: 10, twist: 0 }], hubW: 0.045, rimW: 0.03, dish: 0.03, depth: 0.03, disc: false };
    case "fivespoke":
      return { sets: [{ count: 5, twist: 0 }], hubW: 0.1, rimW: 0.075, dish: 0.035, depth: 0.035, disc: false };
    case "deepdish":
      return { sets: [{ count: 6, twist: 0 }], hubW: 0.06, rimW: 0.035, dish: 0.085, depth: 0.03, disc: false };
    case "mesh":
      return { sets: [{ count: 10, twist: 0.32 }, { count: 10, twist: -0.32 }], hubW: 0.022, rimW: 0.02, dish: 0.03, depth: 0.025, disc: false };
    case "turbofan":
      return { sets: [{ count: 16, twist: 0.45 }], hubW: 0.03, rimW: 0.05, dish: 0.012, depth: 0.012, disc: true };
    case "steelie":
      return { sets: [], hubW: 0, rimW: 0, dish: 0.02, depth: 0, disc: true };
  }
}

function Wheel({ look, side, ghost, ghostMat, spinRef }: { look: WheelLook; side: number; ghost: boolean; ghostMat: THREE.Material; spinRef: (g: THREE.Group | null) => void }) {
  const lay = spokeLayout(look.style);
  const face = look.width / 2 - lay.dish;
  const tyre = useDisposable(() => tyreGeometry(look.radius, look.rim, look.width), [look.radius, look.rim, look.width]);
  const rim = useDisposable(() => rimGeometry(look.rim, look.width, lay.dish), [look.rim, look.width, lay.dish]);
  const spokes = useDisposable(() => {
    const geos = lay.sets.flatMap((set) =>
      Array.from({ length: set.count }, (_, i) => {
        const g = spokeGeometry(look.rim * 0.2, look.rim * 0.96, lay.hubW, lay.rimW, lay.depth);
        if (set.twist) {
          // Lean the spoke so sets cross into a lattice or a fan.
          const pos = g.getAttribute("position");
          for (let k = 0; k < pos.count; k++) {
            const r = pos.getX(k);
            const a = (set.twist * (r - look.rim * 0.2)) / (look.rim * 0.76);
            const y = pos.getY(k);
            pos.setXY(k, r * Math.cos(a) - y * Math.sin(a), r * Math.sin(a) + y * Math.cos(a));
          }
          g.computeVertexNormals();
        }
        g.rotateZ((i / set.count) * Math.PI * 2 + Math.PI / 2);
        return g;
      }),
    );
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    return merged;
  }, [look.style, look.rim]);
  const tyreMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#1C1C1C", roughness: 0.88 }), []);
  const rimMat = useDisposable(
    () => new THREE.MeshPhysicalMaterial({ color: look.color, side: THREE.DoubleSide, ...(look.color === "#D9D9D9" ? finishProps("chrome") : { roughness: 0.32, metalness: 0.55, clearcoat: 0.6 }) }),
    [look.color],
  );
  const darkMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#2A2A2A", roughness: 0.6, metalness: 0.4 }), []);
  const discMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#8C8C8C", roughness: 0.38, metalness: 0.9 }), []);
  const caliperMat = useDisposable(() => new THREE.MeshPhysicalMaterial({ color: look.caliper, roughness: 0.35, clearcoat: 1 }), [look.caliper]);
  const caliper = useDisposable(() => roundedBox(0.1, look.rim * 0.5, 0.075, 0.025), [look.rim]);
  const m = (mat: THREE.Material) => (ghost ? ghostMat : mat);

  return (
    <group>
      <group ref={spinRef}>
        <mesh geometry={tyre} material={m(tyreMat)} castShadow />
        <mesh geometry={rim} material={m(rimMat)} />
        {!ghost && (
          <>
            {lay.disc && (
              <mesh position={[0, 0, face]} material={look.style === "steelie" ? rimMat : darkMat}>
                <circleGeometry args={[look.rim * 0.95, 32]} />
              </mesh>
            )}
            {look.style === "steelie" &&
              Array.from({ length: 8 }, (_, i) => (
                <mesh key={i} position={[Math.cos((i / 8) * Math.PI * 2) * look.rim * 0.62, Math.sin((i / 8) * Math.PI * 2) * look.rim * 0.62, face + 0.002]} material={darkMat}>
                  <circleGeometry args={[look.rim * 0.12, 16]} />
                </mesh>
              ))}
            <mesh geometry={spokes} position={[0, 0, face - lay.depth]} material={look.style === "turbofan" ? darkMat : rimMat} />
            <mesh position={[0, 0, face + 0.004]} rotation={[Math.PI / 2, 0, 0]} material={rimMat}>
              <cylinderGeometry args={[look.rim * 0.2, look.rim * 0.22, 0.03, 20]} />
            </mesh>
            <mesh position={[0, 0, face + 0.02]} material={darkMat}>
              <circleGeometry args={[look.rim * 0.08, 16]} />
            </mesh>
            {look.whiteLetter && (
              <mesh position={[0, 0, look.width / 2 + 0.003]}>
                <ringGeometry args={[look.rim + (look.radius - look.rim) * 0.42, look.rim + (look.radius - look.rim) * 0.58, 48]} />
                <meshStandardMaterial color="#F3F1EC" roughness={0.7} />
              </mesh>
            )}
            {/* Brake disc behind the spokes. */}
            <mesh position={[0, 0, face - lay.depth - 0.05]} rotation={[Math.PI / 2, 0, 0]} material={discMat}>
              <cylinderGeometry args={[look.rim * 0.8, look.rim * 0.8, 0.024, 32]} />
            </mesh>
          </>
        )}
      </group>
      {!ghost && (
        <mesh
          geometry={caliper}
          material={caliperMat}
          position={[-side * look.rim * 0.44, look.rim * 0.5, face - lay.depth - 0.035]}
          rotation={[0, 0, side * 0.75]}
        />
      )}
    </group>
  );
}

/** Joins geometries that share attributes into one (positions, normals, uvs). */
function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    if (g !== g0) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

/* ---------- Decals ---------- */

function Decal({ body, base, face, art }: { body: Body; base: THREE.BufferGeometry; face: Face; art: Art }) {
  const L = body.shape.length;
  const half = endHalf(body);
  const geo = useDisposable(
    () =>
      decalGeometry(base, face, (p) => {
        switch (face) {
          case "left":
          case "right":
            return [(p.x + L / 2) / L, p.y / SIDE_H];
          case "front":
            return [(half - p.z) / (2 * half), p.y / END_H];
          case "rear":
            return [(p.z + half) / (2 * half), p.y / END_H];
          case "top":
            return [(p.x + L / 2) / L, 1 - (p.z + half) / (2 * half)];
        }
      }),
    [base, face],
  );
  const mat = useDisposable(() => {
    const map = texture(art.color);
    const emissiveMap = art.glow ? texture(art.glow) : null;
    const m = new THREE.MeshPhysicalMaterial({
      map,
      emissiveMap,
      emissive: art.glow ? "#ffffff" : "#000000",
      emissiveIntensity: 1.6,
      transparent: true,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const dispose = m.dispose.bind(m);
    m.dispose = () => {
      map.dispose();
      emissiveMap?.dispose();
      dispose();
    };
    return m;
  }, [art]);
  return <mesh geometry={geo} material={mat} renderOrder={2} />;
}

/* ---------- The car ---------- */

export function CarModel({
  build: b,
  carId,
  ghost = false,
  ghostColor = ACCENT,
  innerRef,
  motion,
}: {
  build: Build;
  carId: string;
  ghost?: boolean;
  ghostColor?: string;
  innerRef?: Ref<THREE.Group>;
  motion?: CarMotion;
}) {
  const bodyRef = useRef<THREE.Group>(null);
  const steerRefs = useRef<(THREE.Group | null)[]>([]);
  const spinRefs = useRef<(THREE.Group | null)[]>([]);
  const ghostMat = useDisposable(
    () => new THREE.MeshBasicMaterial({ color: ghostColor, transparent: true, opacity: 0.3, depthWrite: false }),
    [ghostColor],
  );

  const shape = shapeFor(carId);
  const tyreSide = b.tyre === "stretch" ? 0.05 : b.tyre === "gravel" ? 0.14 : 0.1;
  const rim = b.wheelSize * 0.0127;
  const radius = rim + tyreSide;
  const tyreW = 0.19 + b.wheelWidth * 0.12 - (b.tyre === "stretch" ? 0.02 : 0);
  const ride = b.rideHeight * (b.rideHeight < 0 ? 0.09 : 0.12) + (radius - 0.33) * 0.6;
  const flare = b.fenders === "widebody" ? 0.1 : b.fenders === "flares" ? 0.06 : 0;
  const ducktail = b.wing === "ducktail";

  const body = useMemo(
    () => makeBody(shape, { ride, wheelRadius: radius, flare, ducktail }),
    [shape, ride, radius, flare, ducktail],
  );

  const panelColor = useMemo(() => {
    const paint = new THREE.Color(b.paint);
    const trim = new THREE.Color(TRIM);
    const parts = MISMATCH.map((c) => new THREE.Color(c));
    const cab = shape.cabin;
    const hoodFrom = body.xAt(cab.front);
    const doorFrom = body.axles[0] - body.archHalf * 1.15;
    const quarterTo = body.axles[1] + body.archHalf * 1.15;
    return (x: number, y: number) => {
      const u = body.uAt(x);
      const lower = y < body.shoulder(u) - 0.09;
      if (b.fenders === "flares" && lower && body.flareBump(x) > 0.55 && y < body.bottom(u) + 0.14) return trim;
      if (b.livery !== "mismatch") return paint;
      if (x > hoodFrom && !lower) return parts[1];
      if (x > doorFrom && lower) return parts[0];
      if (x < quarterTo && lower) return parts[2];
      return paint;
    };
  }, [b.paint, b.fenders, b.livery, body, shape.cabin]);

  const bodyGeo = useDisposable(() => bodyGeometry(body, panelColor), [body, panelColor]);
  const cabinGeo = useDisposable(() => cabinGeometry(body), [body]);

  const paintMat = useDisposable(() => new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, ...finishProps(b.finish) }), [b.finish]);
  const roofMat = useDisposable(
    () => new THREE.MeshPhysicalMaterial({ color: b.livery === "mismatch" ? MISMATCH[1] : b.paint, ...finishProps(b.finish) }),
    [b.paint, b.livery, b.finish],
  );
  const glassMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#0E1518",
        roughness: 0.04,
        metalness: 0.25,
        clearcoat: 1,
        transparent: true,
        opacity: 0.62 + b.windowTint * 0.36,
        envMapIntensity: 1.4,
      }),
    [b.windowTint],
  );
  const trimMat = useDisposable(() => new THREE.MeshPhysicalMaterial({ color: TRIM, roughness: 0.35, clearcoat: 0.6 }), []);
  const accentMat = useDisposable(() => new THREE.MeshPhysicalMaterial({ color: b.accent, roughness: 0.3, clearcoat: 1 }), [b.accent]);
  const chromeMat = useDisposable(() => new THREE.MeshPhysicalMaterial({ color: "#D9D9D9", ...finishProps("chrome") }), []);
  const linerMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#0B0B0B", roughness: 0.95, side: THREE.DoubleSide }), []);
  const spotTex = useDisposable(softSpotTexture, []);
  const cabinMats = useMemo(() => {
    const mats: THREE.Material[] = [];
    mats[CABIN_GLASS] = ghost ? ghostMat : glassMat;
    mats[CABIN_ROOF] = ghost ? ghostMat : roofMat;
    mats[CABIN_PILLAR] = ghost ? ghostMat : trimMat;
    return mats;
  }, [ghost, ghostMat, glassMat, roofMat, trimMat]);

  // Paint art and lights, drawn once per look.
  const art = useMemo(() => {
    if (ghost) return null;
    return {
      right: sideArt(body, b, 1),
      left: sideArt(body, b, -1),
      front: frontArt(body, b),
      rear: rearArt(body, b),
      top: topArt(body, b),
    };
  }, [ghost, body, b]);

  // Wheels: front pair first. Track follows the body width at hub height.
  const track = body.sideAt(body.uAt(body.axles[0]), body.shape.sill + 0.25 + ride) - tyreW / 2 - 0.035 + flare * 0.85 + b.camber * 0.003;
  const wheels = body.axles.flatMap((x) => [-1, 1].map((s) => ({ x, s, front: x > 0 })));
  const camber = (b.camber * Math.PI) / 180;
  const look: WheelLook = {
    radius,
    rim,
    width: tyreW,
    style: b.wheelStyle,
    color: b.wheelColor,
    caliper: b.accent,
    whiteLetter: b.tyre === "whiteletter",
  };

  useFrame(() => {
    if (!motion) return;
    const g = bodyRef.current;
    if (g) {
      g.position.y = motion.heave;
      g.rotation.set(motion.roll, 0, motion.pitch);
    }
    wheels.forEach((w, i) => {
      const steer = steerRefs.current[i];
      if (steer) steer.rotation.y = w.front ? -motion.steer : 0;
      const spin = spinRefs.current[i];
      // The left wheels are mirrored, so their spin runs the other way.
      if (spin) spin.rotation.z = (-w.s * (w.front ? motion.frontTread : motion.rearTread)) / radius;
    });
  });

  const kit = useMemo(() => {
    if (ghost) return null;
    const cab = shape.cabin;
    const L = shape.length;
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material; pos: [number, number, number]; rot?: [number, number, number] }[] = [];
    // Mirrors sit where the A-pillar meets the door.
    const uMirror = cab.front - cab.screen * (cab.front - cab.rear) * 0.55;
    const mirrorY = body.shoulder(uMirror) + 0.08;
    const doorZ = body.halfWidth(uMirror) * (1 - shape.tumble) * cab.width;
    const mirrorZ = doorZ + 0.1;
    for (const s of [-1, 1]) {
      parts.push({ geo: roundedBox(0.15, 0.09, 0.1, 0.035), mat: b.livery === "mismatch" ? accentMat : roofMat, pos: [body.xAt(uMirror), mirrorY, s * mirrorZ] });
      // The arm from the door to the mirror housing.
      parts.push({ geo: roundedBox(0.07, 0.035, 0.12, 0.012), mat: trimMat, pos: [body.xAt(uMirror) + 0.02, mirrorY - 0.04, s * (doorZ + 0.03)] });
    }
    // Twin exhaust tips under the tail.
    for (const z of [-0.42, -0.3]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.18, 20, 1, true), mat: chromeMat, pos: [-L / 2 + 0.02, body.bottom(0.02) + 0.07, z], rot: [0, 0, Math.PI / 2] });
    }
    if (b.frontBumper === "splitter") parts.push({ geo: noseBlade(body, 0.88, 0.1, 0.025), mat: trimMat, pos: [0, body.bottom(0.97) + 0.012, 0] });
    if (b.frontBumper === "lip") parts.push({ geo: noseBlade(body, 0.92, 0.035, 0.02), mat: trimMat, pos: [0, body.bottom(0.97) + 0.01, 0] });
    if (b.frontBumper === "rally") {
      const x = L / 2 + 0.05;
      const y = body.bottom(0.98);
      parts.push({ geo: roundedBox(0.55, 0.025, shape.width * 0.62, 0.01), mat: chromeMat, pos: [L / 2 - 0.18, y - 0.03, 0] });
      parts.push({ geo: roundedBox(0.05, 0.05, shape.width * 0.62, 0.024), mat: trimMat, pos: [x, y + 0.2, 0] });
      for (const z of [-0.32, 0.32]) parts.push({ geo: roundedBox(0.05, 0.26, 0.05, 0.024), mat: trimMat, pos: [x, y + 0.08, z] });
    }
    if (b.canards) {
      for (const s of [-1, 1]) {
        const u = 0.965;
        const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(-0.26, 0), new THREE.Vector2(0, 0.08)]);
        const g = new THREE.ExtrudeGeometry(tri, { depth: 0.012, bevelEnabled: false });
        g.rotateX(Math.PI / 2);
        parts.push({ geo: g, mat: trimMat, pos: [body.xAt(u) + 0.04, body.bottom(u) + 0.17, s * (body.halfWidth(u) - 0.02)], rot: [0, s > 0 ? -0.15 : Math.PI + 0.15, s * 0.2] });
      }
    }
    if (b.skirts) {
      const x0 = body.axles[1] + body.archHalf;
      const x1 = body.axles[0] - body.archHalf;
      const um = body.uAt((x0 + x1) / 2);
      const z = body.sideAt(um, body.bottom(um) + 0.06) + 0.012;
      for (const s of [-1, 1]) parts.push({ geo: roundedBox(x1 - x0, 0.07, 0.05, 0.02), mat: trimMat, pos: [(x0 + x1) / 2, body.bottom(um) + 0.02, s * z] });
    }
    if (b.wing === "gt" || b.wing === "swan") {
      const u = 0.06;
      const deck = body.shoulder(u);
      const swan = b.wing === "swan";
      const lift = swan ? 0.44 : 0.36;
      const span = shape.width + 0.04;
      const wingMat = swan ? accentMat : trimMat;
      parts.push({ geo: wingGeometry(0.44, 0.13, span), mat: wingMat, pos: [body.xAt(u) + 0.05, deck + lift, 0] });
      for (const s of [-1, 1]) {
        parts.push({ geo: roundedBox(0.5, 0.2, 0.018, 0.008), mat: trimMat, pos: [body.xAt(u) + 0.05, deck + lift + 0.02, s * (span / 2 + 0.01)] });
        const up = swan ? lift + 0.12 : lift;
        parts.push({ geo: roundedBox(0.13, up, 0.025, 0.01), mat: trimMat, pos: [body.xAt(u) + 0.12, deck + up / 2 - 0.01, s * 0.5] });
      }
    }
    if (b.hood === "lightpod") {
      const u = 0.9;
      const y = body.shoulder(u) + 0.08;
      parts.push({ geo: roundedBox(0.12, 0.17, shape.width * 0.74, 0.04), mat: trimMat, pos: [body.xAt(u), y, 0] });
    }
    if (b.towHook) {
      parts.push({ geo: roundedBox(0.12, 0.05, 0.035, 0.012), mat: accentMat, pos: [L / 2 + 0.03, body.bottom(0.99) + 0.08, 0.42] });
      parts.push({ geo: roundedBox(0.12, 0.05, 0.035, 0.012), mat: accentMat, pos: [-L / 2 - 0.03, body.bottom(0.01) + 0.08, -0.5] });
    }
    return parts;
  }, [ghost, shape, body, b.frontBumper, b.canards, b.skirts, b.wing, b.hood, b.towHook, b.livery, trimMat, accentMat, roofMat, chromeMat]);
  useEffect(() => () => kit?.forEach((p) => p.geo.dispose()), [kit]);

  const liner = useDisposable(() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true, 0, Math.PI);
    g.rotateX(Math.PI / 2);
    g.rotateZ(Math.PI / 2);
    return g;
  }, []);
  const linerSpan = 2 * (track - tyreW / 2 - 0.01);

  return (
    <group ref={innerRef}>
      {!ghost && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={1}>
          <planeGeometry args={[shape.length + 1, shape.width + 1]} />
          <meshBasicMaterial color="#000000" alphaMap={spotTex} transparent opacity={0.62} depthWrite={false} />
        </mesh>
      )}

      <group ref={bodyRef}>
        <mesh geometry={bodyGeo} material={ghost ? ghostMat : paintMat} castShadow />
        <mesh geometry={cabinGeo} material={cabinMats} castShadow={!ghost} />
        {!ghost &&
          body.axles.map((x) => (
            <mesh key={x} geometry={liner} material={linerMat} position={[x, radius, 0]} scale={[body.archHalf - 0.01, body.archTop - radius - 0.01, linerSpan]} />
          ))}
        {art && (
          <>
            <Decal body={body} base={bodyGeo} face="right" art={art.right} />
            <Decal body={body} base={bodyGeo} face="left" art={art.left} />
            <Decal body={body} base={bodyGeo} face="front" art={art.front} />
            <Decal body={body} base={bodyGeo} face="rear" art={art.rear} />
            {art.top && <Decal body={body} base={bodyGeo} face="top" art={art.top} />}
          </>
        )}
        {kit?.map((p, i) => <mesh key={i} geometry={p.geo} material={p.mat} position={p.pos} rotation={p.rot ?? [0, 0, 0]} castShadow />)}
        {!ghost && b.hood === "lightpod" &&
          [-0.5, -0.17, 0.17, 0.5].map((z) => (
            <mesh key={z} position={[body.xAt(0.9) + 0.065, body.shoulder(0.9) + 0.08, z * shape.width * 0.7]} rotation={[0, Math.PI / 2, 0]}>
              <circleGeometry args={[0.065, 20]} />
              <meshStandardMaterial color="#FFF3C4" emissive="#FFE38A" emissiveIntensity={1.8} />
            </mesh>
          ))}
        {!ghost && b.mudflaps &&
          wheels.map(({ x, s }) => (
            <mesh key={`${x}${s}`} position={[x - radius - 0.1, radius * 0.62, s * track]} material={trimMat}>
              <boxGeometry args={[0.02, radius * 0.95, tyreW + 0.05]} />
            </mesh>
          ))}
      </group>

      {/* Wheels stay on the road: they steer and spin, the body moves over them. */}
      {wheels.map(({ x, s }, i) => (
        <group key={`${x}${s}`} position={[x, radius, s * track]}>
          <group ref={(g) => void (steerRefs.current[i] = g)}>
            <group rotation={[-s * camber, s > 0 ? 0 : Math.PI, 0]}>
              <Wheel look={look} side={s} ghost={ghost} ghostMat={ghostMat} spinRef={(g) => void (spinRefs.current[i] = g)} />
            </group>
          </group>
        </group>
      ))}

      {b.underglow && !ghost && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]} renderOrder={1}>
            <planeGeometry args={[shape.length * 1.15, shape.width * 1.5]} />
            <meshBasicMaterial color={b.underglow} alphaMap={spotTex} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <pointLight position={[0, Math.max(0.12, shape.sill + ride - 0.05), 0]} color={b.underglow} intensity={6} distance={4} />
        </>
      )}
    </group>
  );
}
