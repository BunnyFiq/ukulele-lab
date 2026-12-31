import test from 'node:test';
import assert from 'node:assert/strict';
import { fretsFor, openStrings } from '../src/audio/chords.js';
import { QUALITIES, midiToFreq } from '../src/audio/music.js';
import { renderPluck } from '../src/audio/pluck.js';
import { StrumDetector } from '../src/motion/StrumDetector.js';
import { DEFAULTS } from '../src/settings.js';

test('every chord shape has exactly the right notes and is reachable', () => {
  for (const [q, { intervals }] of Object.entries(QUALITIES)) for (let r = 0; r < 12; r++) {
    const f = fretsFor(r, q);
    assert.ok(f, `${r} ${q}`);
    const got = [...new Set(f.map((x, i) => (openStrings('high')[i] + x) % 12))].sort((a, b) => a - b);
    const want = intervals.map((i) => (r + i) % 12).sort((a, b) => a - b);
    if (`${r}${q}` === '5dom7') want.splice(want.indexOf(0), 1); // the standard F7 (2310) leaves out the fifth
    assert.deepEqual(got, want, `${r} ${q} ${f.join('')}`);
    const down = f.filter((x) => x);
    assert.ok(Math.max(...down) - Math.min(...down) <= 3, `${r} ${q} stretch`);
  }
});

test('strings are in tune (within 4 cents)', () => {
  const sr = 48000;
  for (const midi of [55, 60, 64, 67, 69, 76, 84, 91]) for (const tone of [0, 0.5, 1]) {
    const f = midiToFreq(midi);
    const d = renderPluck(f, sr, { tone });
    const at = 4800, n = 19200;
    const mag = (hz) => {
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
        re += w * d[at + i] * Math.cos((2 * Math.PI * hz * i) / sr);
        im += w * d[at + i] * Math.sin((2 * Math.PI * hz * i) / sr);
      }
      return Math.hypot(re, im);
    };
    let best = 0, bestC = 0;
    for (let c = -30; c <= 30; c++) {
      const m = mag(f * 2 ** (c / 1200));
      if (m > best) [best, bestC] = [m, c];
    }
    assert.ok(Math.abs(bestC) <= 4, `midi ${midi} tone ${tone}: ${bestC} cents`);
  }
});

const run = (level, seconds, hz = 60) => {
  const hits = [];
  const d = new StrumDetector({ ...DEFAULTS }, (v, dir) => hits.push({ v, dir }));
  for (let i = 0; i < seconds * hz; i++) d.push(level(i / hz), (i * 1000) / hz);
  return hits;
};

test('holding still or swaying gently does not strum', () => {
  assert.equal(run((t) => 0.4 + 0.3 * Math.sin(t * 40), 5).length, 0);
  assert.equal(run((t) => 2.5 * Math.abs(Math.sin(t * 4)), 5).length, 0);
});

test('one flick (speed up, then brake) gives one strum', () => {
  const flick = (t) => (t > 0.5 && t < 0.62 ? 14 * Math.abs(Math.sin(((t - 0.5) / 0.06) * Math.PI)) : 0.2);
  assert.equal(run(flick, 2).length, 1);
});

test('steady strumming gives one strum per stroke, alternating down and up', () => {
  for (const perSec of [1.7, 2, 3, 3.4, 4.5, 5]) {
    const hits = run((t) => 15 * Math.abs(Math.sin(Math.PI * perSec * t)) + 0.3, 6);
    assert.ok(Math.abs(hits.length - perSec * 6) <= 1, `${perSec}/s gave ${hits.length}`);
    hits.forEach((h, i) => assert.equal(h.dir, i % 2 ? 'up' : 'down'));
  }
});

test('strumming with wrist rotation and sensor noise still counts once per stroke', () => {
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 1.6;
  for (const perSec of [1.7, 3.4]) {
    const w = Math.PI * perSec;
    const hits = run((t) => 14 * Math.abs(Math.sin(w * t)) + 0.5 * 3 * Math.abs(Math.cos(w * t)) + noise(), 6);
    assert.ok(Math.abs(hits.length - perSec * 6) <= 1, `${perSec}/s gave ${hits.length}`);
  }
});

test('harder flicks are louder', () => {
  const flick = (a) => run((t) => (t > 0.5 && t < 0.6 ? a * Math.sin(((t - 0.5) / 0.1) * Math.PI) : 0), 1)[0].v;
  assert.ok(flick(6) < flick(12) && flick(12) < flick(20));
});
