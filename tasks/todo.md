# Ghostline prototype

Chain Drift is being reborn as Ghostline: a daily time-trial where you race
other players' ghosts. This is the frontend-only prototype, with mocks and no
wallet, in `packages/ghostline`.

## Done

- [x] New package `@ghostline/app` (React 19, Vite, react-three-fiber, zustand).
- [x] Screens from the design canvas: home (track of the day), pre-race (car,
      ghost, sectors), race HUD, result.
- [x] Arcade car physics at a fixed 120 Hz step; handbrake drift; off-road drag.
- [x] Lap clock with three sectors; ghost recorded at 20 Hz and interpolated.
- [x] Rival ghosts are bot laps driven through the same physics at load.
- [x] Live delta vs ghost by distance driven; minimap with car and ghost.
- [x] Personal best kept in `localStorage` and offered as a ghost.
- [x] Vitest: track length, bot laps finish, sectors sum, pace order, determinism.
- [x] `tsc -b`, `eslint`, `vite build` clean.

## Review

**Ghosts by distance, not time.** The delta compares when the ghost reached the
distance the player has driven, which is what a racer reads as "ahead/behind".

**Determinism first.** No randomness in physics, fixed step, so an input log
replays the same lap. That is the anti-cheat path for when laps pay out.

**Not done:** touch controls, sound, real handling tuning on a keyboard by a
person, the Archive/Cars/Leagues screens (shown in the nav, not built).
