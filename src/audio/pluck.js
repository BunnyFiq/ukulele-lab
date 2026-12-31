// Karplus–Strong plucked nylon string. Pure function (no Web Audio), so it can be tested in Node.

/**
 * @param {number} freq Hz
 * @param {number} sr sample rate
 * @param {{ sustain?: number, tone?: number }} opts sustain = seconds to fade by 60 dB, tone = 0 (soft) … 1 (bright)
 */
export function renderPluck(freq, sr, { sustain = 1.8, tone = 0.5 } = {}) {
  const t60 = sustain * Math.pow(262 / freq, 0.35); // high notes die sooner
  const out = new Float32Array(Math.ceil(sr * Math.min(5, t60 * 1.1)));
  const damp = 0.42 - 0.3 * tone; // weight of the averaging filter in the loop
  const gain = Math.pow(10, -3 / (freq * t60));

  // Loop delay = N + allpass fraction + filter delay = one period.
  const w = (2 * Math.PI * freq) / sr;
  const filterDelay = Math.atan2(damp * Math.sin(w), 1 - damp + damp * Math.cos(w)) / w;
  const total = sr / freq - filterDelay;
  let N = Math.floor(total);
  let frac = total - N;
  if (frac < 0.3) { N -= 1; frac += 1; }
  const ap = Math.sin(((1 - frac) * w) / 2) / Math.sin(((1 + frac) * w) / 2);

  // Excitation: soft noise burst (fingertip), shaped by where the string is plucked.
  const ex = new Float32Array(N);
  const soft = 0.72 - 0.45 * tone;
  let lp = 0;
  let lp2 = 0;
  for (let pass = 0; pass < 2; pass++) {
    let seed = 12345 + Math.round(freq * 10); // same note, same timbre
    for (let i = 0; i < N; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      lp += (1 - soft) * ((seed / 0x3fffffff) - 1 - lp);
      lp2 += (1 - soft) * (lp - lp2);
      ex[i] = lp2;
    }
  }
  const pos = Math.max(1, Math.round(N * 0.23));
  const line = new Float32Array(N);
  let mean = 0;
  for (let i = 0; i < N; i++) {
    line[i] = ex[i] - 0.85 * ex[(i - pos + N) % N];
    mean += line[i] / N;
  }
  for (let i = 0; i < N; i++) line[i] -= mean;

  let p = 0, prev = 0, apX = 0, apY = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const x = line[p];
    out[i] = x;
    const f = gain * ((1 - damp) * x + damp * prev);
    prev = x;
    const y = ap * f + apX - ap * apY;
    apX = f;
    apY = y;
    line[p] = y;
    if (++p === N) p = 0;
    const a = Math.abs(x);
    if (a > peak) peak = a;
  }
  const attack = Math.round(sr * 0.0015);
  const tail = Math.round(sr * 0.05);
  const scale = peak ? 0.9 / peak : 0;
  for (let i = 0; i < out.length; i++) {
    out[i] *= scale * Math.min(1, i / attack, (out.length - i) / tail);
  }
  return out;
}
