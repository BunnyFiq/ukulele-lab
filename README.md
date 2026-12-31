# Ukulele Lab

A phone ukulele. Hold a chord and shake the phone to strum it.

Based on [Accordion Lab](https://github.com/admamrdn/accordion-lab) by admamrdn. The key picker, chord editor, settings sheet, multi-touch grid and overall layout come from that project. The sound engine, chord shapes, strum detection and string pad are new.

## How to play

1. Open the page on a phone and tap **Start** (iPhone: tap **Allow** for motion).
2. Hold a chord button. In Shake mode nothing strums unless a chord is held.
3. Strum in any of these ways:
   - **Shake:** shake the phone while holding the chord. Harder is louder and brighter. Steady strumming alternates down and up.
   - **Tap:** touching a chord strums it straight away.
   - **Strings:** swipe across the four strings, or tap one to pluck it. Works in both modes.
4. **Notes** plucks single notes of the chosen key and scale, for melodies.

**Capo** raises everything by 0 to 7 semitones while the chord names stay the same.

**Edit chords** accepts a typed progression such as `Am G C F` (up to 12 chords). In slash chords such as `C/G`, the bass note is shown but not played.

### Keyboard

| Key | Action |
|---|---|
| `1`-`9`, `0`, `-`, `=` | Chord (hold it in Shake mode) |
| `Q W E R T Y ...` | Notes |
| `Space` / `Shift+Space` | Strum down / up |
| `Up` / `Down` | Capo |
| `N` / `B` / `M` | Chords-Notes / Shake-Tap / Mute |

## Percussion Lab

`percussion/` is a second page: hold an instrument and shake the phone to play it. It has a shaker, tambourine, clap, woodblock, kick, snare, hi-hat and triangle. Hold two at once to play both. **Play beat** gives a steady click (102 BPM to start with). The tambourine is a real recording (tap on the first stroke, shake on the way back) from the CC0 [VCSL](https://github.com/sgossner/VCSL) library. Code is in `src/percussion/`; motion sensing is shared with the ukulele.

## Tuning the shake

| Problem | Setting |
|---|---|
| Strums by accident | Raise **Strum trigger** |
| Flicks don't register | Lower **Strum trigger** |
| Always at full volume | Lower **Loudness sensitivity** |
| One flick strums twice | Raise **Shortest gap between strums** |

## Develop

```bash
npm install
npm run dev     # HTTPS on your network, needed for phone sensors
npm test        # chord shapes, string tuning, strum detection
npm run build   # static site in dist/
```

## How it works

```
Motion: |acceleration without gravity| + rotationWeight x rotation / 100
        -> StrumDetector (trigger, peak, wait for a dip) -> strength + direction
Sound:  Karplus-Strong string per note -> low-pass (harder = brighter)
        -> body EQ -> volume -> compressor -> speakers
```

- `src/audio/pluck.js` string synthesis, `UkuleleEngine.js` playback, `chords.js` fret shapes, `music.js` keys and chord names
- `src/motion/MotionController.js` sensors, `StrumDetector.js` strums
- `src/ui/` chord grid, string pad, editors and settings
- `src/main.js` connects everything
