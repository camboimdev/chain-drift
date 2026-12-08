import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { create } from "zustand";
import { STEP, NO_INPUT, forwardSpeed, spawn, stepCar, type CarState } from "../game/car";
import { attachKeyboard, readInput } from "../game/input";
import { LapClock, formatDelta, formatLap, ghostPose, ghostTimeAt, type Ghost } from "../game/lap";
import { CarModel } from "../game/CarModel";
import { Ground, Scenery, StudioEnvironment, TrackMesh } from "../game/World";
import { defaultBuild } from "../data/customization";
import { drivenSpec, selectedGhost, track, useGame } from "../state/game";
import { PAPER } from "../theme";
import { TrackLine } from "./TrackLine";

const COUNTDOWN = 3;
const RIVAL_BUILD = defaultBuild();
const FINISH_HOLD = 1.4;

interface Hud {
  phase: "countdown" | "running" | "finished";
  countdown: number;
  time: number;
  delta: number | null;
  speed: number;
  gear: number;
  sector: number;
  splits: number[];
  offRoad: boolean;
  drifting: boolean;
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
  gear: 1,
  sector: 0,
  splits: [],
  offRoad: false,
  drifting: false,
  car: { x: 0, z: 0 },
  ghost: { x: 0, z: 0 },
  ghostGap: 0,
};

const useHud = create<Hud>(() => INITIAL_HUD);

function gearFor(kmh: number): number {
  return Math.min(6, 1 + Math.floor(kmh / 45));
}

function Sim({ ghost }: { ghost: Ghost }) {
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
  });
  const { camera } = useThree();
  const camPos = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    useHud.setState(INITIAL_HUD);
    const c = sim.current.car;
    camera.position.set(c.x - Math.cos(c.heading) * 11, 4.5, c.z - Math.sin(c.heading) * 11);
    camPos.copy(camera.position);
  }, [camera, camPos]);

  useFrame((_, rawDt) => {
    const s = sim.current;
    const dt = Math.min(rawDt, 0.1);
    s.wall += dt;
    const running = s.wall >= COUNTDOWN && !s.clock.finished;

    if (running) {
      s.acc += dt;
      const input = readInput();
      while (s.acc >= STEP && !s.clock.finished) {
        s.car = stepCar(s.car, input, spec, track);
        s.clock.tick(s.car);
        s.acc -= STEP;
      }
    } else if (s.clock.finished) {
      // Let the car roll to a stop after the line.
      s.car = stepCar(s.car, { ...NO_INPUT, brake: 0.4 }, spec, track);
    }

    const car = s.car;
    carRef.current?.position.set(car.x, 0, car.z);
    carRef.current?.rotation.set(0, -car.heading, 0);

    const gp = ghostPose(ghost, s.clock.time);
    ghostRef.current?.position.set(gp.x, 0, gp.z);
    ghostRef.current?.rotation.set(0, -gp.heading, 0);
    if (ghostRef.current) ghostRef.current.visible = s.wall >= COUNTDOWN;

    // Chase camera, eased so it trails through corners.
    const fx = Math.cos(car.heading);
    const fz = Math.sin(car.heading);
    const v = Math.max(0, forwardSpeed(car));
    const back = 10 + v * 0.06;
    camPos.set(car.x - fx * back, 3.6 + v * 0.02, car.z - fz * back);
    camera.position.lerp(camPos, 1 - Math.exp(-5 * dt));
    lookAt.set(car.x + fx * 6, 1.2, car.z + fz * 6);
    camera.lookAt(lookAt);

    if (s.clock.finished && !s.reported && s.wall >= COUNTDOWN + s.clock.time + FINISH_HOLD) {
      s.reported = true;
      finishRun(s.clock.toGhost("você"));
    }

    if (s.frame++ % 4 === 0) {
      const kmh = v * 3.6;
      const t = s.clock.time;
      const d = s.clock.distance;
      useHud.setState({
        phase: s.clock.finished ? "finished" : running ? "running" : "countdown",
        countdown: Math.max(0, COUNTDOWN - s.wall),
        time: t,
        delta: running || s.clock.finished ? t - ghostTimeAt(ghost, d) : null,
        speed: kmh,
        gear: gearFor(kmh),
        sector: s.clock.sectorTimes.length,
        splits: s.clock.sectorTimes,
        offRoad: car.offRoad,
        drifting: car.slip > 4 && v > 8,
        car: { x: car.x, z: car.z },
        ghost: { x: gp.x, z: gp.z },
        ghostGap: gp.d - d,
      });
    }
  });

  return (
    <>
      <CarModel build={build} innerRef={carRef} />
      <CarModel build={ghostIsMine ? build : RIVAL_BUILD} ghost ghostColor={ghostIsMine ? build.trail : undefined} innerRef={ghostRef} />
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

function Hud({ ghost }: { ghost: Ghost }) {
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
        <div className="hud-kmh">{Math.round(h.speed)}</div>
        <div className="hud-label">KM/H · {h.gear}ª</div>
      </div>

      <div className="hud-flags">
        {h.offRoad && <span className="hud-flag">FORA DA PISTA</span>}
        {h.drifting && <span className="hud-flag">DRIFT</span>}
      </div>

      {h.phase === "countdown" && <div className="hud-count">{Math.ceil(h.countdown) || "JÁ"}</div>}
      {h.phase === "finished" && <div className="hud-count small">{formatLap(h.time)}</div>}

      <div className="hud-keys">W A S D ou setas · espaço = freio de mão · R = recomeçar · Esc = sair</div>
    </div>
  );
}

export function Race() {
  const runId = useGame((s) => s.runId);
  const ghost = useGame((s) => selectedGhost(s));
  const { startRun, go } = useGame.getState();

  useEffect(() => attachKeyboard(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyR") startRun();
      if (e.code === "Escape") go("prerace");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startRun, go]);

  return (
    <div className="race">
      <Canvas key={runId} camera={{ fov: 62, near: 0.5, far: 2500 }} dpr={[1, 2]}>
        <color attach="background" args={[PAPER]} />
        <fog attach="fog" args={[PAPER, 120, 900]} />
        <hemisphereLight args={["#ffffff", "#B9B2A3", 1.6]} />
        <directionalLight position={[200, 300, 100]} intensity={1.6} />
        <StudioEnvironment />
        <Ground />
        <TrackMesh track={track} />
        <Scenery track={track} />
        <Sim ghost={ghost} />
      </Canvas>
      <Hud ghost={ghost} />
    </div>
  );
}
