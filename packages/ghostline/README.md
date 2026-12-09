# Ghostline

A daily time-trial prototype: one new track a day, and you race the ghosts of
other players' best laps. Frontend only. There is no wallet, server or chain:
every rival, ranking and league number comes from `src/data/mock.ts`.

```
pnpm install
pnpm ghostline        # http://localhost:5173
pnpm --filter @ghostline/app test
```

Controls: W throttle, S brake, A D steer, Shift clutch, Space handbrake, E
starts a stalled engine (clutch in or neutral), M toggles sound, R restarts,
Esc leaves. The gear lever sits on the right of the race screen as a 3D lever
standing out of the HUD: grab it with the mouse and drag it through the H. The
gate is forgiving (the hand need not follow the slot, diagonal sweeps work) and
the lever sways on a spring, overshoots a quick flick and knocks into gear. Or hold Shift and press 1-6 for a gear,
R for reverse and 0 for neutral (Shift is the clutch, so these are clutched shifts). A gamepad can drive (RT throttle, LT
brake, A handbrake); the clutch and lever stay on Shift and the mouse.

## How it fits together

| Path | Role |
| --- | --- |
| `src/game/track.ts` | Closed spline centreline (evenly resampled) with road heights, progress and off-road lookup |
| `src/game/terrain.ts` | One height function for road and ground, shared by physics and rendering |
| `src/game/car.ts` | Tyre-model car physics, fixed 120 Hz step, deterministic |
| `src/game/shifter.ts` | H-pattern gate for the mouse lever: a free hand and the knob it drags through the gate |
| `src/game/SkidMarks.tsx` | Ring buffer of rubber marks laid by sliding tyres |
| `src/game/audio.ts` | Synthesised engine note and tyre squeal (Web Audio) |
| `src/game/lap.ts` | Lap clock, sector splits, ghost recording and playback |
| `src/game/bot.ts` | Line-following driver that produces the rival ghosts |
| `src/game/World.tsx` | Highway surface and markings, guardrails, bridge barriers, studs, start sign, studio lighting |
| `src/game/Roadside.tsx` | Warning and speed signs, chevron boards, kilometre posts, utility poles and wires |
| `src/game/roadGeometry.ts` | Strips and profiles along the centreline, bend radii, sample runs |
| `src/game/Landscape.tsx` | Terrain mesh, river, campo rupestre scenery, sky and horizon ridges |
| `src/game/carShape.ts` | Silhouette numbers for each car: plan, shoulder line, sections, cabin |
| `src/game/carGeometry.ts` | Lofted body and cabin, decal skins, turned tyres and rims, kit shapes |
| `src/game/carArt.ts` | Paint art and lights on canvases, including the Ghostline signature line |
| `src/game/CarModel.tsx` | Assembles a car from its shape and build; steers, spins and rides on motion |
| `src/game/suspension.ts` | Steering wheels, wheel spin and body pitch, roll and heave on springs |
| `src/data/customization.ts` | Every customisation option, the eight niche presets, tuning |
| `src/screens/*` | Home, garage, pre-race, race (HUD) and result screens |
| `src/state/game.ts` | Screen flow, picks, best lap (kept in `localStorage`) |

The rivals are not drawn paths. They are laps driven at load time by the bot
through the same physics as the player, so their sector times and the live
delta are real.

Determinism is deliberate: the same inputs always produce the same lap. When
laps are worth something, a server can re-run a submitted input log and check
the time instead of trusting the browser.

## Track of the day: Serra do Cipó

About 2.3 km on top of a plateau, 18 m between the lowest and highest point.
In order: the start straight, a fast kink and a long sweeper down to the
river, a bridge at the lowest point, four esses climbing to a tight hairpin
at the top (yellow chevron boards), a blind crest, then the descent and a long
loop back to the line. It is dressed as a two-lane country highway:
paved shoulders, a yellow centre line that turns double solid near bends,
guardrails, road signs and a line of utility poles. Around it the ground falls away into a valley, so the
ridges on the horizon stay in view. The scenery is the local campo rupestre:
tilted quartzite outcrops, golden grass, cerrado trees, canela-de-ema and a
gallery forest along the river.

Road and ground come from one height function (`terrain.ts`), so the car
sits on exactly what is drawn. Slopes act on the car: uphill slows it,
downhill pushes it, and a parked car rolls down a grade.

## Physics

The car is a rear-wheel-drive bicycle model with a real drivetrain:

- The engine is a spinning mass with a torque curve, idle governor, rev
  limiter and internal friction. It drives the rear wheels through a clutch
  and a six-speed box (plus reverse).
- The clutch is locked or slipping. Let it out at idle in gear and the engine
  stalls; rev it and feed it in to pull away. The box refuses a gear without
  the clutch down (the lever grinds and stops short), and reverse only goes in
  when nearly stopped.
- The rear wheels spin on their own. Their grip comes from combined slip:
  how much faster or slower the tyre turns than the road, plus its slip angle.
  A little wheelspin still corners; a lot of it, or a locked wheel, gives up
  the side grip and the rear steps out.
- The handbrake is a lever that clamps the rear wheels. Pull it with the
  clutch in to start a drift; with the clutch out it drags the engine down.
- The front axle follows a Pacejka-style slip curve. At speed the steering
  stops near the front tyres' best angle, so a full key press turns hard
  without washing out; steering into a slide opens the full lock.
- Weight moves forward under braking and back under power. ABS and a 70/30
  brake bias keep straight-line braking stable. Grass has about 60% of the grip.

`src/game/car.test.ts` pins the behaviour: launch and top speed through the
gears, refused gears, stalling and restarting, a slipped-clutch pull-away, a
planted full-lock corner at 110 km/h, power oversteer in second, a handbrake
drift caught with countersteer, and a handbrake that locks the rear and stalls.

The rival bots drive the same physics and work the clutch and lever with the
same rules (`Gearbox` in `src/game/bot.ts`).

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
