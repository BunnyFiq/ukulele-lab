// Four strings to swipe across. Each finger plucks every string it crosses.

import { STRING_NAMES } from '../audio/chords.js';

export class StrumPad {
  constructor(root, onPluck) {
    this.root = root;
    this.onPluck = onPluck;
    this.pointers = new Map(); // pointerId -> { y, t }
    root.innerHTML =
      STRING_NAMES.map((n) => `<div class="string"><b>${n}</b><i></i><small></small></div>`).join('');
    this.strings = [...root.querySelectorAll('.string')];
    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const y = this._pos(e);
      this.pointers.set(e.pointerId, { y, t: performance.now() });
      const i = Math.round(y);
      if (Math.abs(y - i) < 0.28) this._hit(i, 0.65); // tapped right on a string
    });
    root.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const y = this._pos(e);
      const now = performance.now();
      const speed = Math.abs(y - p.y) / Math.max(4, now - p.t); // strings per ms
      const velocity = Math.min(1, 0.4 + speed * 14);
      const lo = Math.min(p.y, y);
      const hi = Math.max(p.y, y);
      const crossed = [0, 1, 2, 3].filter((i) => i > lo && i <= hi);
      if (y < p.y) crossed.reverse();
      crossed.forEach((i, k) => this._hit(i, velocity, k * 0.008));
      this.pointers.set(e.pointerId, { y, t: now });
    });
    const end = (e) => this.pointers.delete(e.pointerId);
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Position in string units: 0 = middle of the G row … 3 = middle of the A row. */
  _pos(e) {
    const a = this.strings[0].getBoundingClientRect();
    const b = this.strings[3].getBoundingClientRect();
    const y0 = a.top + a.height / 2;
    return ((e.clientY - y0) / (b.top + b.height / 2 - y0)) * 3;
  }

  _hit(i, velocity, delay = 0) {
    if (i < 0 || i > 3) return;
    this.onPluck(i, velocity, delay);
    this.flash(i, velocity);
  }

  flash(i, velocity = 0.8) {
    this.strings[i].querySelector('i').animate(
      [0, 1, -0.8, 0.6, -0.4, 0.2, 0].map((k) => ({ transform: `translateY(${k * 5 * velocity}px)` })),
      { duration: 320 },
    );
  }

  setNotes(names) {
    this.strings.forEach((el, i) => (el.querySelector('small').textContent = names[i] ?? ''));
  }
}
