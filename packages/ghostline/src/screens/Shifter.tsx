import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import type { Gear } from "../game/car";
import { onLeverShortcut, setLever } from "../game/input";
import { StudioEnvironment } from "../game/World";
import { roundedBox } from "../game/carGeometry";
import { COLUMNS, GATE_LABELS, NEUTRAL_LEVER, gearAt, gearName, leverFor, moveHand, releaseLever, type Knob, type Lever } from "../game/shifter";
import { ACCENT, INK } from "../theme";

/** Mouse pixels for one column across and one half-travel along a gate. */
const COL_PX = 52;
const HALF_PX = 78;
/** How far the knob gets into a gate the box refuses: the synchro stops it. */
const BLOCKED = 0.5;

/** Plate layout, metres in the little scene: columns across x, gate travel along z. */
const COL_M = 0.46;
const HALF_M = 0.48;
const PLATE_W = 2.0;
const PLATE_D = 1.5;
const PIVOT_DEPTH = 1.1;
const ROD = 2.35;
const BOOT_H = 0.42;

/** Knob coordinates to the point where the rod passes through the plate. */
const plateAt = (k: Knob) => new THREE.Vector2((k.x - (COLUMNS - 1) / 2) * COL_M, k.y * HALF_M);
/** The pivot sits under the neutral rest, so the lever stands upright when let go. */
const REST_X = plateAt(NEUTRAL_LEVER.knob).x;

/** Spring that carries the lever to where the gate puts it: lively, a little underdamped. */
const OMEGA = 26;
const ZETA = 0.32;
/** How much a quick flick of the mouse throws the lever (overshoot). */
const FLICK = 0.012;

interface Feel {
  lever: Lever;
  /** Mouse velocity to fling the lever with, in plate metres per second. */
  fling: THREE.Vector2;
  /** A gear going in gives a short knock. */
  knock: number;
  grinding: boolean;
  rpm: number;
}

function plateTexture(engaged: Gear): THREE.CanvasTexture {
  const W = 512;
  const H = 384;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  // Brushed dark metal.
  g.fillStyle = "#26272A";
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    g.fillStyle = `rgba(255,255,255,${0.012 + ((y * 7919) % 13) / 900})`;
    g.fillRect(0, y, W, 1);
  }
  const sx = W / PLATE_W;
  const sz = H / PLATE_D;
  const at = (k: Knob) => {
    const p = plateAt(k);
    return [W / 2 + p.x * sx, H / 2 + p.y * sz];
  };
  // The H, engraved.
  g.strokeStyle = "#0E0E10";
  g.lineCap = "round";
  g.lineWidth = 16;
  const [l] = at({ x: 0, y: 0 });
  const [r] = at({ x: COLUMNS - 1, y: 0 });
  g.beginPath();
  g.moveTo(l, H / 2);
  g.lineTo(r, H / 2);
  for (const lab of GATE_LABELS) {
    const [x, y] = at(lab);
    g.moveTo(x, H / 2);
    g.lineTo(x, y);
  }
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 2;
  g.stroke();
  // Gear numbers.
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 34px 'JetBrains Mono', monospace";
  for (const lab of GATE_LABELS) {
    const [x, y] = at(lab);
    g.fillStyle = lab.gear === engaged ? ACCENT : "#E9E6DE";
    g.fillText(gearName(lab.gear), x, y + (lab.y < 0 ? -30 : 32));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The shift pattern printed on top of the knob. */
function knobTopTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = INK;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = "#E9E6DE";
  g.lineWidth = 5;
  g.lineCap = "round";
  const x0 = 34;
  const dx = 20;
  g.beginPath();
  g.moveTo(x0, 64);
  g.lineTo(x0 + dx * 3, 64);
  for (let i = 0; i < 4; i++) {
    g.moveTo(x0 + dx * i, 64);
    g.lineTo(x0 + dx * i, i === 3 ? 64 : 36);
    g.moveTo(x0 + dx * i, 64);
    g.lineTo(x0 + dx * i, 92);
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A leather boot: a cone of soft folds. */
function bootGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const r = 0.36 - 0.27 * f + 0.022 * Math.sin(f * Math.PI * 9) * (1 - f * 0.6);
    pts.push(new THREE.Vector2(r, f * BOOT_H));
  }
  return new THREE.LatheGeometry(pts, 28);
}

function LeverModel({ feel, engaged }: { feel: MutableRefObject<Feel>; engaged: Gear }) {
  const rod = useRef<THREE.Group>(null);
  const boot = useRef<THREE.Mesh>(null);
  const motion = useRef({ pos: plateAt(NEUTRAL_LEVER.knob), vel: new THREE.Vector2(), t: 0 });
  const plate = useMemo(() => roundedBox(PLATE_W + 0.1, 0.12, PLATE_D + 0.1, 0.08), []);
  const plateMap = useMemo(() => plateTexture(engaged), [engaged]);
  useEffect(() => () => plateMap.dispose(), [plateMap]);
  const top = useMemo(knobTopTexture, []);
  const bootGeo = useMemo(bootGeometry, []);
  const bootBase = useMemo(() => Float32Array.from(bootGeo.getAttribute("position").array), [bootGeo]);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const dir = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30);
    const f = feel.current;
    const m = motion.current;
    m.t += dt;
    const refused = f.grinding && gearAt(f.lever.knob) !== 0;
    const goal = plateAt(refused ? { ...f.lever.knob, y: Math.sign(f.lever.knob.y) * BLOCKED } : f.lever.knob);
    // Fling: the hand's speed throws the lever past its mark.
    m.vel.addScaledVector(f.fling, 1);
    f.fling.set(0, 0);
    if (f.knock) {
      m.vel.y += f.knock;
      f.knock = 0;
    }
    // Spring and damper, a few small steps per frame.
    const sub = 4;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) {
      const ax = OMEGA * OMEGA * (goal.x - m.pos.x) - 2 * ZETA * OMEGA * m.vel.x;
      const ay = OMEGA * OMEGA * (goal.y - m.pos.y) - 2 * ZETA * OMEGA * m.vel.y;
      m.vel.x += ax * h;
      m.vel.y += ay * h;
      m.pos.x += m.vel.x * h;
      m.pos.y += m.vel.y * h;
    }
    // The engine shakes the lever a little; a grinding box shakes it hard.
    const buzz = refused ? 0.02 : 0.0012 + (f.rpm / 8000) * 0.0025;
    const jx = Math.sin(m.t * 91) * buzz;
    const jz = Math.cos(m.t * 113) * buzz;

    dir.set(m.pos.x - REST_X + jx, PIVOT_DEPTH, m.pos.y + jz).normalize();
    rod.current?.quaternion.setFromUnitVectors(up, dir);

    // The boot bends with the rod: its top follows, its base stays on the plate.
    if (boot.current) {
      const pos = boot.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const shiftX = (dir.x / dir.y) * (PIVOT_DEPTH + BOOT_H);
      const shiftZ = (dir.z / dir.y) * (PIVOT_DEPTH + BOOT_H);
      for (let i = 0; i < pos.count; i++) {
        const y = bootBase[i * 3 + 1];
        const k = (y / BOOT_H) ** 1.4;
        pos.setXYZ(i, bootBase[i * 3] + shiftX * k, y, bootBase[i * 3 + 2] + shiftZ * k);
      }
      pos.needsUpdate = true;
      boot.current.geometry.computeVertexNormals();
    }
  });

  return (
    <group>
      <mesh geometry={plate} position={[0, -0.06, 0]}>
        <meshStandardMaterial color="#2A2B2E" metalness={0.6} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[PLATE_W, PLATE_D]} />
        <meshStandardMaterial map={plateMap} metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh ref={boot} geometry={bootGeo} position={[REST_X, 0, 0]}>
        <meshStandardMaterial color="#1A1A1B" roughness={0.75} side={THREE.DoubleSide} />
      </mesh>
      <group position={[REST_X, -PIVOT_DEPTH, 0]}>
        <group ref={rod}>
          {/* Only the part above the plate is drawn; the boot hides where it goes through. */}
          <mesh position={[0, (ROD + PIVOT_DEPTH) / 2, 0]}>
            <cylinderGeometry args={[0.035, 0.045, ROD - PIVOT_DEPTH, 14]} />
            <meshStandardMaterial color="#D9DCDE" metalness={1} roughness={0.18} />
          </mesh>
          <group position={[0, ROD + 0.18, 0]}>
            <mesh scale={[1, 0.88, 1]}>
              <sphereGeometry args={[0.24, 32, 20]} />
              <meshPhysicalMaterial color={INK} roughness={0.32} clearcoat={1} clearcoatRoughness={0.15} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
              <torusGeometry args={[0.236, 0.016, 10, 40]} />
              <meshStandardMaterial color={ACCENT} roughness={0.35} emissive={ACCENT} emissiveIntensity={0.25} />
            </mesh>
            <mesh position={[0, 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.12, 28]} />
              <meshStandardMaterial map={top} roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.22, 0]}>
              <cylinderGeometry args={[0.06, 0.05, 0.12, 14]} />
              <meshStandardMaterial color="#B9BDC0" metalness={1} roughness={0.22} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * The gear lever, on the right of the race screen: a 3D lever that stands up
 * out of the race screen. Grab it anywhere around it and drag through the H.
 * The hand does not need to follow the slot (see `moveHand`); the lever sways
 * on a spring, overshoots a quick flick and knocks as a gear goes in. It stays
 * in gear when let go and springs back to the middle in neutral. Pushed into
 * a gear without the clutch, it grinds and stops short.
 */
export function Shifter({ engaged, grinding, rpm }: { engaged: Gear; grinding: boolean; rpm: number }) {
  const [lever, setLeverState] = useState<Lever>(NEUTRAL_LEVER);
  const feel = useRef<Feel>({ lever: NEUTRAL_LEVER, fling: new THREE.Vector2(), knock: 0, grinding, rpm });
  const dragging = useRef(false);
  feel.current.grinding = grinding;
  feel.current.rpm = rpm;

  useEffect(() => setLever(0), []);
  // Keyboard shortcuts move the lever too, so it always shows the gear.
  useEffect(
    () =>
      onLeverShortcut((gear) => {
        const l = leverFor(gear);
        feel.current.lever = l;
        feel.current.knock = gear === 0 ? 0 : 0.6 * Math.sign(l.knob.y);
        setLeverState(l);
      }),
    [],
  );

  const update = (l: Lever) => {
    const before = gearAt(feel.current.lever.knob);
    const after = gearAt(l.knob);
    if (after !== 0 && after !== before) feel.current.knock = 0.9 * Math.sign(l.knob.y);
    feel.current.lever = l;
    setLeverState(l);
    setLever(after);
  };

  const onDown = (e: React.PointerEvent) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    feel.current.fling.x += e.movementX * FLICK;
    feel.current.fling.y += e.movementY * FLICK;
    update(moveHand(feel.current.lever, e.movementX / COL_PX, e.movementY / HALF_PX));
  };
  const onUp = (e: React.PointerEvent) => {
    dragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    update(releaseLever(feel.current.lever));
  };

  const refused = grinding && gearAt(lever.knob) !== 0;

  return (
    <div
      className={`shifter ${refused ? "grinding" : ""}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="slider"
      aria-label="Câmbio"
      aria-valuetext={gearName(engaged)}
    >
      <Canvas className="shifter-3d" camera={{ position: [0, 3.7, 4.3], fov: 30 }} dpr={[1, 2]} gl={{ alpha: true }} onCreated={({ camera }) => camera.lookAt(0, 0.45, 0)}>
        <hemisphereLight args={["#F4F1EA", "#3A342A", 0.9]} />
        <directionalLight position={[3, 6, 4]} intensity={1.6} />
        <StudioEnvironment />
        <LeverModel feel={feel} engaged={engaged} />
      </Canvas>
      <div className="hud-label shifter-hint">{refused ? "ARRANHANDO · SHIFT = EMBREAGEM" : "ARRASTE OU SHIFT + 1-6, R, 0"}</div>
    </div>
  );
}
