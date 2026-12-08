/**
 * Engine and tyre sound, synthesised with Web Audio so nothing is downloaded.
 * The engine is two detuned oscillators through a low-pass filter whose pitch
 * follows the rpm; the tyres are filtered noise whose level follows the slide.
 */

export interface CarAudio {
  update(rpm: number, throttle: number, skid: number): void;
  setMuted(muted: boolean): void;
  stop(): void;
}

export function createCarAudio(): CarAudio | null {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.22;
  master.connect(ctx.destination);

  const engineGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 4;
  engineGain.connect(master);
  filter.connect(engineGain);
  const low = ctx.createOscillator();
  low.type = "sawtooth";
  const high = ctx.createOscillator();
  high.type = "square";
  const highGain = ctx.createGain();
  highGain.gain.value = 0.25;
  low.connect(filter);
  high.connect(highGain).connect(filter);
  low.start();
  high.start();

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  // Decorative noise only: it never touches the simulation.
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const squeal = ctx.createBufferSource();
  squeal.buffer = noise;
  squeal.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1100;
  band.Q.value = 6;
  const squealGain = ctx.createGain();
  squealGain.gain.value = 0;
  squeal.connect(band).connect(squealGain).connect(master);
  squeal.start();

  let muted = false;
  return {
    update(rpm, throttle, skid) {
      if (ctx.state === "suspended") void ctx.resume();
      const t = ctx.currentTime;
      // Four cylinders fire twice per revolution.
      const f = rpm / 30;
      low.frequency.setTargetAtTime(f, t, 0.03);
      high.frequency.setTargetAtTime(f * 2.01, t, 0.03);
      filter.frequency.setTargetAtTime(300 + throttle * 1800 + rpm * 0.12, t, 0.05);
      engineGain.gain.setTargetAtTime(0.25 + throttle * 0.5, t, 0.05);
      band.frequency.setTargetAtTime(900 + skid * 500, t, 0.05);
      squealGain.gain.setTargetAtTime(skid * skid * 0.9, t, 0.04);
    },
    setMuted(m) {
      muted = m;
      master.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.05);
    },
    stop() {
      void ctx.close();
    },
  };
}
