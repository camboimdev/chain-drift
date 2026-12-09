/**
 * A car assembled from simple solids, driven entirely by a Build.
 * Built along +x (heading 0 in the physics), wheels on the ground at y = 0.
 * Given a CarMotion, the front wheels steer, the wheels turn and the body
 * rides on its springs.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode, type Ref } from "react";
import * as THREE from "three";
import type { Build, Finish, WheelStyle } from "../data/customization";
import type { CarMotion } from "./suspension";
import { ACCENT, INK } from "../theme";

const LENGTH = 4.3;
const TRIM = "#1A1A1A";
const GLASS = "#1E2A30";

function finishProps(finish: Finish) {
  switch (finish) {
    case "gloss":
      return { roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 };
    case "matte":
      return { roughness: 0.92, metalness: 0, clearcoat: 0 };
    case "metallic":
      return { roughness: 0.32, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.12 };
    case "pearl":
      return { roughness: 0.3, metalness: 0.25, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.6 };
    case "satin":
      return { roughness: 0.55, metalness: 0.2, clearcoat: 0.3 };
    case "chrome":
      return { roughness: 0.06, metalness: 1, clearcoat: 1 };
  }
}

/** Paints a canvas once and hands it over as a texture. */
function useCanvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, deps: unknown[]) {
  const tex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext("2d")!);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

interface Ctx {
  ghost: boolean;
  ghostMat: THREE.Material;
}

function Part({
  ctx,
  color,
  paint,
  emissive,
  map,
  transparentOpacity,
  children,
  ...mesh
}: {
  ctx: Ctx;
  color?: string;
  paint?: Finish;
  emissive?: string;
  map?: THREE.Texture;
  transparentOpacity?: number;
  children: ReactNode;
} & Omit<ComponentProps<"mesh">, "children">) {
  if (ctx.ghost) {
    return (
      <mesh {...mesh} material={ctx.ghostMat}>
        {children}
      </mesh>
    );
  }
  return (
    <mesh castShadow {...mesh}>
      {children}
      {paint ? (
        <meshPhysicalMaterial color={color} {...finishProps(paint)} />
      ) : map ? (
        <meshStandardMaterial map={map} transparent roughness={0.4} />
      ) : (
        <meshStandardMaterial
          color={color}
          roughness={0.6}
          emissive={emissive ?? "#000000"}
          emissiveIntensity={emissive ? 1.6 : 0}
          transparent={transparentOpacity !== undefined}
          opacity={transparentOpacity ?? 1}
        />
      )}
    </mesh>
  );
}

function Wheel({ ctx, b, radius, width }: { ctx: Ctx; b: Build; radius: number; width: number }) {
  const rim = Math.min(radius - 0.05, b.wheelSize * 0.0127);
  const face = width / 2 + 0.005;
  const spokes = spokeLayout(b.wheelStyle);
  return (
    <group>
      <Part ctx={ctx} color={INK} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius, width, 24]} />
      </Part>
      {b.tyre === "whiteletter" && (
        <Part ctx={ctx} color="#F3F1EC" position={[0, 0, face]}>
          <torusGeometry args={[(radius + rim) / 2, 0.018, 6, 32]} />
        </Part>
      )}
      <Part ctx={ctx} color={b.wheelStyle === "deepdish" ? "#E5E5E5" : b.wheelColor} position={[0, 0, face - 0.002]} paint={b.wheelColor === "#D9D9D9" ? "chrome" : undefined}>
        <circleGeometry args={[rim, 28]} />
      </Part>
      {b.wheelStyle === "deepdish" && (
        <Part ctx={ctx} color={b.wheelColor} position={[0, 0, face + 0.003]}>
          <circleGeometry args={[rim * 0.62, 24]} />
        </Part>
      )}
      {spokes.count > 0 &&
        Array.from({ length: spokes.count }, (_, i) => (
          <Part
            key={i}
            ctx={ctx}
            color={TRIM}
            position={[0, 0, face + 0.006]}
            rotation={[0, 0, (i / spokes.count) * Math.PI * 2 + spokes.twist]}
          >
            <planeGeometry args={[rim * spokes.len, rim * spokes.thick]} />
          </Part>
        ))}
      <Part ctx={ctx} color={TRIM} position={[0, 0, face + 0.008]}>
        <circleGeometry args={[rim * 0.2, 12]} />
      </Part>
    </group>
  );
}

/** Spokes are drawn as dark gaps over the rim colour. */
function spokeLayout(style: WheelStyle) {
  switch (style) {
    case "multispoke":
      return { count: 10, len: 1.7, thick: 0.05, twist: 0 };
    case "fivespoke":
      return { count: 5, len: 1.6, thick: 0.2, twist: Math.PI / 10 };
    case "mesh":
      return { count: 16, len: 1.8, thick: 0.03, twist: 0.2 };
    case "deepdish":
      return { count: 6, len: 1.1, thick: 0.08, twist: 0 };
    case "turbofan":
      return { count: 18, len: 1.8, thick: 0.025, twist: 0.35 };
    case "steelie":
      return { count: 0, len: 0, thick: 0, twist: 0 };
  }
}

export function CarModel({
  build: b,
  ghost = false,
  ghostColor = ACCENT,
  innerRef,
  motion,
}: {
  build: Build;
  ghost?: boolean;
  ghostColor?: string;
  innerRef?: Ref<THREE.Group>;
  motion?: CarMotion;
}) {
  const bodyRef = useRef<THREE.Group>(null);
  const steerRefs = useRef<(THREE.Group | null)[]>([]);
  const spinRefs = useRef<(THREE.Group | null)[]>([]);
  const ghostMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: ghostColor, transparent: true, opacity: 0.32, depthWrite: false }),
    [ghostColor],
  );
  useEffect(() => () => ghostMat.dispose(), [ghostMat]);
  const ctx: Ctx = { ghost, ghostMat };

  const tyreSide = b.tyre === "stretch" ? 0.05 : b.tyre === "gravel" ? 0.13 : 0.1;
  const radius = b.wheelSize * 0.0127 + tyreSide;
  const tyreW = 0.2 + b.wheelWidth * 0.14 - (b.tyre === "stretch" ? 0.02 : 0);
  const width = b.fenders === "widebody" ? 2.12 : 1.9;
  const bottom = Math.max(0.1, 0.34 + b.rideHeight * 0.16);
  const bodyH = 0.58;
  const bodyY = bottom + bodyH / 2;
  const top = bottom + bodyH;
  const flare = b.fenders === "flares" ? 0.08 : b.fenders === "widebody" ? 0.12 : 0;
  const track = width / 2 - tyreW / 2 - 0.02 + flare + b.wheelWidth * 0.03 + b.camber * 0.004;
  const axle = 1.36;
  const camber = (b.camber * Math.PI) / 180;
  const tint = 0.35 + b.windowTint * 0.6;

  const lower = b.livery === "twoTone" ? b.accent : b.paint;
  const panelColor = (i: number) => (b.livery === "mismatch" ? [b.accent, "#C9B18A", b.paint, "#7FA88B"][i % 4] : b.paint);
  const archHalf = radius + 0.08;
  const archTop = Math.min(top - 0.04, Math.max(bottom + 0.12, 2 * radius + 0.05 + b.rideHeight * 0.08));
  const wellWidth = Math.max(0.6, width - 2 * (tyreW + 0.1));
  const edges = [LENGTH / 2, axle + archHalf, axle - archHalf, -axle + archHalf, -axle - archHalf, -LENGTH / 2];
  const bodySegments = edges.slice(0, -1).map((a, i) => ({
    x: (a + edges[i + 1]) / 2,
    len: a - edges[i + 1],
    arch: i === 1 || i === 3,
    color: i < 2 ? panelColor(0) : i === 2 ? panelColor(2) : panelColor(1),
  }));

  const sideTex = useCanvasTexture(
    512,
    128,
    (c) => {
      c.clearRect(0, 0, 512, 128);
      if (b.livery === "flames") {
        c.fillStyle = b.accent;
        c.beginPath();
        c.moveTo(512, 20);
        for (let i = 0; i <= 8; i++) {
          const x = 512 - i * 48;
          c.quadraticCurveTo(x - 10, 64 + (i % 2 ? -40 : 40), x - 48, 64 + (i % 2 ? 30 : -30));
        }
        c.lineTo(80, 64);
        for (let i = 8; i >= 0; i--) c.lineTo(512 - i * 48 - 24, 64 + (i % 2 ? 50 : 34));
        c.closePath();
        c.fill();
      }
      if (b.number && (b.livery === "retro" || b.livery === "stripes" || b.livery === "side" || b.livery === "mismatch")) {
        c.fillStyle = "#F3F1EC";
        c.beginPath();
        c.arc(230, 64, 54, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = INK;
        c.font = "600 64px 'JetBrains Mono', monospace";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(b.number.slice(0, 3), 230, 68);
      }
    },
    [b.livery, b.accent, b.number],
  );
  const plateTex = useCanvasTexture(
    256,
    64,
    (c) => {
      c.fillStyle = "#F3F1EC";
      c.fillRect(0, 0, 256, 64);
      c.strokeStyle = INK;
      c.lineWidth = 4;
      c.strokeRect(2, 2, 252, 60);
      c.fillStyle = INK;
      c.font = "600 40px 'JetBrains Mono', monospace";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(b.plate.slice(0, 8).toUpperCase(), 128, 34);
    },
    [b.plate],
  );

  // Wheels: front pair first. Each has a side (s) for which way its spin turns.
  const wheels = [axle, -axle].flatMap((x) => [-1, 1].map((s) => ({ x, s, front: x > 0 })));

  useFrame(() => {
    if (!motion) return;
    const body = bodyRef.current;
    if (body) {
      body.position.y = motion.heave;
      body.rotation.set(motion.roll, 0, motion.pitch);
    }
    wheels.forEach((w, i) => {
      const steer = steerRefs.current[i];
      if (steer) steer.rotation.y = w.front ? -motion.steer : 0;
      const spin = spinRefs.current[i];
      // The left wheels are mirrored, so their spin runs the other way.
      if (spin) spin.rotation.z = (-w.s * (w.front ? motion.frontTread : motion.rearTread)) / radius;
    });
  });

  const headColor = b.headlights === "yellow" ? "#FFD34D" : b.headlights === "smoked" ? "#6B6B6B" : "#FFFFFF";
  const hasSideArt = b.livery === "flames" || (!!b.number && ["retro", "stripes", "side", "mismatch"].includes(b.livery));

  return (
    <group ref={innerRef}>
      <group ref={bodyRef}>
      {/* Lower body cut into overhangs, wheel arches and doors, so the wheels sit in wells. */}
      {bodySegments.map((seg, i) => (
        <group key={i}>
          <Part ctx={ctx} color={seg.color} paint={b.finish} position={[seg.x, bodyY, 0]}>
            <boxGeometry args={[seg.len, bodyH, seg.arch ? wellWidth : width]} />
          </Part>
          {seg.arch && archTop < top - 0.01 && (
            <Part ctx={ctx} color={seg.color} paint={b.finish} position={[seg.x, (archTop + top) / 2, 0]}>
              <boxGeometry args={[seg.len, top - archTop, width]} />
            </Part>
          )}
        </group>
      ))}
      <Part ctx={ctx} color={TRIM} position={[LENGTH / 2 + 0.004, bottom + 0.22, 0]}>
        <boxGeometry args={[0.01, 0.16, width * 0.5]} />
      </Part>
      {b.livery === "twoTone" && (
        <Part ctx={ctx} color={lower} paint={b.finish} position={[0, bottom + 0.13, 0]}>
          <boxGeometry args={[LENGTH + 0.01, 0.26, width + 0.01]} />
        </Part>
      )}

      {/* Cabin: tinted glass with a painted roof. */}
      <Part ctx={ctx} color={GLASS} transparentOpacity={tint} position={[-0.3, top + 0.24, 0]}>
        <boxGeometry args={[2.0, 0.48, width * 0.8]} />
      </Part>
      <Part ctx={ctx} color={panelColor(3)} paint={b.finish} position={[-0.35, top + 0.5, 0]}>
        <boxGeometry args={[1.7, 0.06, width * 0.8]} />
      </Part>

      {b.livery === "stripes" &&
        [-0.22, 0.22].map((z) => (
          <Part key={z} ctx={ctx} color={b.accent} position={[0, top + 0.004, z]}>
            <boxGeometry args={[LENGTH - 0.02, 0.01, 0.22]} />
          </Part>
        ))}
      {b.livery === "retro" && (
        <Part ctx={ctx} color={b.accent} position={[0, top + 0.004, 0]}>
          <boxGeometry args={[LENGTH - 0.02, 0.01, 0.6]} />
        </Part>
      )}
      {(b.livery === "side" || b.livery === "retro") &&
        [-1, 1].map((s) => (
          <Part key={s} ctx={ctx} color={b.accent} position={[0, bottom + 0.36, s * (width / 2 + 0.004)]}>
            <boxGeometry args={[LENGTH - 0.1, 0.09, 0.01]} />
          </Part>
        ))}
      {hasSideArt &&
        !ghost &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[0, bodyY, s * (width / 2 + 0.008)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[LENGTH - 0.2, bodyH * 0.9]} />
            <meshStandardMaterial map={sideTex} transparent roughness={0.5} />
          </mesh>
        ))}

      {/* Front end. */}
      {b.frontBumper === "lip" && (
        <Part ctx={ctx} color={TRIM} position={[LENGTH / 2 - 0.1, bottom - 0.03, 0]}>
          <boxGeometry args={[0.3, 0.05, width]} />
        </Part>
      )}
      {b.frontBumper === "splitter" && (
        <Part ctx={ctx} color={TRIM} position={[LENGTH / 2 + 0.08, bottom - 0.04, 0]}>
          <boxGeometry args={[0.55, 0.04, width + 0.14]} />
        </Part>
      )}
      {b.frontBumper === "rally" && (
        <>
          <Part ctx={ctx} color={TRIM} position={[LENGTH / 2 + 0.06, bottom + 0.12, 0]}>
            <boxGeometry args={[0.16, 0.3, width - 0.1]} />
          </Part>
          <Part ctx={ctx} color="#B9B2A3" position={[LENGTH / 2 - 0.1, bottom - 0.04, 0]}>
            <boxGeometry args={[0.6, 0.04, width * 0.7]} />
          </Part>
        </>
      )}
      {b.canards &&
        [-1, 1].map((s) => (
          <Part key={s} ctx={ctx} color={TRIM} position={[LENGTH / 2 - 0.05, bottom + 0.18, s * (width / 2 + 0.06)]} rotation={[0, 0, -0.25]}>
            <boxGeometry args={[0.3, 0.02, 0.12]} />
          </Part>
        ))}
      {[-1, 1].map((s) => (
        <Part key={s} ctx={ctx} color={headColor} emissive={headColor} position={[LENGTH / 2 + 0.005, top - 0.15, s * (width / 2 - 0.3)]}>
          <boxGeometry args={[0.02, 0.12, 0.42]} />
        </Part>
      ))}
      {[-1, 1].map((s) => (
        <Part key={s} ctx={ctx} color="#C42A20" emissive="#8A0F0A" position={[-LENGTH / 2 - 0.005, top - 0.14, s * (width / 2 - 0.28)]}>
          <boxGeometry args={[0.02, 0.1, 0.4]} />
        </Part>
      ))}
      {!ghost && (
        <mesh position={[-LENGTH / 2 - 0.012, bottom + 0.22, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.52, 0.13]} />
          <meshStandardMaterial map={plateTex} />
        </mesh>
      )}

      {/* Hood. */}
      {b.hood === "vented" &&
        [-0.3, 0.3].map((z) => (
          <Part key={z} ctx={ctx} color={TRIM} position={[1.35, top + 0.006, z]}>
            <boxGeometry args={[0.5, 0.012, 0.28]} />
          </Part>
        ))}
      {b.hood === "lightpod" && (
        <group position={[1.95, top + 0.12, 0]}>
          <Part ctx={ctx} color={TRIM}>
            <boxGeometry args={[0.12, 0.2, width * 0.78]} />
          </Part>
          {[-0.54, -0.18, 0.18, 0.54].map((z) => (
            <Part key={z} ctx={ctx} color="#FFF3C4" emissive="#FFE38A" position={[0.07, 0, z]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.09, 0.09, 0.03, 16]} />
            </Part>
          ))}
        </group>
      )}

      {/* Rear. */}
      {b.wing === "ducktail" && (
        <Part ctx={ctx} color={b.paint} paint={b.finish} position={[-LENGTH / 2 + 0.15, top + 0.05, 0]} rotation={[0, 0, -0.45]}>
          <boxGeometry args={[0.32, 0.04, width - 0.04]} />
        </Part>
      )}
      {(b.wing === "gt" || b.wing === "swan") && (
        <group position={[-LENGTH / 2 + 0.25, top, 0]}>
          {[-0.5, 0.5].map((z) => (
            <Part key={z} ctx={ctx} color={TRIM} position={[0, b.wing === "gt" ? 0.22 : 0.3, z]}>
              <boxGeometry args={[0.1, b.wing === "gt" ? 0.44 : 0.6, 0.04]} />
            </Part>
          ))}
          <Part ctx={ctx} color={b.wing === "gt" ? TRIM : b.accent} position={[0, b.wing === "gt" ? 0.46 : 0.62, 0]} rotation={[0, 0, 0.12]}>
            <boxGeometry args={[0.45, 0.04, width + 0.1]} />
          </Part>
          {[-1, 1].map((s) => (
            <Part key={s} ctx={ctx} color={TRIM} position={[0, b.wing === "gt" ? 0.46 : 0.62, s * (width / 2 + 0.06)]}>
              <boxGeometry args={[0.5, 0.22, 0.02]} />
            </Part>
          ))}
        </group>
      )}
      {b.towHook &&
        [LENGTH / 2 + 0.05, -LENGTH / 2 - 0.05].map((x) => (
          <Part key={x} ctx={ctx} color={b.accent} position={[x, bottom + 0.1, width / 2 - 0.4]}>
            <boxGeometry args={[0.1, 0.06, 0.04]} />
          </Part>
        ))}

      {b.skirts &&
        [-1, 1].map((s) => (
          <Part key={s} ctx={ctx} color={TRIM} position={[0, bottom - 0.02, s * (width / 2 + 0.01)]}>
            <boxGeometry args={[1.9, 0.08, 0.04]} />
          </Part>
        ))}

      {/* Arches and flares ride with the body. */}
      {wheels.map(({ x, s }) => (
        <group key={`${x}${s}`}>
          {flare > 0 && (
            <Part ctx={ctx} color={b.fenders === "widebody" ? b.paint : TRIM} paint={b.fenders === "widebody" ? b.finish : undefined} position={[x, Math.max(bottom + 0.05, radius + 0.05), s * (width / 2 + flare / 2)]}>
              <boxGeometry args={[radius * 2 + 0.2, 0.1, flare + 0.02]} />
            </Part>
          )}
          {b.mudflaps && (
            <Part ctx={ctx} color={TRIM} position={[x - radius - 0.12, radius * 0.55, s * track]}>
              <boxGeometry args={[0.02, radius * 1.1, tyreW + 0.04]} />
            </Part>
          )}
        </group>
      ))}
      </group>

      {/* Wheels stay on the road: they steer and spin, the body moves over them. */}
      {wheels.map(({ x, s }, i) => (
        <group key={`${x}${s}`} position={[x, radius, s * track]}>
          <group ref={(g) => void (steerRefs.current[i] = g)}>
            <group rotation={[-s * camber, s > 0 ? 0 : Math.PI, 0]}>
              <group ref={(g) => void (spinRefs.current[i] = g)}>
                <Wheel ctx={ctx} b={b} radius={radius} width={tyreW} />
              </group>
            </group>
          </group>
        </group>
      ))}

      {b.underglow && !ghost && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
            <planeGeometry args={[LENGTH * 0.95, width * 1.1]} />
            <meshBasicMaterial color={b.underglow} transparent opacity={0.45} />
          </mesh>
          <pointLight position={[0, Math.max(0.12, bottom - 0.05), 0]} color={b.underglow} intensity={6} distance={4} />
        </>
      )}
    </group>
  );
}
