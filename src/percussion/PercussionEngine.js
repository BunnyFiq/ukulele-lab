// Plays the synthesized hits, plus a metronome click.

import { INSTRUMENTS, renderHit } from './hits.js';

const TAKES = 3; // slightly different versions of each hit, so repeats don't sound robotic

export class PercussionEngine {
  constructor(settings) {
    this.s = settings;
    this.ctx = null;
    this.takes = new Map(); // 'shaker-down' -> AudioBuffer[]
    this.n = 0;
    this.timer = 0;
    this.beats = []; // scheduled clicks still to be shown: { beat, time }
  }

  /** Must be called from a tap. */
  init() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API is not supported in this browser.');
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.master = ctx.createGain();
    this.applyVolume();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.1;
    this.master.connect(comp).connect(ctx.destination);
    if (ctx.state !== 'running') ctx.resume();
    for (const { id } of INSTRUMENTS) for (const back of [false, true]) this._render(id, back, 1);
    this.grains = Array.from({ length: 6 }, (_, k) => this._buffer('jingle', { seed: k + 1 }));
    // The extra takes can wait, so Start feels instant.
    let k = 1;
    const more = () => {
      if (++k > TAKES) return;
      for (const { id } of INSTRUMENTS) for (const back of [false, true]) this._render(id, back, k);
      setTimeout(more, 60);
    };
    setTimeout(more, 200);
  }

  _buffer(id, opts) {
    const data = renderHit(id, this.ctx.sampleRate, opts);
    const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
    b.getChannelData(0).set(data);
    return b;
  }

  _render(id, back, seed) {
    const key = `${id}-${back ? 'up' : 'down'}`;
    if (!this.takes.has(key)) this.takes.set(key, []);
    this.takes.get(key).push(this._buffer(id, { back, seed }));
  }

  /** Loose jingles that follow the movement itself. Call for every motion sample while held. */
  jingle(level) {
    if (!this.ctx || level < 1.2 || Math.random() > level / 14) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.grains[Math.floor(Math.random() * this.grains.length)];
    src.playbackRate.value = 0.92 + 0.16 * Math.random();
    const g = this.ctx.createGain();
    g.gain.value = Math.min(0.32, 0.05 + level * 0.018) * (0.6 + 0.4 * Math.random());
    src.connect(g).connect(this.master);
    src.onended = () => g.disconnect();
    src.start();
  }

  hit(id, velocity = 0.75, direction = 'down') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    const list = this.takes.get(`${id}-${direction}`);
    src.buffer = list[this.n++ % list.length];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const metal = id === 'tambourine' || id === 'triangle' || id === 'hihat';
    lp.frequency.value = (metal ? 9000 : 2500) + (metal ? 9000 : 15000) * velocity; // harder = brighter
    const g = ctx.createGain();
    g.gain.value = (0.12 + 0.88 * velocity ** 1.5) * (direction === 'up' ? 0.8 : 1);
    src.connect(lp).connect(g).connect(this.master);
    src.onended = () => g.disconnect();
    src.start();
  }

  applyVolume() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.s.muted ? 0 : this.s.volume, this.ctx.currentTime, 0.02);
  }

  get beating() { return !!this.timer; }

  startBeat() {
    if (!this.ctx || this.timer) return;
    let beat = 0;
    let next = this.ctx.currentTime + 0.1;
    const tick = () => {
      // If the timer was held up, carry on from now instead of rushing to catch up.
      if (next < this.ctx.currentTime) next = this.ctx.currentTime + 0.05;
      while (next < this.ctx.currentTime + 0.15) {
        this._click(next, beat === 0);
        this.beats.push({ beat, time: next });
        next += 60 / this.s.bpm;
        beat = (beat + 1) % 4;
      }
    };
    tick();
    this.timer = setInterval(tick, 40);
  }

  stopBeat() {
    clearInterval(this.timer);
    this.timer = 0;
    this.beats = [];
  }

  /** The beat (0-3) that has just sounded, or null. */
  takeBeat() {
    let b = null;
    while (this.beats.length && this.beats[0].time <= this.ctx.currentTime) b = this.beats.shift().beat;
    return b;
  }

  _click(t, accent) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = accent ? 1568 : 1047;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35 * this.s.clickLevel + 0.0001, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.06);
  }
}
