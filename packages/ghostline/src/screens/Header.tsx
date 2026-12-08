import type { ReactNode } from "react";
import { useGame } from "../state/game";

export function Header({ back, right }: { back?: boolean; right?: ReactNode }) {
  const go = useGame((s) => s.go);
  return (
    <header className="header">
      {back && (
        <button className="link" onClick={() => go("home")}>
          ← Hoje
        </button>
      )}
      <button className="wordmark" onClick={() => go("home")}>
        Ghostline
      </button>
      {!back && (
        <nav className="nav">
          <span className="current">Hoje</span>
          <span>Arquivo</span>
          <span>Carros</span>
          <span>Ligas</span>
        </nav>
      )}
      <div className="header-right mono muted small">{right}</div>
    </header>
  );
}
