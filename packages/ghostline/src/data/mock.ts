/**
 * Everything a backend would serve, mocked. Nothing here is fetched.
 */

import type { CarSpec } from "../game/car";
import type { TrackDef } from "../game/track";

/** Points traced from the track drawing in the design, scaled to metres. */
const OUTLINE: [number, number][] = [
  [80, 250], [60, 170], [110, 110], [190, 100], [290, 70], [380, 70], [470, 55], [560, 75],
  [615, 130], [620, 210], [560, 265], [470, 255], [380, 225], [300, 250], [200, 290], [120, 285],
];

export const TRACK_OF_THE_DAY: TrackDef = {
  id: 214,
  name: "Serra do Cipó",
  points: OUTLINE.map(([x, y]) => ({ x: (x - 350) * 1.5, z: (y - 170) * 1.5 })),
  halfWidth: 8,
};

export const TRACK_FACTS = { closesIn: "06:12:40", turns: 11, climb: "180 m" };

export const CARS: CarSpec[] = [
  { id: "mira", name: "Mira GT", mass: 1250, power: 250000, grip: 1.12, rearGrip: 1.1, frontWeight: 0.52, steer: 0.56, handbrake: 0.45, drag: 0.9 },
  { id: "sora", name: "Sora R", mass: 1160, power: 215000, grip: 1.2, rearGrip: 1.14, frontWeight: 0.55, steer: 0.52, handbrake: 0.5, drag: 0.92 },
  { id: "ondo", name: "Ondo 4", mass: 1340, power: 295000, grip: 1.06, rearGrip: 1.06, frontWeight: 0.5, steer: 0.6, handbrake: 0.4, drag: 0.86 },
];

/** Bar lengths on the car card, derived from the spec so they cannot drift. */
export function carBars(c: CarSpec) {
  const topSpeed = Math.cbrt(c.power / c.drag);
  return [
    { label: "Potência", value: c.power / 320000 },
    { label: "Vel. final", value: topSpeed / 75 },
    { label: "Aderência", value: c.grip / 1.3 },
    { label: "Drift", value: Math.min(1, Math.max(0.05, (1.2 - c.rearGrip) * 3 + (0.6 - c.handbrake) * 1.5)) },
  ];
}

/** Mock rivals: each is a bot lap at a given pace, driven at startup. */
export const RIVALS = [
  { name: "mira.vx", note: "nº 1 do dia", pace: 1.0 },
  { name: "seu amigo davi", note: "amigo", pace: 0.93 },
  { name: "fantasma logo à frente", note: "perto do seu tempo", pace: 0.87 },
];

export const PLAYER = { name: "você", streakDays: 12, league: "Liga de inverno", leagueDaysLeft: 23 };

export const FIELD_SIZE = 18930;

/**
 * Rank of a lap time in a mock field. Times are spread around the fastest
 * rival so the number reacts to how the player actually drove.
 */
export function mockRank(lapTime: number, bestRival: number): number {
  const gap = Math.max(0, lapTime - bestRival);
  const share = 1 - Math.exp(-gap / 6);
  return Math.max(1, Math.round(share * FIELD_SIZE));
}

const NEIGHBOURS = ["lua.drift", "p.ramos", "kenta_88", "ana.b", "rafa_gt", "mo.lap"];

/** Leaderboard rows around a given rank. */
export function neighbourRows(rank: number, lapTime: number) {
  return [-2, -1, 0, 1, 2]
    .map((k, i) => ({
      rank: rank + k,
      name: k === 0 ? PLAYER.name : NEIGHBOURS[i],
      time: lapTime + k * 0.011,
      you: k === 0,
    }))
    .filter((r) => r.rank >= 1);
}
