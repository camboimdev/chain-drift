import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { create } from "zustand";
import { RED_LINE, STEP, spawn, stepCar, type CarState, type Gear } from "../game/car";
import { createCarAudio, type CarAudio } from "../game/audio";
import { SkidMarks, type SkidMarksHandle } from "../game/SkidMarks";
import { createMotion, updateMotion } from "../game/suspension";
import { attachKeyboard, readInput } from "../game/input";
import { LapClock, formatDelta, formatLap, ghostPose, ghostTimeAt, type Ghost } from "../game/lap";
import { CarModel } from "../game/CarModel";
import { StudioEnvironment, TrackMesh } from "../game/World";
import { Roadside } from "../game/Roadside";
import { HAZE, Horizon, Scenery, SUN_DIR, Terrain, Water } from "../game/Landscape";
import { poseOn, surfaceAt } from "../game/terrain";
import { defaultBuild } from "../data/customization";
import { drivenSpec, selectedGhost, track, useGame } from "../state/game";
import { Shifter } from "./Shifter";
import { TrackLine } from "./TrackLine";
import { gearName } from "../game/shifter";

const COUNTDOWN = 3;
const RIVAL_BUILD = defaultBuild();
/** Rival ghosts are driven in the first car (see rivalGhosts). */
const RIVAL_CAR = "mira";
const FINISH_HOLD = 1.4;
/** Chase camera: close and low behind the car, widening with speed. */
const CAM_DISTANCE = 6;
const CAM_PITCH = 0.13;
const CAM_FOV = 56;
const CAM_FOV_FAST = 72;
const TACH_MAX = 8000;
/** The tach bar turns red here: time to shift up. */
const SHIFT_LIGHT = 6900;

interface Hud {
  phase: "countdown" | "running" | "finished";
  countdown: number;
  time: number;
  delta: number | null;
  speed: number;
  gear: Gear;
  grinding: boolean;
  stalled: boolean;
  handbrake: boolean;
  wheelsLocked: boolean;
  sector: number;
  splits: number[];
  offRoad: boolean;
  /** Drift angle in degrees, signed. */
  drift: number;
  wheelspin: boolean;
  rpm: number;
  car: { x: number; z: number };
  ghost: { x: number; z: number };
  ghostGap: number;
}

const INITIAL_HUD: Hud = {
  phase: "countdown",
  countdown: COUNTDOWN,
  time: 0,
  delta: null,
  speed: 0,
  gear: 0,
  grinding: false,
  stalled: false,
  handbrake: false,
  wheelsLocked: false,
  sector: 0,
  splits: [],
  offRoad: false,
  drift: 0,
  wheelspin: false,
  rpm: 0,
  car: { x: 0, z: 0 },
  ghost: { x: 0, z: 0 },
  ghostGap: 0,
};

const useHud = create<Hud>(() => INITIAL_HUD);

const REAR_AXLE = -1.36;
const FRONT_AXLE = 1.36;
const HALF_TRACK = 0.82;

/** World position of a wheel given in the car's frame (x forward, z right). */
function wheelOnRoad(c: CarState, lx: number, lz: number): [number, number, number] {
  const cos = Math.cos(c.heading);
  const sin = Math.sin(c.heading);
  const x = c.x + cos * lx - sin * lz;
  const z = c.z + sin * lx + cos * lz;
  return [x, surfaceAt(track, x, z, c.trackIndex, 16).y, z];
}

const WHEELS: [number, number][] = [
  [REAR_AXLE, -HALF_TRACK],
  [REAR_AXLE, HALF_TRACK],
  [FRONT_AXLE, -HALF_TRACK],
  [FRONT_AXLE, HALF_TRACK],
];

function Sim({ ghost, audio }: { ghost: Ghost; audio: CarAudio | null }) {
  const { carId, builds, best, ghostChoice, finishRun } = useGame.getState();
  const build = builds[carId];
  const spec = drivenSpec(carId, build);
  const ghostIsMine = ghostChoice === "best" && !!best;
  const carRef = useRef<THREE.Group>(null);
  const ghostRef = useRef<THREE.Group>(null);
  const sim = useRef({
    car: spawn(track) as CarState,
    clock: new LapClock(track),
    acc: 0,
    wall: 0,
    frame: 0,
    reported: false,
    wheels: WHEELS.map(() => [0, 0, 0] as [number, number, number]),
    camYaw: 0,
    camY: 0,
    ghostHint: 0,
  });
  const marks = useRef<SkidMarksHandle>(null);
  const motion = useMemo(createMotion, []);
  const { camera } = useThree();
  const camPos = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    useHud.setState(INITIAL_HUD);
    const c = sim.current.car;
    camera.position.set(c.x - Math.cos(c.heading) * CAM_DISTANCE, c.y + 1.7, c.z - Math.sin(c.heading) * CAM_DISTANCE);
    camPos.copy(camera.position);
    sim.current.camYaw = c.heading;
    sim.current.camY = c.y;
    sim.current.wheels = WHEELS.map(([lx, lz]) => wheelOnRoad(c, lx, lz));
  }, [camera, camPos]);

  /** Lays rubber behind each wheel that is sliding this tick. */
  const layRubber = (s: typeof sim.current) => {
    const c = s.car;
    WHEELS.forEach(([lx, lz], i) => {
      const [x, y, z] = wheelOnRoad(c, lx, lz);
      const [px, py, pz] = s.wheels[i];
      const front = lx > 0;
      const strength = front ? (c.skid > 0.6 && !c.wheelspin ? c.skid : 0) : c.skid;
      if (strength > 0.25 && !c.offRoad) marks.current?.add(px, py, pz, x, y, z, strength);
      s.wheels[i] = [x, y, z];
    });
  };

  useFrame((_, rawDt) => {
    const s = sim.current;
    const dt = Math.min(rawDt, 0.1);
    s.wall += dt;
    const running = s.wall >= COUNTDOWN && !s.clock.finished;

    // The engine runs from the start: on the grid the brakes hold the car,
    // so the driver can find first and set the revs before the lights.
    s.acc += dt;
    const input = readInput();
    while (s.acc >= STEP) {
      s.acc -= STEP;
      if (s.clock.finished) {
        // Let the car roll to a stop after the line.
        s.car = stepCar(s.car, { ...input, throttle: 0, brake: 0.4, clutch: 1 }, spec, track);
      } else if (running) {
        s.car = stepCar(s.car, input, spec, track);
        s.clock.tick(s.car);
      } else {
        s.car = stepCar(s.car, { ...input, brake: 1 }, spec, track);
      }
      layRubber(s);
    }

    const car = s.car;
    updateMotion(motion, car, dt);
    carRef.current?.position.set(car.x, car.y, car.z);
    carRef.current?.rotation.set(-car.roll, -car.heading, car.pitch, "YZX");

    const gp = ghostPose(ghost, s.clock.time);
    const gs = surfaceAt(track, gp.x, gp.z, s.ghostHint, s.ghostHint ? 60 : track.samples.length);
    s.ghostHint = gs.index;
    const gPose = poseOn(track, gp.x, gp.z, gp.heading, gs.index);
    ghostRef.current?.position.set(gp.x, gPose.y, gp.z);
    ghostRef.current?.rotation.set(-gPose.roll, -gp.heading, gPose.pitch, "YZX");
    if (ghostRef.current) ghostRef.current.visible = s.wall >= COUNTDOWN;

    // Chase camera: locked behind the car, leaning towards where it slides.
    const spd = Math.hypot(car.u, car.v);
    const chaseYaw = car.heading + car.drift * 0.55;
    let dy = chaseYaw - s.camYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    s.camYaw += dy * (1 - Math.exp(-4 * dt));
    // Height follows the road softly, so crests and dips read without jolts.
    s.camY += (car.y - s.camY) * (1 - Math.exp(-5 * dt));
    const dist = CAM_DISTANCE + spd * 0.03;
    const flat = Math.cos(CAM_PITCH) * dist;
    camPos.set(car.x - Math.cos(s.camYaw) * flat, s.camY + 0.95 + Math.sin(CAM_PITCH) * dist, car.z - Math.sin(s.camYaw) * flat);
    camera.position.lerp(camPos, 1 - Math.exp(-9 * dt));
    // Aim past the car so it sits in the lower third and the road ahead fills the frame.
    lookAt.set(car.x + Math.cos(car.heading) * 5, s.camY + 1.05, car.z + Math.sin(car.heading) * 5);
    camera.lookAt(lookAt);
    const cam = camera as THREE.PerspectiveCamera;
    const fov = CAM_FOV + (CAM_FOV_FAST - CAM_FOV) * Math.min(1, spd / 60);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-3 * dt));
      cam.updateProjectionMatrix();
    }

    audio?.update(car.stalled ? 0 : car.rpm, car.throttle, car.skid, car.grinding);

    if (s.clock.finished && !s.reported && s.wall >= COUNTDOWN + s.clock.time + FINISH_HOLD) {
      s.reported = true;
      finishRun(s.clock.toGhost("você"));
    }

    if (s.frame++ % 4 === 0) {
      const kmh = spd * 3.6;
      const t = s.clock.time;
      const d = s.clock.distance;
      useHud.setState({
        phase: s.clock.finished ? "finished" : running ? "running" : "countdown",
        countdown: Math.max(0, COUNTDOWN - s.wall),
        time: t,
        delta: running || s.clock.finished ? t - ghostTimeAt(ghost, d) : null,
        speed: kmh,
        gear: car.gear,
        grinding: car.grinding,
        stalled: car.stalled,
        handbrake: car.lever > 0.3,
        wheelsLocked: car.wheelsLocked,
        sector: s.clock.sectorTimes.length,
        splits: s.clock.sectorTimes,
        offRoad: car.offRoad,
        drift: (car.drift * 180) / Math.PI,
        wheelspin: car.wheelspin,
        rpm: car.rpm,
        car: { x: car.x, z: car.z },
        ghost: { x: gp.x, z: gp.z },
        ghostGap: gp.d - d,
      });
    }
  });

  return (
    <>
      <SkidMarks ref={marks} />
      <CarModel build={build} carId={carId} innerRef={carRef} motion={motion} />
      <CarModel build={ghostIsMine ? build : RIVAL_BUILD} carId={ghostIsMine ? carId : RIVAL_CAR} ghost ghostColor={ghostIsMine ? build.trail : undefined} innerRef={ghostRef} />
    </>
  );
}

function SectorChips({ ghost }: { ghost: Ghost }) {
  const sector = useHud((h) => h.sector);
  const splits = useHud((h) => h.splits);
  return (
    <div className="hud-sectors">
      {[0, 1, 2].map((i) => {
        const done = i < splits.length;
        const delta = done ? splits[i] - ghost.sectors[i] : null;
        const state = done ? "done" : i === sector ? "live" : "next";
        return (
          <div key={i} className={`hud-chip ${state}`}>
            S{i + 1} {done ? formatLap(splits[i]).slice(2) : i === sector ? "···" : ""}
            {delta !== null && <span className={delta <= 0 ? "gain" : "loss"}> {formatDelta(delta)}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Hud({ ghost, runId }: { ghost: Ghost; runId: number }) {
  const h = useHud();
  const [whole, frac] = formatLap(h.time).split(".");
  return (
    <div className="hud" aria-live="off">
      <div className="hud-time">
        <div className="hud-label">VOLTA ATUAL</div>
        <div className="hud-clock">
          {whole}.<span>{frac.slice(0, 2)}</span>
        </div>
        {h.delta !== null && (
          <div className={`hud-delta ${h.delta <= 0 ? "gain" : "loss"}`}>{formatDelta(h.delta)} vs fantasma</div>
        )}
      </div>

      <SectorChips ghost={ghost} />

      <div className="hud-map">
        <TrackLine car={h.car} ghost={h.ghost} />
        <div className="hud-label">
          {ghost.name} · {Math.abs(h.ghostGap) < 1 ? "lado a lado" : `${Math.round(Math.abs(h.ghostGap))} m ${h.ghostGap > 0 ? "à frente" : "atrás"}`}
        </div>
      </div>

      <div className="hud-speed">
        <div className="hud-tach" aria-hidden="true">
          <div style={{ width: `${Math.min(100, (h.rpm / TACH_MAX) * 100)}%` }} className={h.rpm > SHIFT_LIGHT ? "redline" : ""} />
          <i style={{ left: `${(RED_LINE / TACH_MAX) * 100}%` }} />
        </div>
        <div className="hud-label hud-rpm-read">{h.stalled ? "MOTOR DESLIGADO" : `${Math.round(h.rpm / 100) * 100} RPM`}</div>
        <div className="hud-gauges">
          <div className="hud-gear">{gearName(h.gear)}</div>
          <div>
            <div className="hud-kmh">{Math.round(h.speed)}</div>
            <div className="hud-label">KM/H</div>
          </div>
        </div>
      </div>

      <div className="hud-flags">
        {Math.abs(h.drift) > 8 && (
          <span className="hud-flag drift">
            DRIFT {Math.round(Math.abs(h.drift))}° {h.drift < 0 ? "◀" : "▶"}
          </span>
        )}
        {h.stalled && <span className="hud-flag alert">MOTOR MORREU · SHIFT + E PARA LIGAR</span>}
        {h.grinding && <span className="hud-flag alert">ARRANHANDO · PISE NA EMBREAGEM</span>}
        {h.handbrake && <span className="hud-flag">FREIO DE MÃO{h.wheelsLocked ? " · RODAS TRAVADAS" : ""}</span>}
        {h.wheelspin && <span className="hud-flag">PATINANDO</span>}
        {h.offRoad && <span className="hud-flag">FORA DA PISTA</span>}
      </div>

      {h.phase === "countdown" && (
        <div className="hud-count">
          {Math.ceil(h.countdown) || "JÁ"}
          {h.gear === 0 && <div className="hud-count-hint">Segure Shift e engate a 1ª</div>}
        </div>
      )}
      {h.phase === "finished" && <div className="hud-count small">{formatLap(h.time)}</div>}

      <Shifter key={runId} engaged={h.gear} grinding={h.grinding} rpm={h.rpm} />

      <div className="hud-keys">W S = acelerar, frear · A D = direção · Shift = embreagem · espaço = freio de mão · mouse ou Shift + 1-6, R, 0 = câmbio · E = ligar · M = som · R = recomeçar · Esc = sair</div>
    </div>
  );
}

export function Race() {
  const runId = useGame((s) => s.runId);
  const ghost = useGame((s) => selectedGhost(s));
  const { startRun, go } = useGame.getState();
  const [audio, setAudio] = useState<CarAudio | null>(null);
  const muted = useRef(false);

  useEffect(() => attachKeyboard(), []);
  useEffect(() => {
    const a = createCarAudio();
    setAudio(a);
    return () => a?.stop();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyR" && !e.shiftKey) startRun();
      if (e.code === "Escape") go("prerace");
      if (e.code === "KeyM") {
        muted.current = !muted.current;
        audio?.setMuted(muted.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startRun, go, audio]);

  return (
    <div className="race">
      <Canvas key={runId} camera={{ fov: CAM_FOV, near: 0.3, far: 4500 }} dpr={[1, 2]}>
        <color attach="background" args={[HAZE]} />
        <fog attach="fog" args={[HAZE, 260, 2600]} />
        <hemisphereLight args={["#EEF0EC", "#6E6246", 0.75]} />
        <directionalLight position={SUN_DIR.clone().multiplyScalar(500).toArray()} intensity={1.45} color="#FFF0D8" />
        <StudioEnvironment />
        <Horizon />
        <Terrain track={track} />
        <Water track={track} />
        <TrackMesh track={track} />
        <Roadside track={track} />
        <Scenery track={track} />
        <Sim ghost={ghost} audio={audio} />
      </Canvas>
      <Hud ghost={ghost} runId={runId} />
    </div>
  );
}
