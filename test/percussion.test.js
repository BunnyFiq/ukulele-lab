import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTS, renderHit } from '../src/percussion/hits.js';
import { ICONS } from '../src/percussion/icons.js';

test('every instrument renders a clean, distinct sound', () => {
  const centres = {};
  for (const { id } of INSTRUMENTS) {
    assert.ok(ICONS[id], `${id} icon`);
    for (const back of [false, true]) for (const sr of [44100, 48000]) {
      const d = renderHit(id, sr, { back });
      const peak = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      assert.ok(d.every(Number.isFinite) && peak > 0.3 && peak <= 1, `${id} peak ${peak}`);
      assert.ok(Math.abs(d.at(-1)) < 0.001, `${id} ends silently`);
      const at = d.findIndex((x) => Math.abs(x) > peak * 0.5) / sr;
      assert.ok(at < 0.035, `${id} starts at ${at}`);
    }
    const d = renderHit(id, 48000);
    let z = 0;
    for (let i = 1; i < 4800; i++) if (d[i - 1] < 0 !== d[i] < 0) z++;
    centres[id] = z * 5; // rough pitch in Hz
  }
  assert.ok(centres.kick < centres.woodblock && centres.woodblock < centres.shaker, JSON.stringify(centres));
  assert.ok(centres.kick < 400 && centres.hihat > 5000, JSON.stringify(centres));
});

test('the tambourine is jingles, not a thud', () => {
  const sr = 48000;
  for (let seed = 1; seed <= 3; seed++) for (const back of [false, true]) {
    const d = renderHit('tambourine', sr, { back, seed });
    const a = 1 - Math.exp((-2 * Math.PI * 1500) / sr);
    const lp = [0, 0, 0, 0];
    let low = 0, all = 0, late = 0;
    d.forEach((x, i) => { let y = x; for (let k = 0; k < 4; k++) y = lp[k] += a * (y - lp[k]); low += y * y; all += x * x; if (i > sr * 0.09) late += x * x; });
    assert.ok(low / all < 0.005, `low end ${low / all}`);
    assert.ok(late / all > 0.12, `rattle after the hit ${late / all}`);
  }
});
