import { Garage } from "./screens/Garage";
import { Home } from "./screens/Home";
import { Prerace } from "./screens/Prerace";
import { Race } from "./screens/Race";
import { Result } from "./screens/Result";
import { useGame } from "./state/game";

export default function App() {
  const screen = useGame((s) => s.screen);
  switch (screen) {
    case "home":
      return <Home />;
    case "garage":
      return <Garage />;
    case "prerace":
      return <Prerace />;
    case "race":
      return <Race />;
    case "result":
      return <Result />;
  }
}
