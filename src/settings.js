// Persistent user settings (localStorage). Every tunable lives here.

const STORAGE_KEY = 'ukulele-lab-settings-v1';

export const DEFAULTS = {
  // modes
  playMode: 'chords', // 'chords' | 'notes'
  strumMode: 'shake', // 'shake' (flick the phone to strum) | 'tap' (touching a chord strums it)
  // music
  key: 'C', // any of KEY_IDS in audio/music.js
  scale: 'major',
  capo: 0, // 0 … 7 semitones up
  tuning: 'high', // 'high' (standard re-entrant G4) | 'low' (G3)
  chordSource: 'key', // 'key' (chords of the key) | 'custom'
  customChords: [], // [{ root: 0-11, quality, flats, bass? }]
  // sound
  volume: 0.8,
  muted: false,
  tone: 0.5,
  sustain: 1.8, // s
  spread: 14, // ms between strings in a strum
  // shake strumming
  threshold: 4, // m/s² needed to trigger a strum
  sensitivity: 1, // 1 = loudest strum at threshold + 16 m/s²
  minGap: 170, // ms between strums
  rotationWeight: 0.5, // m/s² added per 100 °/s of wrist rotation
  // feedback
  haptics: true,
};

export function loadSettings() {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
    if (!Array.isArray(s.customChords)) s.customChords = [];
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
}
