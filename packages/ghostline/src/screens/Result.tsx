import { FIELD_SIZE, PLAYER, TRACK_OF_THE_DAY, neighbourRows } from "../data/mock";
import { formatDelta, formatLap } from "../game/lap";
import { useGame } from "../state/game";
import { Header } from "./Header";

export function Result() {
  const { result, attemptsLeft, startRun, go } = useGame();
  if (!result) return null;
  const { lap, against, personalBest, previousBest, rank, previousRank } = result;
  const delta = lap.lapTime - against.lapTime;
  const [whole, frac] = formatLap(lap.lapTime).split(".");
  const climbed = previousRank !== null && rank < previousRank ? previousRank - rank : null;
  const shown = personalBest ? lap.lapTime : previousBest!;

  let headline: string;
  if (delta < 0) headline = `Você passou ${against.name} por ${Math.abs(delta).toFixed(2).replace(".", ",")} s.`;
  else headline = `${against.name} ainda está ${delta.toFixed(2).replace(".", ",")} s à frente.`;

  return (
    <div className="page">
      <Header right={`Nº ${TRACK_OF_THE_DAY.id} · ${TRACK_OF_THE_DAY.name.toUpperCase()}`} />
      <main className="result">
        <section className="col">
          <div className={`mono small ${personalBest ? "accent" : "muted"}`}>
            {personalBest ? (previousBest ? "NOVO RECORDE PESSOAL" : "PRIMEIRA VOLTA REGISTRADA") : `SEU MELHOR SEGUE ${formatLap(previousBest!)}`}
          </div>
          <h1 className="result-time">
            {whole}.<span className="accent">{frac}</span>
          </h1>
          <p className="serif result-line">
            {headline}
            {climbed ? ` Subiu ${climbed.toLocaleString("pt-BR")} posições.` : ""}
          </p>
          <div className="split-grid">
            {lap.sectors.map((s, i) => {
              const d = s - against.sectors[i];
              return (
                <div key={i}>
                  <div className="muted small">Setor {i + 1}</div>
                  <div className="mono split">{formatLap(s).slice(2)}</div>
                  <div className={`mono small ${d <= 0 ? "gain" : "accent"}`}>{formatDelta(d)}</div>
                </div>
              );
            })}
          </div>
          <div className="row end">
            <button className="btn primary" onClick={startRun}>
              Tentar de novo · {attemptsLeft} restantes
            </button>
            <button className="btn ghost-btn" onClick={() => go("prerace")}>
              Trocar fantasma
            </button>
            <button className="btn ghost-btn" onClick={() => go("home")}>
              Voltar ao dia
            </button>
          </div>
        </section>

        <aside className="col">
          <div className="mono muted small">SUA POSIÇÃO HOJE</div>
          <div className="rank">
            <span className="serif">{rank.toLocaleString("pt-BR")}º</span>
            <span className="muted small">de {FIELD_SIZE.toLocaleString("pt-BR")}</span>
          </div>
          <ul className="rows ruled-top">
            {neighbourRows(rank, shown).map((r) => (
              <li key={r.rank} className={r.you ? "you" : ""}>
                <span className="mono rank-n">{r.rank.toLocaleString("pt-BR")}</span>
                <span className="grow">{r.name}</span>
                <span className="mono">{formatLap(r.time)}</span>
              </li>
            ))}
          </ul>
          <div className="note">
            {PLAYER.league}: seus 10 melhores dias somam pontos. Ranking e liga são simulados neste protótipo.
          </div>
        </aside>
      </main>
    </div>
  );
}
