import { useMemo } from "react";
import { track } from "../state/game";
import { ACCENT, INK } from "../theme";

const PAD = 40;

/** The track drawn as a line, optionally with the car and ghost on it. */
export function TrackLine({
  car,
  ghost,
  sectors = false,
  stroke = 10,
  label = "Traçado da pista",
}: {
  car?: { x: number; z: number };
  ghost?: { x: number; z: number };
  sectors?: boolean;
  stroke?: number;
  label?: string;
}) {
  const { d, box } = useMemo(() => {
    const xs = track.samples.map((p) => p.x);
    const zs = track.samples.map((p) => p.z);
    const minX = Math.min(...xs) - PAD;
    const minZ = Math.min(...zs) - PAD;
    const w = Math.max(...xs) + PAD - minX;
    const h = Math.max(...zs) + PAD - minZ;
    const pts = track.samples.filter((_, i) => i % 8 === 0);
    const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join(" ") + " Z";
    return { d: path, box: `${minX} ${minZ} ${w} ${h}` };
  }, []);

  const start = track.samples[0];
  const marks = track.sectorStarts.map((i) => track.samples[i]);

  return (
    <svg role="img" aria-label={label} viewBox={box} className="trackline">
      <path d={d} fill="none" stroke={INK} strokeWidth={stroke} strokeLinejoin="round" />
      <circle cx={start.x} cy={start.z} r={stroke * 1.4} fill={INK} />
      {sectors && marks.map((m, i) => <circle key={i} cx={m.x} cy={m.z} r={stroke * 1.3} fill={ACCENT} />)}
      {ghost && <circle cx={ghost.x} cy={ghost.z} r={stroke * 1.8} fill="none" stroke={ACCENT} strokeWidth={stroke * 0.7} />}
      {car && <circle cx={car.x} cy={car.z} r={stroke * 1.9} fill={INK} stroke="#F3F1EC" strokeWidth={stroke * 0.5} />}
    </svg>
  );
}
