# Ghostline

A daily time-trial prototype: one new track a day, and you race the ghosts of
other players' best laps. Frontend only. There is no wallet, server or chain:
every rival, ranking and league number comes from `src/data/mock.ts`.

```
pnpm install
pnpm ghostline        # http://localhost:5173
pnpm --filter @ghostline/app test
```

Controls: W A S D or arrows, Space for the handbrake, R to restart, Esc to leave.
A standard gamepad works too (RT throttle, LT brake, A handbrake).

## How it fits together

| Path | Role |
| --- | --- |
| `src/game/track.ts` | Closed spline centreline, progress and off-road lookup |
| `src/game/car.ts` | Arcade car physics, fixed 120 Hz step, deterministic |
| `src/game/lap.ts` | Lap clock, sector splits, ghost recording and playback |
| `src/game/bot.ts` | Line-following driver that produces the rival ghosts |
| `src/game/World.tsx` | Three.js track, scenery and car models |
| `src/screens/*` | Home, pre-race, race (HUD) and result screens |
| `src/state/game.ts` | Screen flow, picks, best lap (kept in `localStorage`) |

The rivals are not drawn paths. They are laps driven at load time by the bot
through the same physics as the player, so their sector times and the live
delta are real.

Determinism is deliberate: the same inputs always produce the same lap. When
laps are worth something, a server can re-run a submitted input log and check
the time instead of trusting the browser.
