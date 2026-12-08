import { PLAYER, FIELD_SIZE, TRACK_FACTS, TRACK_OF_THE_DAY, mockRank } from "../data/mock";
import { formatLap } from "../game/lap";
import { rivalGhosts, track, useGame } from "../state/game";
import { Header } from "./Header";
import { TrackLine } from "./TrackLine";

export function Home() {
  const best = useGame((s) => s.best);
  const attemptsLeft = useGame((s) => s.attemptsLeft);
  const go = useGame((s) => s.go);
  const rank = best ? mockRank(best.lapTime, rivalGhosts[0].lapTime) : null;
  const ahead = best ? rivalGhosts.filter((g) => g.lapTime < best.lapTime) : rivalGhosts;

  return (
    <div className="page">
      <Header right={<><span>sequência {PLAYER.streakDays} dias</span><span>ter · 08 dez</span></>} />
      <main className="home">
        <section className="home-main">
          <div className="mono muted small">
            PISTA DO DIA · Nº {TRACK_OF_THE_DAY.id} · FECHA EM {TRACK_FACTS.closesIn}
          </div>
          <h1 className="display">
            Serra do <em>Cipó</em>
          </h1>
          <div className="home-track">
            <TrackLine sectors stroke={7} label="Traçado da pista do dia" />
            <div className="mono muted small facts">
              {(track.length / 1000).toFixed(1).replace(".", ",")} km
              <br />
              {TRACK_FACTS.turns} curvas
              <br />
              desnível {TRACK_FACTS.climb}
            </div>
          </div>
          <div className="row">
            <button className="btn primary" onClick={() => go("prerace")}>
              Correr agora
            </button>
            <span className="muted">
              {attemptsLeft} tentativas restantes hoje · seu fantasma salva a melhor
            </span>
          </div>
        </section>

        <aside className="home-side">
          <div>
            <div className="mono muted small">SEU MELHOR TEMPO</div>
            {best ? (
              <>
                <div className="big-time">{formatLap(best.lapTime)}</div>
                <div className="muted small">
                  posição {rank!.toLocaleString("pt-BR")} de {FIELD_SIZE.toLocaleString("pt-BR")}
                </div>
              </>
            ) : (
              <>
                <div className="big-time muted">—:——.———</div>
                <div className="muted small">Faça sua primeira volta para entrar no ranking.</div>
              </>
            )}
          </div>
          <div className="ruled">
            <div className="mono muted small spread">
              <span>FANTASMAS PARA BATER</span>
              <span>{best ? "Δ" : "tempo"}</span>
            </div>
            <ul className="rows">
              {ahead.map((g) => (
                <li key={g.name}>
                  <span>{g.name}</span>
                  <span className={`mono ${best ? "accent" : ""}`}>
                    {best ? `−${(best.lapTime - g.lapTime).toFixed(2)} s` : formatLap(g.lapTime)}
                  </span>
                </li>
              ))}
              {best && ahead.length === 0 && <li className="muted">Você bateu todos os fantasmas de hoje.</li>}
            </ul>
          </div>
          <div className="note">
            <em className="serif">{PLAYER.league}</em>
            <br />
            Seus 10 melhores dias da temporada somam pontos. Faltam {PLAYER.leagueDaysLeft} dias.
          </div>
        </aside>
      </main>
    </div>
  );
}
