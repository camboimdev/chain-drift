import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import {
  GLOWS,
  NICHES,
  OPTIONS,
  PAINTS,
  WHEEL_COLORS,
  defaultBuild,
  nicheBuild,
  type Build,
} from "../data/customization";
import { CARS, carBars } from "../data/mock";
import { CarModel } from "../game/CarModel";
import { StudioEnvironment } from "../game/World";
import { drivenSpec, selectedCar, useGame } from "../state/game";
import { PAPER, PAPER_2 } from "../theme";
import { Header } from "./Header";

const TABS = ["Estilo", "Carroceria", "Rodas", "Suspensão", "Pintura", "Luzes", "Detalhes", "Ajuste"] as const;
type Tab = (typeof TABS)[number];

const VIEWS = [
  { label: "3/4", angle: -0.7 },
  { label: "Lateral", angle: -Math.PI / 2 },
  { label: "Frente", angle: 0 },
  { label: "Traseira", angle: Math.PI },
];

/* ---------- 3D turntable ---------- */

function Turntable({ build, carId, view }: { build: Build; carId: string; view: { angle: number; zoom: number; spin: number } }) {
  const group = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    const target = view.angle + view.spin;
    g.rotation.y += (target - g.rotation.y) * (1 - Math.exp(-8 * dt));
    const cam = state.camera;
    const d = view.zoom;
    cam.position.lerp(new THREE.Vector3(d * 0.92, d * 0.32 + 0.4, 0.0001), 1 - Math.exp(-6 * dt));
    cam.lookAt(0, 0.7, 0);
  });
  return (
    <group ref={group}>
      <CarModel build={build} carId={carId} />
    </group>
  );
}

function GarageViewport({ build, carId }: { build: Build; carId: string }) {
  const [view, setView] = useState({ angle: VIEWS[0].angle, zoom: 7, spin: 0 });
  const drag = useRef<{ x: number; spin: number } | null>(null);

  return (
    <div
      className="garage-view"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, spin: view.spin };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const spin = drag.current.spin + (e.clientX - drag.current.x) * 0.01;
        setView((v) => ({ ...v, spin }));
      }}
      onPointerUp={() => (drag.current = null)}
      onWheel={(e) => setView((v) => ({ ...v, zoom: Math.min(11, Math.max(4.5, v.zoom + e.deltaY * 0.004)) }))}
    >
      <Canvas shadows camera={{ fov: 35, position: [7, 2.6, 0] }} dpr={[1, 2]}>
        <color attach="background" args={[PAPER_2]} />
        <StudioEnvironment />
        <hemisphereLight args={["#ffffff", "#B9B2A3", 0.6]} />
        <directionalLight position={[4, 8, 3]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[4.2, 64]} />
          <meshStandardMaterial color={PAPER} roughness={0.95} />
        </mesh>
        <Turntable build={build} carId={carId} view={view} />
      </Canvas>
      <div className="garage-views">
        {VIEWS.map((v) => (
          <button key={v.label} onClick={() => setView((s) => ({ ...s, angle: v.angle, spin: 0 }))}>
            {v.label}
          </button>
        ))}
      </div>
      <div className="garage-hint mono">arraste para girar · role para aproximar</div>
    </div>
  );
}

/* ---------- Controls ---------- */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="g-section">
      <div className="mono muted tiny">{title}</div>
      {children}
    </div>
  );
}

function Choice<T extends string>({
  options,
  value,
  onPick,
  cols = 3,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (v: T) => void;
  cols?: number;
}) {
  return (
    <div className="g-choice" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map(([id, label]) => (
        <button key={id} aria-pressed={value === id} onClick={() => onPick(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Swatches({
  colors,
  value,
  onPick,
  custom = true,
}: {
  colors: { id: string; name: string }[];
  value: string;
  onPick: (c: string) => void;
  custom?: boolean;
}) {
  return (
    <div className="g-swatches">
      {colors.map((c) => (
        <button
          key={c.id}
          aria-label={c.name}
          title={c.name}
          aria-pressed={value.toLowerCase() === c.id.toLowerCase()}
          style={{ background: c.id }}
          onClick={() => onPick(c.id)}
        />
      ))}
      {custom && (
        <label className="g-custom" title="Cor livre">
          <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label="Cor livre" />
        </label>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  ends,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  ends?: [string, string];
}) {
  return (
    <label className="g-slider">
      <span className="spread">
        <span className="muted">{label}</span>
        <span className="mono">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {ends && (
        <span className="spread tiny muted">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      )}
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="g-toggle">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/* ---------- Screen ---------- */

export function Garage() {
  const { carId, builds, pickCar, saveBuild, go } = useGame();
  const build = builds[carId];
  const [tab, setTab] = useState<Tab>("Estilo");
  const [history, setHistory] = useState<Build[]>([]);
  const car = selectedCar(carId);

  const commit = (next: Build) => {
    setHistory((h) => [...h.slice(-40), build]);
    saveBuild(carId, next);
  };
  const set = <K extends keyof Build>(key: K, value: Build[K]) => commit({ ...build, [key]: value });
  const undo = () => {
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    saveBuild(carId, prev);
  };
  const activeNiche = NICHES.find((n) => Object.entries(n.build).every(([k, v]) => JSON.stringify(build[k as keyof Build]) === JSON.stringify(v)));

  return (
    <div className="page">
      <Header right={<span>{car.name.toUpperCase()} · {build.plate.toUpperCase()}</span>} />
      <main className="garage">
        <section className="garage-main">
          <div className="g-cars" role="tablist" aria-label="Carro">
            {CARS.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={c.id === carId}
                onClick={() => {
                  setHistory([]);
                  pickCar(c.id);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
          <GarageViewport build={build} carId={carId} />
          <div className="row">
            <div className="serif garage-name">
              {car.name} <em>{activeNiche ? `“${activeNiche.name}”` : "“Única”"}</em>
            </div>
            <div className="row garage-actions">
              <button className="btn ghost-btn" onClick={undo} disabled={!history.length}>
                Desfazer
              </button>
              <button className="btn ghost-btn" onClick={() => commit(defaultBuild())}>
                Original
              </button>
              <button className="btn primary" onClick={() => go("prerace")}>
                Correr com este carro
              </button>
            </div>
          </div>
        </section>

        <aside className="garage-panel">
          <div className="g-tabs" role="tablist" aria-label="Personalização">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>

          <div className="g-body">
            {tab === "Estilo" && (
              <div className="g-niches">
                {NICHES.map((n) => (
                  <button key={n.id} aria-pressed={activeNiche?.id === n.id} onClick={() => commit({ ...nicheBuild(n), plate: build.plate })}>
                    <span className="g-niche-name">{n.name}</span>
                    <span className="muted tiny">{n.blurb}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === "Carroceria" && (
              <>
                <Section title="PARA-CHOQUE DIANTEIRO">
                  <Choice options={OPTIONS.frontBumper} value={build.frontBumper} onPick={(v) => set("frontBumper", v)} cols={4} />
                </Section>
                <Section title="PARALAMAS">
                  <Choice options={OPTIONS.fenders} value={build.fenders} onPick={(v) => set("fenders", v)} />
                </Section>
                <Section title="CAPÔ">
                  <Choice options={OPTIONS.hood} value={build.hood} onPick={(v) => set("hood", v)} />
                </Section>
                <Section title="AEROFÓLIO">
                  <Choice options={OPTIONS.wing} value={build.wing} onPick={(v) => set("wing", v)} cols={2} />
                </Section>
                <Section title="PEÇAS">
                  <div className="g-toggles">
                    <Toggle label="Saias laterais" value={build.skirts} onChange={(v) => set("skirts", v)} />
                    <Toggle label="Canards" value={build.canards} onChange={(v) => set("canards", v)} />
                    <Toggle label="Para-barros" value={build.mudflaps} onChange={(v) => set("mudflaps", v)} />
                    <Toggle label="Gancho de reboque" value={build.towHook} onChange={(v) => set("towHook", v)} />
                  </div>
                </Section>
              </>
            )}

            {tab === "Rodas" && (
              <>
                <Section title="DESENHO">
                  <Choice options={OPTIONS.wheelStyle} value={build.wheelStyle} onPick={(v) => set("wheelStyle", v)} />
                </Section>
                <Section title="COR DA RODA">
                  <Swatches colors={WHEEL_COLORS} value={build.wheelColor} onPick={(c) => set("wheelColor", c)} />
                </Section>
                <Slider label="Aro" value={build.wheelSize} min={15} max={20} step={1} format={(v) => `${v}"`} onChange={(v) => set("wheelSize", v)} />
                <Slider label="Tala" value={build.wheelWidth} min={0} max={1} step={0.05} format={(v) => `${Math.round(6.5 + v * 4)}J`} onChange={(v) => set("wheelWidth", v)} />
                <Section title="PNEU">
                  <Choice options={OPTIONS.tyre} value={build.tyre} onPick={(v) => set("tyre", v)} cols={4} />
                </Section>
              </>
            )}

            {tab === "Suspensão" && (
              <>
                <Slider
                  label="Altura"
                  value={build.rideHeight}
                  min={-1}
                  max={1}
                  step={0.05}
                  format={(v) => `${v > 0 ? "+" : ""}${Math.round(v * 60)} mm`}
                  onChange={(v) => set("rideHeight", v)}
                  ends={["fixa no chão", "rali"]}
                />
                <Slider
                  label="Cambagem"
                  value={build.camber}
                  min={0}
                  max={12}
                  step={0.5}
                  format={(v) => `−${v.toFixed(1)}°`}
                  onChange={(v) => set("camber", v)}
                  ends={["reta", "stance"]}
                />
                <p className="muted tiny">Altura e cambagem são visuais. O comportamento do carro se ajusta na aba Ajuste.</p>
              </>
            )}

            {tab === "Pintura" && (
              <>
                <Section title="COR PRINCIPAL">
                  <Swatches colors={PAINTS} value={build.paint} onPick={(c) => set("paint", c)} />
                </Section>
                <Section title="ACABAMENTO">
                  <Choice options={OPTIONS.finish} value={build.finish} onPick={(v) => set("finish", v)} />
                </Section>
                <Section title="GRAFISMO">
                  <Choice options={OPTIONS.livery} value={build.livery} onPick={(v) => set("livery", v)} cols={2} />
                </Section>
                <Section title="COR SECUNDÁRIA · FAIXAS, NÚMERO, PEÇAS">
                  <Swatches colors={PAINTS} value={build.accent} onPick={(c) => set("accent", c)} />
                </Section>
                <label className="g-field">
                  <span className="mono muted tiny">NÚMERO DE CORRIDA</span>
                  <input value={build.number} maxLength={3} inputMode="numeric" onChange={(e) => set("number", e.target.value.replace(/\D/g, ""))} placeholder="sem número" />
                </label>
                <Slider label="Insulfilm" value={build.windowTint} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("windowTint", v)} />
              </>
            )}

            {tab === "Luzes" && (
              <>
                <Section title="FARÓIS">
                  <Choice options={OPTIONS.headlights} value={build.headlights} onPick={(v) => set("headlights", v)} />
                </Section>
                <Section title="NEON EMBAIXO">
                  <div className="row">
                    <button className="btn ghost-btn" aria-pressed={!build.underglow} onClick={() => set("underglow", null)}>
                      Desligado
                    </button>
                    <Swatches colors={GLOWS} value={build.underglow ?? "#000000"} onPick={(c) => set("underglow", c)} />
                  </div>
                </Section>
              </>
            )}

            {tab === "Detalhes" && (
              <>
                <label className="g-field">
                  <span className="mono muted tiny">PLACA</span>
                  <input value={build.plate} maxLength={8} onChange={(e) => set("plate", e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ""))} />
                </label>
                <Section title="COR DO SEU FANTASMA">
                  <Swatches colors={PAINTS} value={build.trail} onPick={(c) => set("trail", c)} />
                  <p className="muted tiny">É assim que os outros jogadores veem você na pista deles.</p>
                </Section>
              </>
            )}

            {tab === "Ajuste" && (
              <>
                <Slider
                  label="Equilíbrio"
                  value={build.tuning.balance}
                  min={-1}
                  max={1}
                  step={0.1}
                  format={(v) => (v === 0 ? "neutro" : v > 0 ? "aderência" : "velocidade")}
                  onChange={(v) => set("tuning", { ...build.tuning, balance: v })}
                  ends={["velocidade final", "aderência"]}
                />
                <Slider
                  label="Traseira"
                  value={build.tuning.slide}
                  min={-1}
                  max={1}
                  step={0.1}
                  format={(v) => (v === 0 ? "neutra" : v > 0 ? "solta" : "presa")}
                  onChange={(v) => set("tuning", { ...build.tuning, slide: v })}
                  ends={["estável", "drift"]}
                />
                <div className="bars">
                  {carBars(drivenSpec(carId, build)).map((b) => (
                    <div key={b.label} className="bar">
                      <span className="muted">{b.label}</span>
                      <div className="track">
                        <div style={{ width: `${Math.min(100, Math.round(b.value * 100))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="muted tiny">Cada ganho custa algo do outro lado. Um acerto combina com o seu jeito de pilotar, mas não deixa o carro mais rápido no geral.</p>
              </>
            )}
          </div>

          <div className="note">O visual é livre e não muda o tempo de volta. Tudo fica salvo neste navegador.</div>
        </aside>
      </main>
    </div>
  );
}
