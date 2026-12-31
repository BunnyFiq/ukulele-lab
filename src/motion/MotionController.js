// Sensor access, permission handling and motion level for strum detection.
//
// Per devicemotion event (~60 Hz):
//   level = |acceleration without gravity| + rotationWeight × |rotationRate| / 100
// If the browser gives no gravity-free value, gravity is estimated and subtracted instead.

import { vlen, vsub } from './filters.js';

export const PERM = {
  IDLE: 'idle',
  REQUESTING: 'requesting',
  LISTENING: 'listening',
  ACTIVE: 'active',
  DENIED: 'denied',
  UNAVAILABLE: 'unavailable',
  INSECURE: 'insecure',
  NO_DATA: 'no-data',
};

const NO_DATA_TIMEOUT = 2500;

export class MotionController {
  constructor(settings) {
    this.settings = settings;
    this.permission = PERM.IDLE;
    this.message = 'Tap Start to enable motion sensors.';
    this.gravityEst = null;
    this.accel = 0;
    this.rotMag = 0;
    this.level = 0;
    this.eventRate = 0;
    this.onChange = null;
    this.onSample = null; // (level, timeMs) for every sensor event
    this._gotData = false;
    this._count = 0;
    this._rateT = performance.now();
    this._lastT = null;
    this._onMotion = this._onMotion.bind(this);
  }

  get active() {
    return this.permission === PERM.ACTIVE;
  }

  _set(permission, message) {
    this.permission = permission;
    this.message = message;
    this.onChange?.();
  }

  /**
   * Call synchronously inside a click/tap handler. On iOS 13+ Safari, requestPermission()
   * only works when invoked directly from a user gesture, so it is started
   * before any `await`.
   */
  requestPermission() {
    if (!window.isSecureContext) {
      this._set(PERM.INSECURE, 'Motion sensors need a secure page (https:// or localhost). Run `npm run dev` and open the https:// address.');
      return Promise.resolve(this.permission);
    }
    if (typeof window.DeviceMotionEvent === 'undefined') {
      this._set(PERM.UNAVAILABLE, 'This browser has no motion-sensor API. Swipe the strings or use Tap mode.');
      return Promise.resolve(this.permission);
    }
    if (this.permission === PERM.ACTIVE || this.permission === PERM.LISTENING) return Promise.resolve(this.permission);

    this._set(PERM.REQUESTING, 'Requesting motion-sensor permission…');
    const needsMotion = typeof DeviceMotionEvent.requestPermission === 'function';
    const motionReq = needsMotion ? DeviceMotionEvent.requestPermission() : Promise.resolve('granted');

    return motionReq
      .then((m) => {
        if (m !== 'granted') {
          this._set(PERM.DENIED, 'Motion access was denied. iOS: close the tab, reopen the page and tap “Allow” (or clear it in Settings › Apps › Safari › Advanced › Website Data). Android/Chrome: Site settings › Motion sensors › Allow.');
        } else {
          this._attach();
        }
        return this.permission;
      })
      .catch((err) => {
        this._set(PERM.DENIED, `Motion permission failed: ${err?.message || err}. Make sure you tapped the button directly.`);
        return this.permission;
      });
  }

  _attach() {
    window.addEventListener('devicemotion', this._onMotion);
    this._set(PERM.LISTENING, 'Waiting for sensor data…');
    setTimeout(() => {
      if (!this._gotData) {
        this._set(PERM.NO_DATA, 'No motion data received (desktop browser or sensors disabled). Swipe the strings or use Tap mode, or open this page on a phone.');
      }
    }, NO_DATA_TIMEOUT);
  }

  _onMotion(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    const now = performance.now();
    const dt = this._lastT == null ? 1 / 60 : Math.min(0.2, (now - this._lastT) / 1000);
    this._lastT = now;

    if (!this._gotData) {
      this._gotData = true;
      this._set(PERM.ACTIVE, 'Motion sensors live.');
    }
    this._count++;
    if (now - this._rateT >= 1000) {
      this.eventRate = (this._count * 1000) / (now - this._rateT);
      this._count = 0;
      this._rateT = now;
    }

    const raw = { x: g.x, y: g.y, z: g.z };
    this.gravityEst ??= { ...raw };
    const k = 1 - Math.exp(-dt / 0.5);
    for (const axis of ['x', 'y', 'z']) this.gravityEst[axis] += (raw[axis] - this.gravityEst[axis]) * k;

    const a = e.acceleration;
    this.accel = a && a.x != null ? vlen(a) : vlen(vsub(raw, this.gravityEst));
    const r = e.rotationRate;
    this.rotMag = r && r.alpha != null ? Math.hypot(r.alpha, r.beta, r.gamma) : 0;
    this.level = this.accel + (this.settings.rotationWeight * this.rotMag) / 100;
    this.onSample?.(this.level, now);
  }
}
