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
| `src/game/World.tsx` | Three.js track, scenery and studio lighting |
| `src/game/CarModel.tsx` | Car built from simple solids, driven entirely by a build |
| `src/data/customization.ts` | Every customisation option, the eight niche presets, tuning |
| `src/screens/*` | Home, garage, pre-race, race (HUD) and result screens |
| `src/state/game.ts` | Screen flow, picks, best lap (kept in `localStorage`) |

The rivals are not drawn paths. They are laps driven at load time by the bot
through the same physics as the player, so their sector times and the live
delta are real.

Determinism is deliberate: the same inputs always produce the same lap. When
laps are worth something, a server can re-run a submitted input log and check
the time instead of trusting the browser.

## Garage

Eight niche presets (Time Attack, Stance, Rally, Rebaixado, Drift Missile,
Euro limpo, Retrô de pista, Neon 2000) are starting points; every part can then
be changed on its own: bumper, fenders, hood, wing, skirts, canards, mud flaps,
tow hook, wheel design, colour, diameter and width, tyre, ride height, camber,
paint colour and finish, livery, race number, window tint, headlights,
underglow, plate and the colour others see your ghost in.

Looks never change lap time. Only the two tuning sliders reach the physics, and
each trades one thing for another; a test checks that no setup moves a bot lap
by more than 5%.
