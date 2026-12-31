// Ukulele fingering: turns a chord spec into fret numbers on G-C-E-A strings.

import { QUALITIES, chordName, pcName } from './music.js';

export const STRING_NAMES = ['G', 'C', 'E', 'A'];
const OPEN = { high: [67, 60, 64, 69], low: [55, 60, 64, 69] };
export const openStrings = (tuning) => OPEN[tuning] ?? OPEN.high;

// Standard beginner shapes, indexed by root pitch class (C, C♯, D …).
const SHAPES = {
  maj: ['0003', '1114', '2220', '0331', '1402', '2010', '3121', '0232', '5343', '2100', '3211', '4322'],
  min: ['0333', '1104', '2210', '3321', '0432', '1013', '2120', '0231', '4342', '2000', '3111', '4222'],
  dom7: ['0001', '1112', '2223', '3334', '1202', '2310', '3424', '0212', '1323', '0100', '1211', '2322'],
};

const mod12 = (n) => ((n % 12) + 12) % 12;
const cache = new Map();

/** Four fret numbers [G, C, E, A]. Uses the standard shape, or searches for the easiest one. */
export function fretsFor(root, quality) {
  const r = mod12(root);
  const std = SHAPES[quality]?.[r];
  if (std) return [...std].map(Number);
  const id = `${r}-${quality}`;
  if (!cache.has(id)) cache.set(id, search(r, quality));
  return cache.get(id);
}

function search(root, quality) {
  const tones = (QUALITIES[quality] ?? QUALITIES.maj).intervals.map((i) => mod12(root + i));
  const options = OPEN.high.map((open) => {
    const list = [];
    for (let f = 0; f <= 9; f++) if (tones.includes(mod12(open + f))) list.push(f);
    return list;
  });
  let best = null;
  let bestCost = Infinity;
  for (const g of options[0]) for (const c of options[1]) for (const e of options[2]) for (const a of options[3]) {
    const frets = [g, c, e, a];
    if (new Set(frets.map((f, i) => mod12(OPEN.high[i] + f))).size !== tones.length) continue;
    const down = frets.filter((f) => f > 0);
    const span = down.length ? Math.max(...down) - Math.min(...down) : 0;
    if (span > 3) continue;
    const cost = Math.max(...frets) * 2 + span * 1.5 + down.length;
    if (cost < bestCost) [best, bestCost] = [frets, cost];
  }
  return best;
}

/** Playable chord button. notes[i] is the MIDI note of string i. A slash bass is shown but not played. */
export function makeUkeChord(spec, index, { capo = 0, tuning = 'high' } = {}) {
  const frets = fretsFor(spec.root, spec.quality);
  return {
    id: `chord-${index}-${spec.root}-${spec.quality}-${spec.bass ?? ''}`,
    name: chordName(spec),
    quality: spec.quality,
    frets,
    tones: QUALITIES[spec.quality].intervals.map((i) => pcName(spec.root + i, spec.flats)).join(' '),
    notes: openStrings(tuning).map((open, i) => open + frets[i] + capo),
  };
}

/** Small chord diagram (vertical strings G C E A, dots = fingers, rings = open strings). */
export function chordDiagram(frets) {
  const max = Math.max(...frets);
  const first = max > 4 ? Math.min(...frets.filter((f) => f > 0)) : 1;
  const x = (s) => 8 + s * 10;
  const y = (f) => 10 + f * 9;
  let s = '';
  for (let i = 0; i < 4; i++) s += `<path d="M${x(i)} ${y(0)}V${y(4)}"/>`;
  for (let f = 0; f <= 4; f++) s += `<path d="M${x(0)} ${y(f)}H${x(3)}"${f === 0 && first === 1 ? ' stroke-width="3"' : ''}/>`;
  frets.forEach((f, i) => {
    s += f === 0
      ? `<circle cx="${x(i)}" cy="5" r="2.2" fill="none"/>`
      : `<circle cx="${x(i)}" cy="${y(f - first + 0.5)}" r="3.6" fill="currentColor" stroke="none"/>`;
  });
  if (first > 1) s += `<text x="0" y="${y(0.8)}" font-size="8" fill="currentColor" stroke="none">${first}</text>`;
  return `<svg class="diagram" viewBox="0 0 46 49" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">${s}</svg>`;
}
