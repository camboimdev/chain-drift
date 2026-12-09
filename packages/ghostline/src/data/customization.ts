/**
 * Car customisation: every option a build can carry, the catalogue shown in
 * the garage, and one preset per car-culture niche.
 *
 * Only `tuning` reaches the physics, and it is zero-sum by construction:
 * every gain on one side costs on the other. Everything else is looks.
 */

import type { CarSpec } from "../game/car";

export type Finish = "gloss" | "matte" | "metallic" | "pearl" | "satin" | "chrome";
export type Livery = "none" | "stripes" | "side" | "twoTone" | "mismatch" | "flames" | "retro";
export type FrontBumper = "oem" | "lip" | "splitter" | "rally";
export type Wing = "none" | "ducktail" | "gt" | "swan";
export type Fenders = "oem" | "flares" | "widebody";
export type Hood = "oem" | "vented" | "lightpod";
export type WheelStyle = "multispoke" | "fivespoke" | "deepdish" | "steelie" | "mesh" | "turbofan";
export type Tyre = "street" | "stretch" | "whiteletter" | "gravel";
export type Headlights = "clear" | "yellow" | "smoked";

export interface Build {
  paint: string;
  finish: Finish;
  accent: string;
  livery: Livery;
  number: string;
  windowTint: number; // 0..1
  frontBumper: FrontBumper;
  skirts: boolean;
  wing: Wing;
  fenders: Fenders;
  hood: Hood;
  canards: boolean;
  mudflaps: boolean;
  towHook: boolean;
  wheelStyle: WheelStyle;
  wheelColor: string;
  wheelSize: number; // inches, 15..20
  wheelWidth: number; // 0..1, narrow to wide
  tyre: Tyre;
  rideHeight: number; // -1 (slammed) .. 1 (lifted)
  camber: number; // degrees, 0..12
  headlights: Headlights;
  underglow: string | null;
  trail: string;
  plate: string;
  tuning: { balance: number; slide: number }; // each -1..1
}

export const PAINTS = [
  { id: "#F3F1EC", name: "Giz" },
  { id: "#111111", name: "Grafite" },
  { id: "#C42A20", name: "Vermelho pista" },
  { id: "#1F4E8C", name: "Azul rali" },
  { id: "#F2C230", name: "Amarelo táxi" },
  { id: "#7FA88B", name: "Verde sálvia" },
  { id: "#E8B4C0", name: "Rosa chiclete" },
  { id: "#8A8D91", name: "Prata nardo" },
  { id: "#5B2A86", name: "Roxo meia-noite" },
  { id: "#E4682B", name: "Laranja mola" },
  { id: "#2F6F6A", name: "Petróleo" },
  { id: "#C9B18A", name: "Areia" },
];

export const WHEEL_COLORS = [
  { id: "#B08D57", name: "Bronze" },
  { id: "#D9D9D9", name: "Prata" },
  { id: "#1A1A1A", name: "Preto" },
  { id: "#E0C25A", name: "Dourado" },
  { id: "#F3F1EC", name: "Branco" },
  { id: "#C42A20", name: "Vermelho" },
];

export const GLOWS = [
  { id: "#3DE0FF", name: "Ciano" },
  { id: "#B04DFF", name: "Roxo" },
  { id: "#3DFF8B", name: "Verde" },
  { id: "#FF3D8B", name: "Rosa" },
];

export const OPTIONS = {
  finish: [
    ["gloss", "Brilho"], ["matte", "Fosco"], ["metallic", "Metálico"],
    ["pearl", "Perolado"], ["satin", "Acetinado"], ["chrome", "Cromado"],
  ],
  livery: [
    ["none", "Lisa"], ["stripes", "Faixas duplas"], ["side", "Faixa lateral"], ["twoTone", "Duas cores"],
    ["retro", "Retrô de pista"], ["mismatch", "Peças trocadas"], ["flames", "Labaredas"],
  ],
  frontBumper: [["oem", "Original"], ["lip", "Lip"], ["splitter", "Splitter"], ["rally", "Rali"]],
  wing: [["none", "Sem asa"], ["ducktail", "Ducktail"], ["gt", "Asa GT"], ["swan", "Pescoço de cisne"]],
  fenders: [["oem", "Original"], ["flares", "Paralamas largos"], ["widebody", "Widebody"]],
  hood: [["oem", "Original"], ["vented", "Com saídas"], ["lightpod", "Faróis de rali"]],
  wheelStyle: [
    ["multispoke", "Multi-raio"], ["fivespoke", "5 raios"], ["deepdish", "Tala funda"],
    ["steelie", "Aço"], ["mesh", "Colmeia"], ["turbofan", "Turbofan"],
  ],
  tyre: [["street", "Rua"], ["stretch", "Esticado"], ["whiteletter", "Letra branca"], ["gravel", "Terra"]],
  headlights: [["clear", "Claro"], ["yellow", "Amarelo"], ["smoked", "Fumê"]],
} as const;

const BASE: Build = {
  paint: "#F3F1EC",
  finish: "gloss",
  accent: "#C42A20",
  livery: "side",
  number: "",
  windowTint: 0.3,
  frontBumper: "oem",
  skirts: false,
  wing: "none",
  fenders: "oem",
  hood: "oem",
  canards: false,
  mudflaps: false,
  towHook: false,
  wheelStyle: "fivespoke",
  wheelColor: "#1A1A1A",
  wheelSize: 17,
  wheelWidth: 0.4,
  tyre: "street",
  rideHeight: 0,
  camber: 1,
  headlights: "clear",
  underglow: null,
  trail: "#C42A20",
  plate: "GHOST",
  tuning: { balance: 0, slide: 0 },
};

export interface Niche {
  id: string;
  name: string;
  blurb: string;
  build: Partial<Build>;
}

/** One starting point per scene; players take it from there. */
export const NICHES: Niche[] = [
  {
    id: "timeattack",
    name: "Time Attack",
    blurb: "Aerodinâmica à mostra: splitter, canards e asa GT. Feito para volta rápida.",
    build: {
      paint: "#F3F1EC", accent: "#C42A20", livery: "retro", number: "7", frontBumper: "splitter", wing: "gt",
      canards: true, skirts: true, fenders: "flares", hood: "vented", wheelStyle: "mesh", wheelColor: "#B08D57",
      wheelSize: 18, wheelWidth: 0.7, rideHeight: -0.4, camber: 3, tyre: "street", trail: "#C42A20",
    },
  },
  {
    id: "stance",
    name: "Stance",
    blurb: "Rente ao chão, cambagem negativa, pneu esticado e tala funda. Estética acima de tudo.",
    build: {
      paint: "#E8B4C0", finish: "matte", livery: "none", frontBumper: "lip", wing: "ducktail", fenders: "oem",
      wheelStyle: "deepdish", wheelColor: "#D9D9D9", wheelSize: 19, wheelWidth: 1, tyre: "stretch",
      rideHeight: -1, camber: 11, windowTint: 0.6, trail: "#E8B4C0",
    },
  },
  {
    id: "rally",
    name: "Rally",
    blurb: "Suspensão alta, para-barros, faróis auxiliares no capô e roda dourada.",
    build: {
      paint: "#1F4E8C", accent: "#F2C230", livery: "stripes", number: "23", frontBumper: "rally", wing: "swan",
      hood: "lightpod", mudflaps: true, towHook: true, fenders: "flares", wheelStyle: "fivespoke",
      wheelColor: "#E0C25A", wheelSize: 15, wheelWidth: 0.5, tyre: "gravel", rideHeight: 1, camber: 0,
      headlights: "yellow", trail: "#F2C230",
    },
  },
  {
    id: "rebaixado",
    name: "Rebaixado",
    blurb: "Fixa no chão, roda cromada grande, insulfilm escuro e brilho de vitrine.",
    build: {
      paint: "#111111", finish: "gloss", livery: "none", frontBumper: "lip", skirts: true, wing: "none",
      wheelStyle: "multispoke", wheelColor: "#D9D9D9", wheelSize: 20, wheelWidth: 0.6, tyre: "street",
      rideHeight: -1, camber: 2, windowTint: 0.95, headlights: "smoked", trail: "#D9D9D9",
    },
  },
  {
    id: "drift",
    name: "Drift Missile",
    blurb: "Peças de cores diferentes, roda de aço, gancho de reboque. Feito para andar de lado.",
    build: {
      paint: "#8A8D91", accent: "#E4682B", livery: "mismatch", number: "", frontBumper: "oem", wing: "ducktail",
      towHook: true, wheelStyle: "steelie", wheelColor: "#1A1A1A", wheelSize: 15, wheelWidth: 0.6,
      tyre: "street", rideHeight: -0.5, camber: 5, tuning: { balance: 0, slide: 0.8 }, trail: "#E4682B",
    },
  },
  {
    id: "euro",
    name: "Euro limpo",
    blurb: "Original melhorado: lip discreto, metálico, roda multi-raio prata.",
    build: {
      paint: "#2F6F6A", finish: "metallic", livery: "none", frontBumper: "lip", skirts: true, wing: "none",
      wheelStyle: "multispoke", wheelColor: "#D9D9D9", wheelSize: 18, wheelWidth: 0.5, rideHeight: -0.3,
      camber: 1.5, windowTint: 0.4, trail: "#2F6F6A",
    },
  },
  {
    id: "retro",
    name: "Retrô de pista",
    blurb: "Pintura clássica de endurance, número no círculo, roda turbofan.",
    build: {
      paint: "#7FA88B", accent: "#E4682B", livery: "retro", number: "44", frontBumper: "splitter", wing: "ducktail",
      fenders: "flares", wheelStyle: "turbofan", wheelColor: "#F3F1EC", wheelSize: 16, wheelWidth: 0.6,
      tyre: "whiteletter", rideHeight: -0.3, camber: 1, headlights: "yellow", trail: "#E4682B",
    },
  },
  {
    id: "neon",
    name: "Neon 2000",
    blurb: "Neon embaixo, labaredas, cromado e widebody. A era dos filmes de racha.",
    build: {
      paint: "#5B2A86", finish: "pearl", accent: "#3DE0FF", livery: "flames", frontBumper: "splitter", wing: "gt",
      fenders: "widebody", skirts: true, wheelStyle: "multispoke", wheelColor: "#D9D9D9", wheelSize: 19,
      wheelWidth: 0.7, rideHeight: -0.6, camber: 2, underglow: "#3DE0FF", windowTint: 0.7, trail: "#3DE0FF",
    },
  },
];

export function defaultBuild(): Build {
  return structuredClone(BASE);
}

/** A niche preset applied over the base, so nothing from the last build leaks in. */
export function nicheBuild(n: Niche): Build {
  return { ...structuredClone(BASE), ...structuredClone(n.build) };
}

/**
 * Applies the tuning sliders to a car. Balance trades top speed for grip
 * (more wing: more grip, more drag); slide trades rear stability for
 * rotation. Bounds are small on purpose: a setup suits a driver, it never
 * makes a car outright faster.
 */
export function tunedSpec(spec: CarSpec, t: Build["tuning"]): CarSpec {
  const b = Math.max(-1, Math.min(1, t.balance));
  const s = Math.max(-1, Math.min(1, t.slide));
  return {
    ...spec,
    grip: spec.grip * (1 + 0.05 * b),
    drag: spec.drag * (1 + 0.3 * b),
    rearGrip: spec.rearGrip * (1 - 0.05 * s),
    handbrake: spec.handbrake * (1 + 0.25 * s),
    steer: spec.steer * (1 + 0.06 * s),
  };
}
