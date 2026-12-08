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
  { id: "mira", name: "Mira GT", engine: 13, vmax: 62, grip: 7, driftGrip: 1.4, turn: 1.9 },
  { id: "sora", name: "Sora R", engine: 15, vmax: 58, grip: 9, driftGrip: 2.2, turn: 1.7 },
  { id: "ondo", name: "Ondo 4", engine: 11, vmax: 66, grip: 6, driftGrip: 1.1, turn: 2.0 },
];

/** Bar lengths on the car card, derived from the spec so they cannot drift. */
export function carBars(c: CarSpec) {
  return [
    { label: "Aceleração", value: c.engine / 16 },
    { label: "Vel. final", value: c.vmax / 72 },
    { label: "Aderência", value: c.grip / 10 },
    { label: "Drift", value: 1 - c.driftGrip / 2.6 },
  ];
}

/** Mock rivals: each is a bot lap at a given pace, driven at startup. */
export const RIVALS = [
  { name: "mira.vx", note: "nº 1 do dia", pace: 1.06 },
  { name: "seu amigo davi", note: "amigo", pace: 0.97 },
  { name: "fantasma logo à frente", note: "perto do seu tempo", pace: 0.92 },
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
