import { create } from "zustand";
import { CARS, RIVALS, TRACK_OF_THE_DAY, mockRank } from "../data/mock";
import { botLap } from "../game/bot";
import type { Ghost } from "../game/lap";
import { buildTrack } from "../game/track";

export type Screen = "home" | "prerace" | "race" | "result";

export const track = buildTrack(TRACK_OF_THE_DAY);

/** Rival ghosts are real bot laps, driven once when the app loads. */
export const rivalGhosts: Ghost[] = RIVALS.map((r) => botLap(r.name, track, CARS[0], r.pace));

export const ATTEMPTS_PER_DAY = 3;
const BEST_KEY = `ghostline.best.${TRACK_OF_THE_DAY.id}`;

function loadBest(): Ghost | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? (JSON.parse(raw) as Ghost) : null;
  } catch {
    return null;
  }
}

export interface LapResult {
  lap: Ghost;
  against: Ghost;
  personalBest: boolean;
  previousBest: number | null;
  rank: number;
  previousRank: number | null;
}

interface GameState {
  screen: Screen;
  carId: string;
  /** Index into rivalGhosts, or "best" for the player's own best lap. */
  ghostChoice: number | "best";
  attemptsLeft: number;
  best: Ghost | null;
  result: LapResult | null;
  /** Bumped to restart the race scene from scratch. */
  runId: number;
  go: (screen: Screen) => void;
  pickCar: (id: string) => void;
  pickGhost: (choice: number | "best") => void;
  startRun: () => void;
  finishRun: (lap: Ghost) => void;
}

export const useGame = create<GameState>((set, get) => ({
  screen: "home",
  carId: CARS[0].id,
  ghostChoice: 2,
  attemptsLeft: ATTEMPTS_PER_DAY,
  best: loadBest(),
  result: null,
  runId: 0,
  go: (screen) => set({ screen }),
  pickCar: (carId) => set({ carId }),
  pickGhost: (ghostChoice) => set({ ghostChoice }),
  startRun: () => {
    const { attemptsLeft, runId } = get();
    // The daily limit is shown but not enforced in the prototype, so the lap
    // can be replayed while tuning the handling.
    set({ screen: "race", attemptsLeft: Math.max(0, attemptsLeft - 1), runId: runId + 1 });
  },
  finishRun: (lap) => {
    const { best } = get();
    const against = selectedGhost(get());
    const personalBest = !best || lap.lapTime < best.lapTime;
    const fastest = rivalGhosts[0].lapTime;
    if (personalBest) {
      localStorage.setItem(BEST_KEY, JSON.stringify(lap));
    }
    set({
      screen: "result",
      best: personalBest ? lap : best,
      result: {
        lap,
        against,
        personalBest,
        previousBest: best?.lapTime ?? null,
        rank: mockRank(Math.min(lap.lapTime, best?.lapTime ?? Infinity), fastest),
        previousRank: best ? mockRank(best.lapTime, fastest) : null,
      },
    });
  },
}));

export function selectedGhost(s: Pick<GameState, "ghostChoice" | "best">): Ghost {
  if (s.ghostChoice === "best" && s.best) return s.best;
  return rivalGhosts[typeof s.ghostChoice === "number" ? s.ghostChoice : 2];
}

export function selectedCar(carId: string) {
  return CARS.find((c) => c.id === carId) ?? CARS[0];
}
