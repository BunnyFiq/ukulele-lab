// Percussion Lab: hold an instrument (touch) + shake the phone (motion) = a hit.

import '../styles.css';
import { INSTRUMENTS } from './hits.js';
import { ICONS } from './icons.js';
import { PercussionEngine } from './PercussionEngine.js';
import { MotionController, PERM } from '../motion/MotionController.js';
import { StrumDetector, fullLevel } from '../motion/StrumDetector.js';
import { clamp } from '../motion/filters.js';
import { Keyboard } from '../ui/Keyboard.js';
import { SettingsPanel } from '../ui/SettingsPanel.js';
import { haptic } from '../ui/haptics.js';

const $ = (id) => document.getElementById(id);
const STORE = 'percussion-lab-settings-v1';
const DEFAULTS = {
  mode: 'shake', // 'shake' | 'tap'
  volume: 0.85, muted: false,
  bpm: 102, clickLevel: 0.6,
  threshold: 4, sensitivity: 1, minGap: 130, rotationWeight: 0.5,
  haptics: true,
};
const settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(STORE) || '{}'));
} catch { /* private mode etc. */ }
let saveTimer = 0;
const persist = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ }
  }, 250);
};

const engine = new PercussionEngine(settings);
const motion = new MotionController(settings);
let started = false;
let meter = 0;
let last = '–';

// ---------------------------------------------------------------- playing --------

function play(items, velocity, direction = 'down') {
  if (!started || !items.length) return;
  for (const it of items) {
    engine.hit(it.id, velocity, direction);
    keyboard.els.get(it.id)?.animate(
      [{ filter: 'brightness(1.7)' }, { filter: 'brightness(1)' }], { duration: 180 },
    );
  }
  meter = velocity;
  last = `${Math.round(velocity * 100)}%`;
  if (settings.haptics) haptic(8);
}

const HINTS = [...'12345678'];
const keyboard = new Keyboard($('keys'), {
  onPress(item) {
    if (settings.mode === 'tap') play([item], 0.8);
  },
  onRelease() {},
});
keyboard.render(
  INSTRUMENTS.map((it, i) => ({ ...it, art: ICONS[it.id], className: `perc perc-${it.id}`, hint: HINTS[i] })),
  'percussion',
);

const detector = new StrumDetector(settings, (velocity, direction) => play(keyboard.heldItems(), velocity, direction));
motion.onSample = (level, now) => {
  if (started && settings.mode === 'shake' && !$('settingsDialog').open) detector.push(level, now);
};

// ---------------------------------------------------------------- controls -------

const modeButtons = [...$('modeSeg').querySelectorAll('button')];
function paint() {
  for (const b of modeButtons) {
    const on = b.dataset.value === settings.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  $('muteBtn').classList.toggle('muted', settings.muted);
  $('muteBtn').setAttribute('aria-pressed', String(settings.muted));
  $('bpmVal').textContent = settings.bpm;
  $('beatBtn').setAttribute('aria-pressed', String(engine.beating));
  $('beatBtn').textContent = engine.beating ? 'Stop beat' : 'Play beat';
  updateStatus();
}
modeButtons.forEach((b) => b.addEventListener('click', () => {
  settings.mode = b.dataset.value;
  detector.reset();
  persist();
  paint();
}));

const pct = (v) => `${Math.round(v * 100)}%`;
const panel = new SettingsPanel($('settingsBody'), settings, [
  { section: 'Shaking', items: [
    { key: 'threshold', type: 'range', label: 'Hit trigger', min: 1, max: 15, step: 0.5, fmt: (v) => `${v.toFixed(1)} m/s²`, help: 'How hard a shake must be to make a sound. Raise it if it plays by accident.' },
    { key: 'sensitivity', type: 'range', label: 'Loudness sensitivity', min: 0.3, max: 3, step: 0.05, fmt: (v) => `${v.toFixed(2)}×`, help: 'Lower it if every hit is already at full volume.' },
    { key: 'minGap', type: 'range', label: 'Shortest gap between hits', min: 80, max: 400, step: 10, fmt: (v) => `${v} ms`, help: 'Raise it if one shake plays twice.' },
    { key: 'rotationWeight', type: 'range', label: 'Wrist rotation weight', min: 0, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  ] },
  { section: 'Sound', items: [
    { key: 'volume', type: 'range', label: 'Master volume', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'clickLevel', type: 'range', label: 'Beat click volume', min: 0, max: 1, step: 0.05, fmt: pct, help: 'At 0% only the lights show the beat.' },
  ] },
  { section: 'Feedback', items: [{ key: 'haptics', type: 'toggle', label: 'Vibration', help: 'Android only. iPhone browsers don’t support it.' }] },
], (key, value) => {
  settings[key] = value;
  engine.applyVolume();
  persist();
});

const toggleMute = () => {
  settings.muted = !settings.muted;
  engine.applyVolume();
  persist();
  paint();
};
const setBpm = (v) => {
  settings.bpm = clamp(v, 50, 200);
  persist();
  paint();
};
const toggleBeat = () => {
  if (!started) return;
  engine.beating ? engine.stopBeat() : engine.startBeat();
  document.querySelectorAll('#beatDots i').forEach((d) => d.classList.remove('on'));
  paint();
};
$('muteBtn').addEventListener('click', toggleMute);
$('bpmDown').addEventListener('click', () => setBpm(settings.bpm - 2));
$('bpmUp').addEventListener('click', () => setBpm(settings.bpm + 2));
$('beatBtn').addEventListener('click', toggleBeat);
$('settingsBtn').addEventListener('click', () => $('settingsDialog').showModal());
$('settingsDialog').addEventListener('click', (e) => e.target === $('settingsDialog') && $('settingsDialog').close());
$('settingsDialog').addEventListener('close', () => detector.reset());
$('resetBtn').addEventListener('click', () => {
  Object.assign(settings, DEFAULTS, { mode: settings.mode });
  engine.applyVolume();
  panel.syncAll();
  persist();
  paint();
});

// ---------------------------------------------------------------- start / status --

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
}
$('startBtn').addEventListener('click', async () => {
  // Both calls must happen synchronously inside the tap for iOS.
  const perm = motion.requestPermission();
  try {
    engine.init();
    engine.ready?.catch(() => toast('The tambourine recording didn’t load. Check your connection and refresh the page.'));
  } catch (err) { toast(err.message); }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
  started = true;
  $('startOverlay').hidden = true;
  keepAwake();
  await perm;
  paint();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (started) { engine.init(); keepAwake(); }
  } else {
    keyboard.releaseAll();
    engine.stopBeat();
    paint();
  }
});
window.addEventListener('blur', () => keyboard.releaseAll());

const SENSOR = {
  [PERM.IDLE]: 'Off', [PERM.REQUESTING]: 'Asking', [PERM.LISTENING]: 'Waiting', [PERM.ACTIVE]: 'Live',
  [PERM.DENIED]: 'Blocked', [PERM.UNAVAILABLE]: 'No sensors', [PERM.INSECURE]: 'Needs HTTPS', [PERM.NO_DATA]: 'No data',
};
function updateStatus() {
  $('sensorChip').dataset.state = motion.permission;
  $('sensorLabel').textContent = SENSOR[motion.permission];
  $('statusLine').textContent = !started ? 'Tap Start to begin.'
    : settings.mode === 'tap' ? 'Tap an instrument to play it.'
    : motion.active ? 'Hold an instrument and shake the phone. Hold two to play both.'
    : [PERM.REQUESTING, PERM.LISTENING].includes(motion.permission) ? 'Waiting for the motion sensors…'
    : 'No motion sensors here. Switch to Tap, or open this on a phone.';
}
motion.onChange = updateStatus;
$('sensorChip').addEventListener('click', () => {
  toast(motion.message);
  if (started && [PERM.IDLE, PERM.DENIED, PERM.NO_DATA].includes(motion.permission)) motion.requestPermission();
});

let toastTimer = 0;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 5000);
}

// ---------------------------------------------------------------- computer keyboard

const down = new Map();
window.addEventListener('keydown', (e) => {
  if (!started || e.repeat || e.metaKey || e.ctrlKey || e.altKey || $('settingsDialog').open) return;
  if (e.code === 'Space') { e.preventDefault(); return play(keyboard.heldItems(), 0.8); }
  const k = e.key.toLowerCase();
  if (k === 'm') return toggleMute();
  if (k === 'b') return toggleBeat();
  const id = INSTRUMENTS[HINTS.indexOf(k)]?.id;
  if (id) { down.set(k, id); keyboard.press(id); }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (down.has(k)) { keyboard.release(down.get(k)); down.delete(k); }
});

// ---------------------------------------------------------------- display --------

const dots = [...document.querySelectorAll('#beatDots i')];
let lastT = performance.now();
function frame(now) {
  meter *= Math.exp(-Math.min(0.1, (now - lastT) / 1000) / 0.25);
  lastT = now;
  const level = motion.active ? motion.level : 0;
  const full = fullLevel(settings);
  $('motionFill').style.transform = `scaleX(${clamp(level / full)})`;
  $('motionFill').classList.toggle('over', level > settings.threshold);
  $('thresholdTick').style.left = `${(settings.threshold / full) * 100}%`;
  $('motionVal').textContent = level.toFixed(1);
  $('strumFill').style.transform = `scaleX(${meter})`;
  $('strumVal').textContent = last;
  $('app').style.setProperty('--air', meter.toFixed(3));
  if (engine.beating) {
    const b = engine.takeBeat();
    if (b != null) dots.forEach((d, i) => d.classList.toggle('on', i === b));
  }
  requestAnimationFrame(frame);
}
paint();
requestAnimationFrame(frame);

window.percussionLab = { engine, motion, detector, settings, keyboard };
