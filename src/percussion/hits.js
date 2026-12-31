// Percussion sounds, synthesized as plain sample arrays (no recordings, testable in Node).

const TAU = Math.PI * 2;

function noiseGen(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 1073741823.5 - 1);
}
/** Two-pole band-pass filter. */
function band(sr, freq, q) {
  const w = (TAU * Math.min(freq, sr * 0.45)) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha, a1 = -2 * Math.cos(w), a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (alpha * (x - x2) - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}
const decay = (t, tau) => Math.exp(-t / tau);

// Each recipe returns { length (s), fn(t) }. back = the return stroke of a shake.
const RECIPES = {
  shaker(sr, n, back) {
    const f = band(sr, back ? 6200 : 7400, 1.1);
    const rise = back ? 0.022 : 0.03;
    return { length: 0.2, fn: (t) => f(n()) * (t < rise ? (t / rise) ** 2 : decay(t - rise, back ? 0.022 : 0.032)) };
  },
  tambourine(sr, n, back) {
    const bands = [5200, 7900, 10400].map((x) => band(sr, x * (back ? 0.96 : 1), 9));
    const slap = band(sr, 420, 1.5);
    return { length: 0.5, fn: (t) => {
      const x = n();
      // Jingles land a moment apart.
      const jingle = decay(t, 0.05) + (t > 0.018 ? 0.7 * decay(t - 0.018, 0.09) : 0);
      return bands.reduce((s, b) => s + b(x), 0) * jingle + 0.7 * slap(x) * decay(t, 0.018);
    } };
  },
  clap(sr, n) {
    const f = band(sr, 1250, 1.3);
    const bursts = [0, 0.011, 0.023];
    return { length: 0.32, fn: (t) => {
      let e = 0;
      for (const b of bursts) if (t >= b) e = Math.max(e, decay(t - b, b === 0.023 ? 0.055 : 0.005));
      return f(n()) * e;
    } };
  },
  woodblock() {
    return { length: 0.16, fn: (t) => (Math.sin(TAU * 910 * t) + 0.55 * Math.sin(TAU * 1385 * t)) * decay(t, 0.02) };
  },
  kick(sr, n) {
    const click = band(sr, 2600, 0.8);
    let ph = 0;
    return { length: 0.45, fn: (t) => {
      ph += (TAU * (52 + 110 * decay(t, 0.028))) / sr;
      return Math.tanh(1.8 * Math.sin(ph) * decay(t, 0.12)) + 0.5 * click(n()) * decay(t, 0.006);
    } };
  },
  snare(sr, n) {
    const f = band(sr, 3200, 0.6);
    return { length: 0.3, fn: (t) =>
      1.3 * f(n()) * decay(t, 0.065) + 0.55 * (Math.sin(TAU * 188 * t) + 0.6 * Math.sin(TAU * 331 * t)) * decay(t, 0.045) };
  },
  hihat(sr, n) {
    const f = band(sr, 9500, 1);
    return { length: 0.12, fn: (t) => f(n()) * decay(t, 0.02) };
  },
  triangle(sr, n, back) {
    const parts = [[1, 1, 0.55], [2.41, 0.6, 0.4], [3.86, 0.45, 0.28], [5.13, 0.25, 0.18]];
    const base = back ? 1705 : 1720;
    return { length: 1.6, fn: (t) => parts.reduce((s, [m, g, tau]) => s + g * Math.sin(TAU * base * m * t) * decay(t, tau), 0) };
  },
};

/** Relative loudness, so the set sounds balanced. */
const LEVEL = { shaker: 0.6, tambourine: 0.65, clap: 0.8, woodblock: 0.7, kick: 1, snare: 0.8, hihat: 0.5, triangle: 0.4 };

export const INSTRUMENTS = [
  { id: 'shaker', label: 'Shaker' },
  { id: 'tambourine', label: 'Tambourine' },
  { id: 'clap', label: 'Clap' },
  { id: 'woodblock', label: 'Woodblock' },
  { id: 'kick', label: 'Kick drum' },
  { id: 'snare', label: 'Snare' },
  { id: 'hihat', label: 'Hi-hat' },
  { id: 'triangle', label: 'Triangle' },
];

export function renderHit(id, sr, { back = false, seed = 1 } = {}) {
  const { length, fn } = RECIPES[id](sr, noiseGen(1000 + seed * 7919), back);
  const out = new Float32Array(Math.round(length * sr));
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = fn(i / sr);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const fade = Math.round(sr * 0.012);
  const on = Math.round(sr * 0.0006);
  for (let i = 0; i < out.length; i++) out[i] *= (LEVEL[id] / peak) * Math.min(1, i / on, (out.length - 1 - i) / fade);
  return out;
}
