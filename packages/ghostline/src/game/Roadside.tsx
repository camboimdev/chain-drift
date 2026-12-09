/**
 * What a driver reads beside a country highway: warning signs before the
 * bends, speed limits, kilometre posts, chevron boards round the tightest
 * corners, and a line of wooden utility poles carrying wires.
 */

import { useMemo } from "react";
import * as THREE from "three";
import type { Track } from "./track";
import { nearestSample, RIVER_HALF, riverOf, terrainHeight } from "./terrain";
import { bendRadii, canvas, canvasTexture, facing, runsOf, samplesIn } from "./roadGeometry";
import { Instanced } from "./World";

const SIGN_YELLOW = "#F2C230";
const SIGN_RED = "#C8281E";
const SIGN_WHITE = "#F4F2EC";
const SIGN_BLACK = "#141414";

/** Yellow warning diamond with a bend arrow. */
function curveSign(right: boolean, sharp: boolean): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4);
  g.fillStyle = SIGN_BLACK;
  g.fillRect(-88, -88, 176, 176);
  g.fillStyle = SIGN_YELLOW;
  g.fillRect(-80, -80, 160, 160);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.translate(S / 2, S / 2);
  if (!right) g.scale(-1, 1);
  g.strokeStyle = SIGN_BLACK;
  g.fillStyle = SIGN_BLACK;
  g.lineWidth = 16;
  g.lineCap = "butt";
  g.beginPath();
  g.moveTo(-14, 70);
  if (sharp) {
    g.lineTo(-14, -6);
    g.arc(14, -6, 28, Math.PI, Math.PI * 1.5);
    g.lineTo(26, -34);
  } else {
    g.bezierCurveTo(-14, 10, -14, -20, 22, -40);
  }
  g.stroke();
  g.beginPath();
  if (sharp) {
    g.moveTo(54, -34);
    g.lineTo(22, -60);
    g.lineTo(22, -8);
  } else {
    g.moveTo(46, -56);
    g.lineTo(6, -60);
    g.lineTo(30, -20);
  }
  g.closePath();
  g.fill();
  return canvasTexture(c);
}

/** White disc, red ring, the limit in black. */
function limitSign(kmh: number): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = SIGN_RED;
  g.beginPath();
  g.arc(S / 2, S / 2, 120, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = SIGN_WHITE;
  g.beginPath();
  g.arc(S / 2, S / 2, 92, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = SIGN_BLACK;
  g.font = "700 96px 'JetBrains Mono', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(kmh), S / 2, S / 2 + 6);
  return canvasTexture(c);
}

function kmSign(km: number): THREE.CanvasTexture {
  const [c, g] = canvas(128, 192);
  g.fillStyle = SIGN_WHITE;
  g.fillRect(0, 0, 128, 192);
  g.strokeStyle = SIGN_BLACK;
  g.lineWidth = 6;
  g.strokeRect(6, 6, 116, 180);
  g.fillStyle = SIGN_BLACK;
  g.textAlign = "center";
  g.font = "700 40px 'JetBrains Mono', monospace";
  g.fillText("KM", 64, 70);
  g.font = "700 64px 'JetBrains Mono', monospace";
  g.fillText(String(km), 64, 148);
  return canvasTexture(c);
}

/** Yellow board, black chevrons pointing into the bend. */
function chevronBoard(right: boolean): THREE.CanvasTexture {
  const W = 160;
  const H = 200;
  const [c, g] = canvas(W, H);
  g.fillStyle = SIGN_YELLOW;
  g.fillRect(0, 0, W, H);
  g.fillStyle = SIGN_BLACK;
  g.translate(W / 2, H / 2);
  if (!right) g.scale(-1, 1);
  g.beginPath();
  g.moveTo(-40, -70);
  g.lineTo(10, -70);
  g.lineTo(52, 0);
  g.lineTo(10, 70);
  g.lineTo(-40, 70);
  g.lineTo(2, 0);
  g.closePath();
  g.fill();
  return canvasTexture(c);
}

type Kind = "curveRight" | "curveLeft" | "sharpRight" | "sharpLeft" | "limit40" | "limit60" | "limit80" | "chevronRight" | "chevronLeft" | `km${number}`;

interface Sign {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const SIZE: Record<string, [number, number, number]> = {
  curve: [1.15, 1.15, 2.4],
  sharp: [1.15, 1.15, 2.4],
  limit: [0.9, 0.9, 2.3],
  chevron: [0.8, 1.0, 1.3],
  km: [0.45, 0.68, 0.9],
};
const sizeOf = (k: Kind) => SIZE[k.replace(/Right|Left|\d+/g, "")];

function placeSigns(track: Track): Sign[] {
  const { samples, tangents } = track;
  const n = samples.length;
  const hw = track.halfWidth;
  const radii = bendRadii(track, 8);
  const out: Sign[] = [];
  const put = (i: number, kind: Kind, off: number, turn = 0) => {
    const j = ((i % n) + n) % n;
    const t = tangents[j];
    const x = samples[j].x - t.z * off;
    const z = samples[j].z + t.x * off;
    out.push({ kind, x, z, y: terrainHeight(track, x, z, { index: j, d: Math.abs(off) }), yaw: facing(t) + turn });
  };
  for (const [a, b] of runsOf(radii.map((r) => Math.abs(r) < 60))) {
    let tightest = Infinity;
    let dir = 1;
    for (let i = a; i <= b; i++) {
      const r = radii[i % n];
      if (Math.abs(r) < tightest) {
        tightest = Math.abs(r);
        dir = Math.sign(r);
      }
    }
    const right = dir > 0;
    const sharp = tightest < 30;
    put(a - samplesIn(track, 70), `${sharp ? "sharp" : "curve"}${right ? "Right" : "Left"}` as Kind, hw + 2.2);
    if (sharp) put(a - samplesIn(track, 130), "limit40", hw + 2.2);
    // Chevrons on the outside, angled a little towards the driver.
    const step = samplesIn(track, 11);
    for (let i = a; i <= b; i += step) {
      if (Math.abs(radii[i % n]) > 40) continue;
      put(i, right ? "chevronRight" : "chevronLeft", (hw + 3) * (right ? -1 : 1), right ? -0.35 : 0.35);
    }
  }
  put(samplesIn(track, 90), "limit80", hw + 2.2);
  for (let km = 1; km * 1000 < track.length; km++) put(samplesIn(track, km * 1000), `km${km}`, hw + 1.8);
  return out;
}

function Signs({ track }: { track: Track }) {
  const { signs, textures } = useMemo(() => {
    const list = placeSigns(track);
    const tex = new Map<Kind, THREE.Texture>();
    for (const s of list) {
      if (tex.has(s.kind)) continue;
      const k = s.kind;
      if (k.startsWith("curve") || k.startsWith("sharp")) tex.set(k, curveSign(k.endsWith("Right"), k.startsWith("sharp")));
      else if (k.startsWith("limit")) tex.set(k, limitSign(Number(k.slice(5))));
      else if (k.startsWith("chevron")) tex.set(k, chevronBoard(k.endsWith("Right")));
      else tex.set(k, kmSign(Number(k.slice(2))));
    }
    return { signs: list, textures: tex };
  }, [track]);
  return (
    <group>
      {signs.map((s, i) => {
        const [w, h, top] = sizeOf(s.kind);
        return (
          <group key={i} position={[s.x, s.y, s.z]} rotation={[0, s.yaw, 0]}>
            <mesh position={[0, top, 0]}>
              <planeGeometry args={[w, h]} />
              <meshStandardMaterial map={textures.get(s.kind)} alphaTest={0.5} transparent side={THREE.DoubleSide} roughness={0.55} envMapIntensity={0.4} />
            </mesh>
            <mesh position={[0, (top - h / 2) / 2, -0.04]}>
              <cylinderGeometry args={[0.035, 0.035, top - h / 2 + 0.2, 6]} />
              <meshStandardMaterial color="#8E9396" metalness={0.6} roughness={0.4} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

const POLE_EVERY = 45;
const POLE_OFFSET = 12;
const POLE_HEIGHT = 8;
const ARM = 1.0;
const SAG = 0.7;

/** Wooden poles down one side of the road, with three sagging wires between them. */
function Poles({ track }: { track: Track }) {
  const { poles, arms, wires } = useMemo(() => {
    const { samples, tangents } = track;
    const hw = track.halfWidth;
    const river = riverOf(track);
    const clearOfRiver = (x: number, z: number) =>
      !river || river.points.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > (RIVER_HALF + 6) ** 2);
    const poleAt: THREE.Matrix4[] = [];
    const armAt: THREE.Matrix4[] = [];
    const wirePts: number[] = [];
    const step = samplesIn(track, POLE_EVERY);
    let last: { tops: THREE.Vector3[] } | null = null;
    const q = new THREE.Quaternion();
    for (let i = 0; i < samples.length; i += step) {
      const t = tangents[i];
      const off = -(hw + POLE_OFFSET);
      const x = samples[i].x - t.z * off;
      const z = samples[i].z + t.x * off;
      const near = nearestSample(track, x, z);
      if (near.d < hw + 7 || !clearOfRiver(x, z)) {
        last = null;
        continue;
      }
      const y = terrainHeight(track, x, z, near);
      poleAt.push(new THREE.Matrix4().makeTranslation(x, y + POLE_HEIGHT / 2, z));
      // The crossarm runs across the road.
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-t.z, t.x));
      armAt.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + POLE_HEIGHT - 0.4, z), q, new THREE.Vector3(1, 1, 1)));
      const lat = new THREE.Vector3(-t.z, 0, t.x);
      const tops = [-ARM * 0.9, 0, ARM * 0.9].map((k) => new THREE.Vector3(x, y + POLE_HEIGHT - 0.3, z).addScaledVector(lat, k));
      if (last && last.tops[0].distanceTo(tops[0]) < POLE_EVERY * 1.6) {
        for (let w = 0; w < 3; w++) {
          const a = last.tops[w];
          const b = tops[w];
          const segs = 10;
          for (let s = 0; s < segs; s++) {
            for (const k of [s / segs, (s + 1) / segs]) {
              const p = a.clone().lerp(b, k);
              p.y -= SAG * 4 * k * (1 - k);
              wirePts.push(p.x, p.y, p.z);
            }
          }
        }
      }
      last = { tops };
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
    return { poles: poleAt, arms: armAt, wires: g };
  }, [track]);
  return (
    <group>
      <Instanced matrices={poles} color="#6B5644">
        <cylinderGeometry args={[0.12, 0.16, POLE_HEIGHT, 7]} />
      </Instanced>
      <Instanced matrices={arms} color="#5A4838">
        <boxGeometry args={[0.12, 0.12, ARM * 2.1]} />
      </Instanced>
      <lineSegments geometry={wires}>
        <lineBasicMaterial color="#2C2A27" transparent opacity={0.75} />
      </lineSegments>
    </group>
  );
}

export function Roadside({ track }: { track: Track }) {
  return (
    <group>
      <Signs track={track} />
      <Poles track={track} />
    </group>
  );
}
