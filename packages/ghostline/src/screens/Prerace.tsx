import { CARS, RIVALS, TRACK_OF_THE_DAY, carBars } from "../data/mock";
import { formatLap } from "../game/lap";
import { ATTEMPTS_PER_DAY, drivenSpec, rivalGhosts, selectedCar, selectedGhost, useGame } from "../state/game";
import { Header } from "./Header";
import { TrackLine } from "./TrackLine";

export function Prerace() {
  const { carId, ghostChoice, best, attemptsLeft, builds, pickCar, pickGhost, startRun, go } = useGame();
  const build = builds[carId];
  const car = selectedCar(carId);
  const ghost = selectedGhost({ ghostChoice, best });
  const attempt = Math.min(ATTEMPTS_PER_DAY, ATTEMPTS_PER_DAY - attemptsLeft + 1);
  const carIndex = CARS.indexOf(car);

  return (
    <div className="page">
      <Header
        back
        right={`Nº ${TRACK_OF_THE_DAY.id} · ${TRACK_OF_THE_DAY.name.toUpperCase()} · TENTATIVA ${attempt} DE ${ATTEMPTS_PER_DAY}`}
      />
      <main className="prerace">
        <section className="col">
          <div className="mono muted small">01 · SEU CARRO</div>
          <div className="car-card">
            <svg aria-hidden="true" viewBox="0 0 300 120">
              <path d="M20 86 L60 84 L90 64 L170 58 L210 42 L250 46 L272 70 L282 86 Z" fill={build.paint} stroke="#111" strokeWidth="3" />
              <circle cx="78" cy="88" r="16" fill={build.wheelColor} stroke="#111" strokeWidth="3" />
              <circle cx="240" cy="88" r="16" fill={build.wheelColor} stroke="#111" strokeWidth="3" />
            </svg>
          </div>
          <div className="serif car-name">{car.name}</div>
          <div className="bars">
            {carBars(drivenSpec(carId, build)).map((b) => (
              <div key={b.label} className="bar">
                <span className="muted">{b.label}</span>
                <div className="track">
                  <div style={{ width: `${Math.round(b.value * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="row">
            <button className="btn ghost-btn grow" onClick={() => pickCar(CARS[(carIndex + 1) % CARS.length].id)}>
              Trocar carro
            </button>
            <button className="btn ghost-btn grow" onClick={() => go("garage")}>
              Personalizar
            </button>
          </div>
        </section>

        <section className="col">
          <div className="mono muted small">02 · CORRA CONTRA</div>
          <fieldset className="choices">
            <legend className="sr-only">Fantasma</legend>
            {rivalGhosts.map((g, i) => (
              <label key={g.name}>
                <input type="radio" name="ghost" checked={ghostChoice === i} onChange={() => pickGhost(i)} />
                <span className="grow">
                  {g.name} <span className="muted">· {RIVALS[i].note}</span>
                </span>
                <span className="mono">{formatLap(g.lapTime)}</span>
              </label>
            ))}
            <label className={best ? "" : "disabled"}>
              <input type="radio" name="ghost" disabled={!best} checked={ghostChoice === "best"} onChange={() => pickGhost("best")} />
              <span className="grow">seu melhor de hoje</span>
              <span className="mono">{best ? formatLap(best.lapTime) : "—"}</span>
            </label>
          </fieldset>
          <p className="muted small">
            O fantasma aparece translúcido na pista e não colide com você. Os rivais são voltas de verdade, dirigidas
            pela mesma física que o seu carro.
          </p>
        </section>

        <section className="col">
          <div className="mono muted small">03 · A PISTA</div>
          <TrackLine sectors stroke={8} />
          <div className="sectors">
            {ghost.sectors.map((s, i) => (
              <div key={i}>
                <span className="muted small">Setor {i + 1}</span>
                <span className="mono">{formatLap(s).slice(2)}</span>
              </div>
            ))}
          </div>
          <p className="muted small">Tempos de {ghost.name}.</p>
          <button className="btn primary start" onClick={startRun}>
            Largar
          </button>
          <div className="mono muted tiny center">W S = acelerar, frear · A D = direção · Shift = embreagem · espaço = freio de mão · mouse ou Shift + 1-6, R, 0 = câmbio</div>
        </section>
      </main>
    </div>
  );
}
