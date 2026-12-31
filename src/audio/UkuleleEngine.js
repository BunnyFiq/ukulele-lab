// Web Audio ukulele. No samples: every string is synthesized.
//
//   plucked string buffer -> velocity low-pass -> voice gain -> wooden body EQ -> master -> limiter -> speakers

import { midiToFreq } from './music.js';
import { renderPluck } from './pluck.js';

const LOOKAHEAD = 0.004;

export class UkuleleEngine {
  constructor({ volume = 0.8, muted = false, tone = 0.5, sustain = 1.8, spread = 14 } = {}) {
    Object.assign(this, { volume, muted, tone, sustain, spread });
    this.ctx = null;
    this.buffers = new Map(); // midi -> AudioBuffer
    this.voices = new Map(); // slot (string number or 'n60') -> { src, gain, midi }
    this._levelBuf = null;
  }

  get ready() { return !!this.ctx; }
  get state() { return this.ctx ? this.ctx.state : 'not started'; }

  /** Must be called from a tap: creates or resumes the AudioContext. */
  init() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API is not supported in this browser.');
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const eq = (type, frequency, Q, gain) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = Q;
      f.gain.value = gain;
      return f;
    };
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.42;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -8;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    // A small body: nothing below ~170 Hz, air resonance near 330 Hz, top-plate resonance near 720 Hz.
    this.bus
      .connect(eq('highpass', 170, 0.7, 0))
      .connect(eq('peaking', 330, 1.4, 4))
      .connect(eq('peaking', 720, 1.6, 3))
      .connect(eq('highshelf', 5200, 0.7, -5))
      .connect(this.master)
      .connect(comp)
      .connect(ctx.destination);
    comp.connect(this.analyser);
    if (ctx.state !== 'running') ctx.resume();
    // iOS unlock: play one silent sample inside the tap.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
  }

  _buffer(midi) {
    let b = this.buffers.get(midi);
    if (!b) {
      const data = renderPluck(midiToFreq(midi), this.ctx.sampleRate, { sustain: this.sustain, tone: this.tone });
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.getChannelData(0).set(data);
      this.buffers.set(midi, b);
    }
    return b;
  }

  /** Render notes ahead of time so the first strum isn't late. */
  prepare(notes) {
    if (this.ctx) notes.forEach((n) => this._buffer(n));
  }

  /** Pluck one string. A slot can only ring once, so a new pluck stops the old note, like a real string. */
  pluck(slot, midi, velocity = 0.8, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const buffer = this._buffer(midi);
    const t = ctx.currentTime + LOOKAHEAD + delay;
    const v = Math.min(1, Math.max(0.05, velocity));
    this._stop(slot, t);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.value = 1200 + 7500 * v; // harder = brighter
    const gain = ctx.createGain();
    gain.gain.value = 0.12 + 0.88 * Math.pow(v, 1.4);
    src.connect(lp).connect(gain).connect(this.bus);
    src.start(t);
    const voice = { src, gain, midi };
    this.voices.set(slot, voice);
    src.onended = () => {
      gain.disconnect();
      if (this.voices.get(slot) === voice) this.voices.delete(slot);
    };
  }

  _stop(slot, t, tau = 0.006) {
    const v = this.voices.get(slot);
    if (!v) return;
    v.gain.gain.setTargetAtTime(0, t, tau);
    v.src.stop(t + tau * 8);
    this.voices.delete(slot);
  }

  /** notes = [G, C, E, A] MIDI notes. Down strum runs G→A, up strum runs A→G. */
  strum(notes, velocity = 0.8, direction = 'down') {
    const order = direction === 'up' ? [3, 2, 1, 0] : [0, 1, 2, 3];
    const gap = (this.spread / 1000) * (1.3 - 0.6 * velocity); // harder strums are quicker
    order.forEach((s, i) => {
      const v = velocity * (direction === 'up' ? 0.88 - i * 0.05 : 1) * (0.95 + Math.random() * 0.1);
      this.pluck(s, notes[s], v, i * gap);
    });
  }

  stopAll() {
    if (!this.ctx) return;
    for (const slot of [...this.voices.keys()]) this._stop(slot, this.ctx.currentTime, 0.03);
  }

  setVolume(v) { this.volume = v; this._master(); }
  setMuted(m) { this.muted = m; this._master(); }
  _master() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }
  setTone(v) { this.tone = v; this.buffers.clear(); }
  setSustain(v) { this.sustain = v; this.buffers.clear(); }
  setSpread(v) { this.spread = v; }

  activeNotes() { return [...this.voices.values()].map((v) => v.midi).sort((a, b) => a - b); }

  /** Output level in dBFS (for telemetry). */
  levelDb() {
    if (!this.analyser) return -Infinity;
    this._levelBuf ??= new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(this._levelBuf);
    let sum = 0;
    for (const s of this._levelBuf) sum += s * s;
    return sum > 0 ? 10 * Math.log10(sum / this._levelBuf.length) : -Infinity;
  }
}
