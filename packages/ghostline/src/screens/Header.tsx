import type { ReactNode } from "react";
import { useGame } from "../state/game";

export function Header({ back, right }: { back?: boolean; right?: ReactNode }) {
  const go = useGame((s) => s.go);
  const screen = useGame((s) => s.screen);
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
          <button className={`link ${screen === "home" ? "current" : ""}`} onClick={() => go("home")}>
            Hoje
          </button>
          <span>Arquivo</span>
          <button className={`link ${screen === "garage" ? "current" : ""}`} onClick={() => go("garage")}>
            Garagem
          </button>
          <span>Ligas</span>
        </nav>
      )}
      <div className="header-right mono muted small">{right}</div>
    </header>
  );
}
