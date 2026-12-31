// Turns the motion level (m/s²) into single strums.
// A strum fires at the peak of a flick (or shortly after it starts), then waits until the movement
// has dipped and the minimum gap has passed, so one flick gives one strum.

import { clamp } from './filters.js';

export const FULL_SCALE = 16; // m/s² above the threshold that equals the loudest strum at 1× sensitivity
const MAX_WAIT = 40; // ms to wait for the peak
const RISE = 1.5; // m/s² of new movement needed after a dip
const PHRASE_GAP = 700; // ms of rest after which the next strum is a down strum again

export const fullLevel = (s) => s.threshold + FULL_SCALE / Math.max(0.05, s.sensitivity);

export class StrumDetector {
  constructor(settings, onStrum) {
    this.s = settings;
    this.onStrum = onStrum;
    this.reset();
  }

  reset() {
    this.armed = true;
    this.peak = 0;
    this.startT = null;
    this.lastT = -Infinity;
    this.low = 0;
    this.direction = 'up';
  }

  push(level, now) {
    if (this.startT != null) {
      const falling = level < this.peak;
      this.peak = Math.max(this.peak, level);
      if (falling || now - this.startT >= MAX_WAIT) this._fire(now);
      return;
    }
    if (!this.armed) {
      // Re-arm after a clear dip relative to the last flick (whose real peak may come after it fired).
      this.peak = Math.max(this.peak, level);
      if (level >= Math.max(this.s.threshold * 0.7, this.peak * 0.55)) return;
      this.armed = true;
      this.low = level;
    }
    this.low = Math.min(this.low, level);
    // Must be rising again: the tail of the last flick is not a new strum.
    if (level >= this.s.threshold && level >= this.low + RISE && now - this.lastT >= this.s.minGap) {
      this.startT = now;
      this.peak = level;
    }
  }

  _fire(now) {
    const velocity = 0.25 + 0.75 * clamp(((this.peak - this.s.threshold) * this.s.sensitivity) / FULL_SCALE);
    this.direction = now - this.lastT > PHRASE_GAP || this.direction === 'up' ? 'down' : 'up';
    this.lastT = now;
    this.startT = null;
    this.armed = false;
    this.onStrum(velocity, this.direction);
  }
}
