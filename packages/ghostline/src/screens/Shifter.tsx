import { useEffect, useRef, useState } from "react";
import type { Gear } from "../game/car";
import { onLeverShortcut, setLever } from "../game/input";
import { COLUMNS, GATE_LABELS, NEUTRAL_KNOB, gearAt, gearName, knobFor, moveKnob, releaseKnob, type Knob } from "../game/shifter";

const COL_PX = 46;
const HALF_PX = 70;
const PAD_X = 31;
const MID_Y = 104;
const WIDTH = PAD_X * 2 + COL_PX * (COLUMNS - 1);
const HEIGHT = MID_Y * 2;
/** Mouse pixels per knob pixel: a lever is heavier than the pointer. */
const FEEL = 1.15;
/** How far the knob gets into a gate the box refuses: the synchro stops it. */
const BLOCKED = 0.5;

const px = (k: Knob) => ({ x: PAD_X + k.x * COL_PX, y: MID_Y + k.y * HALF_PX });

/**
 * The gear lever, on the right of the race screen. Grab it anywhere on the
 * panel and drag it through the H. The knob only moves along the gate, stays
 * in gear when let go, and springs back to the middle in neutral. Pushing it
 * into a gear without the clutch grinds and the knob stops short.
 */
export function Shifter({ engaged, grinding }: { engaged: Gear; grinding: boolean }) {
  const [knob, setKnob] = useState<Knob>(NEUTRAL_KNOB);
  const live = useRef(knob);
  const dragging = useRef(false);

  useEffect(() => setLever(0), []);
  // Keyboard shortcuts move the knob too, so the lever always shows the gear.
  useEffect(
    () =>
      onLeverShortcut((gear) => {
        const k = knobFor(gear);
        live.current = k;
        setKnob(k);
      }),
    [],
  );

  const update = (k: Knob) => {
    live.current = k;
    setKnob(k);
    setLever(gearAt(k));
  };

  const onDown = (e: React.PointerEvent) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    update(moveKnob(live.current, e.movementX / (COL_PX * FEEL), e.movementY / (HALF_PX * FEEL)));
  };
  const onUp = (e: React.PointerEvent) => {
    dragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    update(releaseKnob(live.current));
  };

  const wanted = gearAt(knob);
  const refused = grinding && wanted !== 0;
  const shown = refused ? { ...knob, y: Math.sign(knob.y) * BLOCKED } : knob;
  const k = px(shown);
  const rail = MID_Y;

  return (
    <div
      className={`shifter ${refused ? "grinding" : ""}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="slider"
      aria-label="Câmbio"
      aria-valuetext={gearName(engaged)}
    >
      <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        <line x1={PAD_X} y1={rail} x2={PAD_X + COL_PX * (COLUMNS - 1)} y2={rail} className="gate" />
        {GATE_LABELS.map((g) => {
          const end = px({ x: g.x, y: g.y });
          return (
            <g key={g.gear}>
              <line x1={end.x} y1={rail} x2={end.x} y2={end.y} className="gate" />
              <text
                x={end.x}
                y={end.y + (g.y < 0 ? -12 : 22)}
                textAnchor="middle"
                className={`gate-label ${engaged === g.gear ? "on" : ""}`}
              >
                {gearName(g.gear)}
              </text>
            </g>
          );
        })}
        <line x1={WIDTH / 2} y1={HEIGHT + 30} x2={k.x} y2={k.y} className="stick" />
        <circle cx={k.x} cy={k.y} r={15} className="knob" />
        <text x={k.x} y={k.y + 4} textAnchor="middle" className="knob-label">
          {gearName(engaged)}
        </text>
      </svg>
      <div className="hud-label shifter-hint">{refused ? "ARRANHANDO · SHIFT = EMBREAGEM" : "ARRASTE OU SHIFT + 1-6, R, 0"}</div>
    </div>
  );
}
