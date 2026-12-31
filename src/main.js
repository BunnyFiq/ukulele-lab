// App wiring: connects touch UI, motion sensing, strum detection and the audio engine.

import './styles.css';
import { UkuleleEngine } from './audio/UkuleleEngine.js';
import { chordDiagram, makeUkeChord } from './audio/chords.js';
import { KEY_IDS, SCALES, buildScale, keyChords, keyLabel, keyName, noteName, pcName, useFlats } from './audio/music.js';
import { MotionController, PERM } from './motion/MotionController.js';
import { StrumDetector, fullLevel } from './motion/StrumDetector.js';
import { clamp } from './motion/filters.js';
import { Keyboard } from './ui/Keyboard.js';
import { StrumPad } from './ui/StrumPad.js';
import { Telemetry } from './ui/Telemetry.js';
import { SettingsPanel } from './ui/SettingsPanel.js';
import { ChordEditor } from './ui/ChordEditor.js';
import { KeyPicker } from './ui/KeyPicker.js';
import { haptic, hapticsSupported } from './ui/haptics.js';
import { DEFAULTS, loadSettings, saveSettings } from './settings.js';

const $ = (id) => document.getElementById(id);

const settings = loadSettings();
const engine = new UkuleleEngine(settings);
const motion = new MotionController(settings);
let started = false;
let chords = []; // chord buttons on screen
let current = null; // the chord being fretted
let meter = 0; // last strum strength, fades for the display
let lastStrum = '–';
let saveTimer = 0;

const persist = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveSettings(settings), 250);
};
const buzz = (p) => settings.haptics && haptic(p);

// ---------------------------------------------------------------- playing --------

function strum(velocity = 0.75, direction = 'down') {
  if (!started) return false;
  if (settings.playMode === 'chords') {
    if (!current) return false; // Shake mode: no chord is being held
    engine.strum(current.notes, velocity, direction);
    for (let i = 0; i < 4; i++) pad.flash(i, velocity);
  } else {
    // Notes mode: a flick plucks the held notes again.
    const held = keyboard.heldItems();
    if (!held.length) return false;
    held.forEach((it) => engine.pluck(it.id, it.notes[0], velocity));
  }
  meter = velocity;
  lastStrum = `${direction === 'down' ? '↓' : '↑'} ${Math.round(velocity * 100)}%`;
  return true;
}

const pad = new StrumPad($('strumPad'), (string, velocity, delay) => {
  if (!started || !current) return;
  engine.pluck(string, current.notes[string], velocity, delay);
  meter = Math.max(meter, velocity);
  buzz(5);
});

const detector = new StrumDetector(settings, (velocity, direction) => {
  if (strum(velocity, direction)) buzz(6);
});
const dialogOpen = () => !!document.querySelector('dialog[open]');
motion.onSample = (level, now) => {
  if (started && settings.strumMode === 'shake' && !dialogOpen()) detector.push(level, now);
};

// ---------------------------------------------------------------- keys -----------

const CAPO_MAX = 7;
const NOTE_HINTS = [..."qwertyuiop[]asdfghjkl;'"];
const CHORD_HINTS = [...'1234567890-='];
const hintMap = new Map(); // keyboard key -> item id

const keyboard = new Keyboard($('keys'), {
  onPress(item) {
    if (settings.playMode === 'notes') {
      engine.pluck(item.id, item.notes[0], 0.75);
      meter = 0.75;
    } else {
      updateChord(item.id);
      if (settings.strumMode === 'tap') strum(0.75, 'down');
    }
    buzz(8);
  },
  onRelease() {
    // Strings keep ringing, but in Shake mode the next strum needs a held chord.
    if (settings.playMode === 'chords') updateChord();
  },
});

/** Shake mode: the chord is whichever one is held (newest finger wins). Tap mode: the last one touched. */
function updateChord(id) {
  const find = (x) => chords.find((c) => c.id === x);
  if (settings.strumMode === 'shake') current = find(keyboard.heldItems().at(-1)?.id) ?? null;
  else current = find(id) ?? (chords.includes(current) ? current : chords[0]) ?? null;
  keyboard.select(settings.strumMode === 'tap' ? current?.id : null);
  const flats = useFlats(settings.key, settings.scale);
  pad.setNotes(current ? current.notes.map((n) => noteName(n, flats)) : []);
}

function buildKeys() {
  hintMap.clear();
  const flats = useFlats(settings.key, settings.scale);
  const notesMode = settings.playMode === 'notes';
  $('strumPad').hidden = notesMode;
  $('editBtn').hidden = notesMode;
  let items;
  if (notesMode) {
    items = buildScale(settings.key, settings.scale).map(({ midi, degree, accidental }, i) => ({
      id: `n${i}`,
      label: pcName(midi, flats),
      sub: noteName(midi + settings.capo, flats),
      aria: noteName(midi, flats),
      className: [degree === 0 ? 'tonic' : '', accidental ? 'accidental' : ''].join(' '),
      hint: NOTE_HINTS[i],
      notes: [midi + settings.capo],
    }));
    keyboard.render(items, items.length > 13 ? 'notes many' : 'notes');
  } else {
    const custom = settings.chordSource === 'custom';
    const specs = custom ? settings.customChords : keyChords(settings.key, settings.scale);
    const at = chords.indexOf(current);
    chords = specs.map((spec, i) => makeUkeChord(spec, i, settings));
    items = chords.map((c, i) => ({
      id: c.id,
      label: c.name,
      art: chordDiagram(c.frets),
      aria: `${c.name} chord, frets ${c.frets.join(' ')}`,
      className: `chord q-${c.quality}`,
      hint: CHORD_HINTS[i],
    }));
    keyboard.render(items, items.length > 9 ? 'chords many' : 'chords');
    updateChord(chords[Math.max(0, at)]?.id);
  }
  items.forEach((it) => it.hint && hintMap.set(it.hint, it.id));
  $('keyBtnLabel').textContent = keyName(settings.key, settings.scale);
  $('capoVal').textContent = settings.capo;
  $('capoDown').disabled = settings.capo <= 0;
  $('capoUp').disabled = settings.capo >= CAPO_MAX;
  prepareSound();
}

function prepareSound() {
  const notes = settings.playMode === 'notes'
    ? buildScale(settings.key, settings.scale).map((n) => n.midi + settings.capo)
    : chords.flatMap((c) => c.notes);
  engine.prepare(notes);
}

function setCapo(n) {
  const next = clamp(n, 0, CAPO_MAX);
  if (next === settings.capo) return;
  settings.capo = next;
  buildKeys();
  persist();
  buzz(8);
}
$('capoDown').addEventListener('click', () => setCapo(settings.capo - 1));
$('capoUp').addEventListener('click', () => setCapo(settings.capo + 1));

// ---------------------------------------------------------------- modes ----------

function setupSegmented(el, key, onChange) {
  const buttons = [...el.querySelectorAll('button')];
  const paint = () =>
    buttons.forEach((b) => {
      const on = b.dataset.value === settings[key];
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      if (settings[key] === b.dataset.value) return;
      settings[key] = b.dataset.value;
      paint();
      persist();
      onChange?.();
      if (settings.haptics) haptic(6);
    }),
  );
  paint();
  return paint;
}

const paintPlayMode = setupSegmented($('playModeSeg'), 'playMode', () => {
  buildKeys();
  updateStatus();
});
const paintStrumMode = setupSegmented($('strumModeSeg'), 'strumMode', () => {
  if (settings.playMode === 'chords') updateChord();
  updateStatus();
});

// ---------------------------------------------------------------- settings -------

const pct = (v) => `${Math.round(v * 100)}%`;
const SCHEMA = [
  {
    section: 'Shake strumming',
    items: [
      { key: 'threshold', type: 'range', label: 'Strum trigger', min: 1, max: 15, step: 0.5, fmt: (v) => `${v.toFixed(1)} m/s²`, help: 'How hard a flick must be to strum. Raise it if the ukulele strums by accident.' },
      { key: 'sensitivity', type: 'range', label: 'Loudness sensitivity', min: 0.3, max: 3, step: 0.05, fmt: (v) => `${v.toFixed(2)}×`, help: 'Lower it if every strum is already at full volume. Raise it if strums are too quiet.' },
      { key: 'minGap', type: 'range', label: 'Shortest gap between strums', min: 80, max: 400, step: 10, fmt: (v) => `${v} ms`, help: 'Raise it if one flick strums twice. Lower it for very fast strumming.' },
      { key: 'rotationWeight', type: 'range', label: 'Wrist rotation weight', min: 0, max: 3, step: 0.1, fmt: (v) => v.toFixed(1), help: 'How much twisting your wrist counts, compared with moving the phone.' },
    ],
  },
  {
    section: 'Sound',
    items: [
      { key: 'volume', type: 'range', label: 'Master volume', min: 0, max: 1, step: 0.01, fmt: pct },
      { key: 'muted', type: 'toggle', label: 'Mute' },
      { key: 'tone', type: 'range', label: 'String brightness', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'sustain', type: 'range', label: 'Ring time', min: 0.4, max: 4, step: 0.1, fmt: (v) => `${v.toFixed(1)} s` },
      { key: 'spread', type: 'range', label: 'Strum spread', min: 0, max: 60, step: 1, fmt: (v) => `${v} ms`, help: 'Time between one string and the next. Higher sounds slower and more rolled.' },
      { key: 'tuning', type: 'select', label: 'Tuning', options: [['high', 'Standard, high G (G4 C4 E4 A4)'], ['low', 'Low G (G3 C4 E4 A4)']] },
    ],
  },
  {
    section: 'Keys',
    items: [
      { key: 'key', type: 'select', label: 'Key', options: KEY_IDS.map((k) => [k, keyLabel(k)]) },
      { key: 'scale', type: 'select', label: 'Scale', options: Object.entries(SCALES).map(([k, s]) => [k, s.label]), help: 'Notes mode uses the scale. Chords mode uses the key’s major or minor chords, unless you set your own.' },
    ],
  },
  {
    section: 'Feedback',
    items: [{ key: 'haptics', type: 'toggle', label: 'Haptic feedback', help: hapticsSupported ? 'Short vibration when you play.' : 'Not supported by this browser (e.g. iOS Safari).' }],
  },
];

let toneTimer = 0;
function applySetting(key) {
  switch (key) {
    case 'volume': engine.setVolume(settings.volume); break;
    case 'muted': engine.setMuted(settings.muted); paintMute(); break;
    case 'spread': engine.setSpread(settings.spread); break;
    case 'tone': case 'sustain':
      engine.setTone(settings.tone);
      engine.setSustain(settings.sustain);
      clearTimeout(toneTimer);
      toneTimer = setTimeout(prepareSound, 200); // re-render strings once the slider settles
      break;
    case 'key': case 'scale': case 'tuning': case 'capo': buildKeys(); break;
    case 'playMode': paintPlayMode(); buildKeys(); break;
    case 'strumMode': paintStrumMode(); break;
  }
  updateStatus();
}

const panel = new SettingsPanel($('settingsBody'), settings, SCHEMA, (key, value) => {
  settings[key] = value;
  applySetting(key);
  persist();
});
const keyPicker = new KeyPicker($('keyDialog'), settings, (key) => {
  applySetting(key);
  panel.sync(key);
  persist();
});
const chordEditor = new ChordEditor($('chordDialog'), settings, () => {
  buildKeys();
  updateStatus();
  persist();
});
$('keyBtn').addEventListener('click', () => keyPicker.open());
$('editBtn').addEventListener('click', () => chordEditor.open());
$('settingsBtn').addEventListener('click', () => $('settingsDialog').showModal());

for (const d of ['settingsDialog', 'keyDialog', 'chordDialog']) {
  $(d).addEventListener('click', (e) => {
    if (e.target === $(d)) $(d).close(); // tap backdrop to close
  });
  $(d).addEventListener('close', () => detector.reset());
}

$('resetBtn').addEventListener('click', () => {
  const { playMode, strumMode, customChords, chordSource } = settings;
  Object.assign(settings, DEFAULTS, { playMode, strumMode, customChords, chordSource }); // keep the user's chords
  Object.keys(DEFAULTS).forEach(applySetting);
  panel.syncAll();
  persist();
  toast('Settings reset to defaults');
});

function paintMute() {
  $('muteBtn').setAttribute('aria-pressed', String(settings.muted));
  $('muteBtn').classList.toggle('muted', settings.muted);
}
function toggleMute() {
  settings.muted = !settings.muted;
  applySetting('muted');
  panel.sync('muted');
  persist();
}
$('muteBtn').addEventListener('click', toggleMute);

// ---------------------------------------------------------------- start / permissions

$('startBtn').addEventListener('click', async () => {
  // Both calls must happen synchronously inside the tap for iOS.
  const perm = motion.requestPermission();
  try {
    engine.init();
  } catch (err) {
    toast(err.message, 6000);
  }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS 17+: ignore the silent switch
  } catch {
    /* ignore */
  }
  started = true;
  $('startOverlay').hidden = true;
  prepareSound();
  requestWakeLock();
  await perm;
  updateStatus();
});

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (started) {
      engine.init(); // resume a suspended context
      requestWakeLock();
    }
  } else {
    keyboard.releaseAll();
    engine.stopAll();
  }
});
window.addEventListener('pagehide', () => saveSettings(settings)); // don't lose the last change
window.addEventListener('blur', () => keyboard.releaseAll());

const SENSOR_LABELS = {
  [PERM.IDLE]: 'Sensors off',
  [PERM.REQUESTING]: 'Requesting…',
  [PERM.LISTENING]: 'Waiting…',
  [PERM.ACTIVE]: 'Motion live',
  [PERM.DENIED]: 'Blocked',
  [PERM.UNAVAILABLE]: 'No sensors',
  [PERM.INSECURE]: 'Needs HTTPS',
  [PERM.NO_DATA]: 'No data',
};
const SENSOR_HINTS = {
  [PERM.REQUESTING]: 'Waiting for motion permission…',
  [PERM.LISTENING]: 'Waiting for sensor data…',
  [PERM.DENIED]: 'Motion access blocked (tap the chip for help).',
  [PERM.UNAVAILABLE]: 'No motion sensors in this browser.',
  [PERM.INSECURE]: 'Sensors need HTTPS (tap the chip for help).',
  [PERM.NO_DATA]: 'No motion data (desktop?).',
};
const SENSOR_SHORT = { idle: 'Off', requesting: 'Asking', listening: 'Wait', active: 'Live', denied: 'Blocked', unavailable: 'None', insecure: 'HTTPS', 'no-data': 'No data' };

function updateStatus() {
  const chip = $('sensorChip');
  chip.dataset.state = motion.permission;
  chip.querySelector('.chip-label').textContent = SENSOR_LABELS[motion.permission];
  chip.querySelector('.chip-short').textContent = SENSOR_SHORT[motion.permission];

  const notes = settings.playMode === 'notes';
  const shake = settings.strumMode === 'shake';
  let msg;
  if (!started) msg = 'Tap Start to begin.';
  else if (!notes && !chords.length) msg = 'No chords yet. Tap Edit chords to add some.';
  else if (shake && !motion.active) msg = `${SENSOR_HINTS[motion.permission] ?? motion.message} ${notes ? 'Tapping notes still works.' : 'Hold a chord and swipe the strings, or switch to Tap.'}`;
  else if (notes) msg = shake ? 'Tap notes to pluck them. Hold and flick to repeat.' : 'Tap notes to pluck them.';
  else msg = shake ? 'Hold a chord and shake the phone to strum. Let go to stop strumming.' : 'Touch a chord to strum it, or swipe the strings.';
  $('statusLine').textContent = msg;
}
motion.onChange = updateStatus;

$('sensorChip').addEventListener('click', () => {
  toast(motion.message, 5000);
  if (started && [PERM.IDLE, PERM.DENIED, PERM.NO_DATA].includes(motion.permission)) {
    motion.requestPermission().then(updateStatus); // retry from this tap
  }
});

// ---------------------------------------------------------------- computer keyboard

const kbdHeld = new Map(); // key -> item id
const isTyping = (e) => e.target.closest?.('input, select, textarea') || dialogOpen();

window.addEventListener('keydown', (e) => {
  if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.code === 'Space') {
    if (!started) return;
    e.preventDefault();
    if (!e.repeat) strum(0.75, e.shiftKey ? 'up' : 'down');
    return;
  }
  if (e.repeat) return;
  if (k === 'm') return toggleMute();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    return setCapo(settings.capo + (e.key === 'ArrowUp' ? 1 : -1));
  }
  if (k === 'n') return document.querySelector(`#playModeSeg [data-value="${settings.playMode === 'notes' ? 'chords' : 'notes'}"]`).click();
  if (k === 'b') return document.querySelector(`#strumModeSeg [data-value="${settings.strumMode === 'shake' ? 'tap' : 'shake'}"]`).click();
  const id = hintMap.get(k);
  if (!id || !started) return;
  e.preventDefault();
  kbdHeld.set(k, id);
  keyboard.press(id);
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  const id = kbdHeld.get(k);
  if (id) {
    kbdHeld.delete(k);
    keyboard.release(id);
  }
});

// ---------------------------------------------------------------- toast -----------

let toastTimer = 0;
function toast(msg, ms = 3000) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------------------------------------------------------- main loop -------

const telemetry = new Telemetry($('telemetry'), $('teleGrid'), $('spark'));
const fmt = (v, d = 1) => (v == null || Number.isNaN(v) ? '—' : v.toFixed(d));

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  meter *= Math.exp(-dt / 0.35);
  const level = motion.active ? motion.level : 0;
  const full = fullLevel(settings);
  const n = clamp(level / full);

  $('motionFill').style.transform = `scaleX(${n})`;
  $('motionFill').classList.toggle('over', level > settings.threshold);
  $('thresholdTick').style.left = `${(settings.threshold / full) * 100}%`;
  $('motionVal').textContent = level.toFixed(1);
  $('strumFill').style.transform = `scaleX(${meter})`;
  $('strumVal').textContent = lastStrum;
  $('app').style.setProperty('--air', meter.toFixed(3));

  telemetry.plot(n, settings.threshold / full, meter);
  if (telemetry.open) {
    telemetry.update(now, [
      ['Sensors', motion.permission, motion.active ? 'good' : 'warn'],
      ['Event rate', motion.active ? `${fmt(motion.eventRate, 0)} Hz` : '—'],
      ['Acceleration', motion.active ? `${fmt(motion.accel)} m/s²` : '—'],
      ['Rotation', motion.active ? `${fmt(motion.rotMag, 0)} °/s` : '—'],
      ['Shake level', `${fmt(level)} m/s²`],
      ['Trigger / full', `${fmt(settings.threshold)} / ${fmt(full)} m/s²`],
      ['Last strum', lastStrum],
      ['Chord', current ? `${current.name} (${current.frets.join('')})` : '—'],
      ['Ringing', engine.activeNotes().map((m) => noteName(m, useFlats(settings.key, settings.scale))).join(' ') || '—'],
      ['Output level', engine.ready ? `${fmt(Math.max(-99, engine.levelDb()))} dBFS` : '—'],
      ['Audio', engine.state],
    ]);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot ------------

if (!window.isSecureContext) {
  $('startNote').textContent = 'Heads-up: this page is not on HTTPS, so motion sensors will be blocked. Tap mode and swiping the strings still work.';
}
paintMute();
buildKeys();
updateStatus();
requestAnimationFrame(frame);

// Handy for debugging from the console.
window.ukuleleLab = { engine, motion, detector, settings };
