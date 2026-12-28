/**
 * The phrase library: lines, basses, progressions, grooves and fills written for Groove. The generator starts from
 * them, and the critic learnt from them what a phrase sounds like (scripts/train-critic.mjs; run it after a change
 * here). Text in the format of src/beats/beat.ts: `step:note*steps`, two bars of sixteenths, C4 is MIDI 60.
 */
export type MoodTag = 'a' | 'n' | 'o' | 'm' | 'h';
/** m: A minor, M: C major, d: D dorian, p: E phrygian */
export type Mode = 'm' | 'M' | 'd' | 'p';

/** `h`: the root heard in each bar. `moods`: anxious, nostalgic, obscure, melancholy, hypnotic. */
export interface LineText { id: string; mode: Mode; h: string; moods: string; line: string }

export const LEADS: LineText[] = [
  { id: 'long-sigh', mode: 'm', h: 'A F', moods: 'mn', line: '0:E5*6 6:D5 8:C5*4 12:B4 14:C5 16:A4*6 22:B4 24:C5*8' },
  { id: 'leap-and-fall', mode: 'm', h: 'A F', moods: 'nm', line: '0:A4*3 3:E5*5 8:D5 10:C5 12:B4*4 16:A4*3 19:C5*5 24:B4 26:A4*6' },
  { id: 'question-mark', mode: 'm', h: 'A E', moods: 'nm', line: '0:C5*3 3:B4 6:A4 8:C5 10:D5 12:E5*4 16:D5*3 19:C5 22:B4 24:G4 26:B4*6' },
  { id: 'three-steps-home', mode: 'm', h: 'F G', moods: 'mn', line: '0:C5 2:C5 4:A4*4 10:C5 12:D5*4 16:D5 18:D5 20:B4*4 26:D5 28:E5*4' },
  { id: 'lantern', mode: 'm', h: 'A C', moods: 'n', line: '2:E5 4:D5 6:E5*4 12:C5 14:D5 16:E5*3 19:G5*3 22:E5 24:D5 26:C5*6' },
  { id: 'stairwell', mode: 'm', h: 'A D', moods: 'ma', line: '0:A4 2:B4 4:C5*3 7:B4 8:A4*4 16:D5 18:E5 20:F5*3 23:E5 24:D5*6' },
  { id: 'short-breath', mode: 'm', h: 'A A', moods: 'ah', line: '0:A4*1 2:A4*1 3:C5*2 6:B4*1 8:A4*1 10:G4*1 11:A4*3 16:A4*1 18:A4*1 19:C5*2 22:E5*1 24:D5*1 26:C5*1 27:A4*4' },
  { id: 'circling', mode: 'm', h: 'A F', moods: 'ah', line: '0:E5*1 1:D5*1 3:E5*2 6:C5*2 8:E5*1 9:D5*1 11:E5*2 14:A4*2 16:C5*1 17:B4*1 19:C5*2 22:A4*2 24:C5*1 25:B4*1 27:C5*2 30:F4*2' },
  { id: 'empty-platform', mode: 'm', h: 'A F', moods: 'om', line: '0:E5*7 11:B4*5 18:C5*6 26:A4*6' },
  { id: 'far-window', mode: 'm', h: 'A C', moods: 'o', line: '3:A4*5 9:E5*6 19:D5*3 22:C5 24:G4*8' },
  { id: 'half-remembered', mode: 'm', h: 'D A', moods: 'on', line: '2:A4 4:D5*6 10:F5 12:E5*4 18:E5 20:C5*6 28:B4 30:A4*2' },
  { id: 'needle', mode: 'm', h: 'A G', moods: 'h', line: '0:E5*2 3:E5*2 6:G5*2 9:E5*2 12:D5*2 16:D5*2 19:D5*2 22:G5*2 25:D5*2 28:B4*2' },
  { id: 'seven-bells', mode: 'm', h: 'A A', moods: 'h', line: '0:A4*1 2:C5*1 4:E5*2 7:A4*1 9:C5*1 11:E5*2 14:A4*1 16:B4*1 18:C5*1 20:E5*2 23:D5*1 25:C5*1 27:A4*2 30:G4*1' },
  { id: 'night-swim', mode: 'm', h: 'F G', moods: 'nh', line: '0:A4 3:C5 6:F5*4 10:E5 12:C5*4 16:B4 19:D5 22:G5*4 26:F5 28:D5*4' },
  { id: 'answering-machine', mode: 'm', h: 'A E', moods: 'nm', line: '0:E5 2:E5 4:G5*3 7:E5*3 12:D5 14:C5 16:B4 18:B4 20:D5*3 23:B4*3 28:C5 30:D5' },
  { id: 'cold-tap', mode: 'm', h: 'A D', moods: 'ao', line: '0:C5*1 3:C5*1 6:B4*1 8:C5*4 14:E5*1 16:F5*4 21:E5*1 22:D5*1 24:A4*6' },
  { id: 'slow-turn', mode: 'm', h: 'F E', moods: 'mo', line: '0:C5*4 4:A4*4 8:G4 10:A4*6 16:B4*4 20:G4*4 24:F4 26:E4*6' },
  { id: 'paper-boat', mode: 'm', h: 'A G', moods: 'nm', line: '0:A4 2:C5 4:B4 6:A4*4 12:E5*4 16:D5 18:B4 20:C5 22:D5*4 28:G4*4' },
  { id: 'pressed-flower', mode: 'M', h: 'C A', moods: 'n', line: '0:G4*3 3:E5*5 8:D5 10:C5*4 14:B4 16:C5*3 19:A4*5 24:B4 26:C5*6' },
  { id: 'first-frost', mode: 'M', h: 'F C', moods: 'nm', line: '0:A4*4 6:C5 8:F5*4 12:E5 14:D5 16:E5*6 22:D5 24:C5*4 28:G4*4' },
  { id: 'ferry', mode: 'M', h: 'C F', moods: 'n', line: '0:E5 2:D5 4:C5*4 8:E5 10:G5*4 14:E5 16:F5 18:E5 20:C5*4 26:A4 28:C5*4' },
  { id: 'sunday-light', mode: 'M', h: 'A F', moods: 'n', line: '2:C5 4:E5*4 8:D5 10:C5 12:E5*4 18:C5 20:F5*4 24:E5 26:D5 28:C5*4' },
  { id: 'open-door', mode: 'M', h: 'F G', moods: 'nm', line: '0:C5*3 3:D5*3 6:F5*2 8:E5*2 10:C5*6 16:D5*3 19:E5*3 22:G5*2 24:F5*2 26:D5*6' },
  { id: 'kite', mode: 'M', h: 'C G', moods: 'nh', line: '0:C5 3:E5 6:G5*3 9:E5 12:D5*4 16:B4 19:D5 22:G5*3 25:D5 28:B4*4' },
  { id: 'counting-cars', mode: 'M', h: 'C C', moods: 'h', line: '0:G4*1 2:G4*1 3:C5*1 5:D5*1 6:E5*2 10:D5*1 12:C5*2 16:G4*1 18:G4*1 19:C5*1 21:D5*1 22:G5*2 26:E5*1 28:D5*2' },
  { id: 'old-photograph', mode: 'M', h: 'F A', moods: 'mn', line: '0:A4*6 6:G4 8:A4 10:C5*6 16:E5*6 22:D5 24:C5 26:A4*6' },
  { id: 'dorian-step', mode: 'd', h: 'D G', moods: 'hn', line: '0:D5*2 3:F5*1 4:E5*2 7:D5*1 8:C5*2 11:A4*3 16:B4*2 19:D5*1 20:C5*2 23:B4*1 24:A4*2 27:G4*3' },
  { id: 'market-row', mode: 'd', h: 'D C', moods: 'hn', line: '0:A4 2:D5 5:E5 7:F5*3 10:E5 12:D5*4 16:C5 18:E5 21:D5 23:C5*3 26:B4 28:G4*4' },
  { id: 'long-shadow', mode: 'd', h: 'D D', moods: 'oh', line: '0:A4*4 5:C5*2 8:B4*6 18:A4*2 20:F4*4 25:G4*1 26:A4*6' },
  { id: 'blue-corner', mode: 'd', h: 'D G', moods: 'nh', line: '0:F5*2 2:E5*2 4:C5*3 8:D5*4 14:A4*2 16:D5*2 18:B4*2 20:G4*3 24:A4*4 30:C5*2' },
  { id: 'wire', mode: 'p', h: 'E F', moods: 'a', line: '0:B4*1 2:B4*1 3:C5*2 6:B4*1 8:G4*2 11:A4*1 12:B4*3 16:C5*1 18:C5*1 19:D5*2 22:C5*1 24:A4*2 27:B4*1 28:C5*3' },
  { id: 'red-corridor', mode: 'p', h: 'E E', moods: 'ao', line: '0:E5*3 3:F5*2 6:E5*4 12:D5 14:C5 16:B4*3 19:C5*2 22:B4*4 28:G4*2 30:F4*2' },
  { id: 'alarm-clock', mode: 'p', h: 'E D', moods: 'ah', line: '0:E5*1 3:E5*1 6:F5*1 8:E5*1 11:D5*1 14:B4*1 16:D5*1 19:D5*1 22:E5*1 24:D5*1 27:C5*1 30:A4*1' },
  { id: 'under-stairs', mode: 'p', h: 'E F', moods: 'oa', line: '0:G4*5 6:F4*1 7:E4*5 14:B4*2 16:C5*5 22:B4*1 23:A4*7' },
  { id: 'spiral', mode: 'm', h: 'A F', moods: 'a', line: '0:A4*1 1:B4*1 2:C5*2 6:A4*1 8:B4*1 9:C5*1 10:D5*2 14:B4*1 16:C5*1 17:D5*1 18:E5*2 22:C5*1 24:F5*3 27:E5*1 28:C5*4' },
  { id: 'last-train', mode: 'm', h: 'D E', moods: 'ma', line: '0:F5*4 4:E5 6:D5*4 12:A4*4 16:G5*2 18:F5*2 20:E5*4 26:D5*2 28:B4*4' },
];

export const BASSES: LineText[] = [
  { id: 'root-and-lift', mode: 'm', h: 'A F', moods: 'nm', line: '0:A1*3 3:A1*1 6:A1*2 10:E2*2 13:G2*2 16:F1*3 19:F1*1 22:F1*2 26:C2*2 29:E2*2' },
  { id: 'heavy-door', mode: 'm', h: 'A G', moods: 'mo', line: '0:A1*6 8:A1*2 11:C2*3 14:B1*2 16:G1*6 24:G1*2 27:B1*3 30:D2*2' },
  { id: 'walk-down', mode: 'm', h: 'A F', moods: 'nm', line: '0:A1*4 4:C2*4 8:E2*4 12:G2*4 16:F2*4 20:E2*4 24:C2*4 28:B1*4' },
  { id: 'walk-up', mode: 'm', h: 'D A', moods: 'n', line: '0:D2*4 4:F2*4 8:A2*4 12:B2*4 16:A2*4 20:E2*4 24:C2*4 28:C#2*4' },
  { id: 'octave-hop', mode: 'm', h: 'A F', moods: 'h', line: '0:A1*2 3:A2*1 6:A1*2 8:A1*1 11:A2*1 14:G2*2 16:F1*2 19:F2*1 22:F1*2 24:F1*1 27:F2*1 30:G2*2' },
  { id: 'offbeat-roller', mode: 'm', h: 'A A', moods: 'h', line: '2:A1*2 6:A1*2 10:A1*2 14:C2*2 18:A1*2 22:A1*2 26:G1*2 30:E1*2' },
  { id: 'three-three-two', mode: 'm', h: 'A G', moods: 'ah', line: '0:A1*2 3:A1*2 6:E2*2 8:A1*2 11:A1*2 14:C2*2 16:G1*2 19:G1*2 22:D2*2 24:G1*2 27:G1*2 30:B1*2' },
  { id: 'gap-tooth', mode: 'm', h: 'A D', moods: 'ha', line: '0:A1*2 2:A1*1 7:G1*1 8:A1*2 14:C2*2 16:D2*2 18:D2*1 23:C2*1 24:D2*2 30:B1*2' },
  { id: 'late-arrival', mode: 'm', h: 'A F', moods: 'nh', line: '0:A1*2 5:A1*2 7:C2*1 10:D2*2 14:E2*2 16:F2*3 21:F2*2 23:E2*1 26:C2*2 30:G1*2' },
  { id: 'deep-pedal', mode: 'm', h: 'A A', moods: 'oh', line: '0:A1*10 10:A1*4 14:G1*2 16:A1*10 26:E2*3 29:D2*3' },
  { id: 'slow-tide', mode: 'm', h: 'F G', moods: 'om', line: '0:F1*8 8:C2*6 14:F1*2 16:G1*8 24:D2*4 28:B1*4' },
  { id: 'neighbour', mode: 'm', h: 'A A', moods: 'ah', line: '0:A1*2 4:A1*1 6:B1*1 7:C2*2 10:B1*1 12:A1*2 16:A1*2 20:A1*1 22:G1*1 23:E1*2 26:G1*1 28:G1*2' },
  { id: 'pickup-truck', mode: 'm', h: 'A D', moods: 'n', line: '0:A1*4 6:E2*2 8:A1*3 12:B1*2 14:C2*2 16:D2*4 22:A1*2 24:D2*3 28:C2*2 30:B1*2' },
  { id: 'rubber', mode: 'm', h: 'A A', moods: 'h', line: '0:A1*1 3:A1*1 4:C2*1 6:A1*2 10:D2*1 11:C2*2 14:G1*2 16:A1*1 19:A1*1 20:C2*1 22:E2*2 26:D2*1 27:C2*2 30:G1*2' },
  { id: 'back-step', mode: 'm', h: 'F E', moods: 'ma', line: '0:F1*5 6:F1*2 10:A1*2 12:C2*2 14:F1*2 16:E1*5 22:E1*2 26:B1*2 28:D2*2 30:B1*2' },
  { id: 'glide-low', mode: 'm', h: 'A F', moods: 'oa', line: '0:A1*6 6:A1*4 10:C2*6 16:F1*3 19:F1*7 26:E1*4 30:G1*2' },
  { id: 'one-drop', mode: 'm', h: 'A G', moods: 'hn', line: '4:A1*2 6:C2*2 8:E2*4 14:D2*2 20:G1*2 22:B1*2 24:D2*4 30:E2*2' },
  { id: 'tiptoe', mode: 'm', h: 'D E', moods: 'an', line: '0:D2*1 2:F2*1 4:A2*2 8:F2*1 10:D2*1 12:C2*2 16:B1*1 18:D2*1 20:E2*2 24:D2*1 26:B1*1 28:G1*2' },
  { id: 'major-stroll', mode: 'M', h: 'C A', moods: 'n', line: '0:C2*3 3:E2*1 4:G2*4 10:E2*2 12:D2*2 14:B1*2 16:A1*3 19:C2*1 20:E2*4 26:C2*2 28:B1*2 30:G1*2' },
  { id: 'soft-anchor', mode: 'M', h: 'F G', moods: 'nm', line: '0:F1*6 7:F1*1 8:A1*2 11:C2*3 16:G1*6 23:G1*1 24:B1*2 27:D2*3' },
  { id: 'front-porch', mode: 'M', h: 'C F', moods: 'n', line: '0:C2*4 6:C2*2 8:G1*2 11:A1*1 12:B1*2 14:C2*2 16:F1*4 22:F1*2 24:C2*2 27:B1*1 28:A1*2 30:G1*2' },
  { id: 'dorian-drive', mode: 'd', h: 'D G', moods: 'h', line: '0:D2*2 3:D2*1 4:F2*1 6:D2*2 9:C2*1 10:A1*2 14:C2*2 16:G1*2 19:G1*1 20:B1*1 22:D2*2 25:E2*1 26:D2*2 30:C2*2' },
  { id: 'dorian-lean', mode: 'd', h: 'D C', moods: 'nh', line: '0:D2*3 6:A1*2 8:D2*2 10:F2*3 14:D2*2 16:C2*3 22:G1*2 24:C2*2 26:E2*3 30:C2*2' },
  { id: 'phrygian-stab', mode: 'p', h: 'E F', moods: 'a', line: '0:E1*2 3:E1*1 6:E1*1 8:F1*2 11:E1*2 14:D2*1 16:F1*2 19:F1*1 22:F1*1 24:G1*2 27:F1*2 30:D2*1' },
  { id: 'phrygian-crawl', mode: 'p', h: 'E E', moods: 'ao', line: '0:E1*4 5:F1*1 6:E1*4 12:G1*2 14:F1*2 16:E1*4 21:F1*1 22:G1*4 28:B1*2 30:F1*2' },
  { id: 'engine-room', mode: 'm', h: 'A A', moods: 'ha', line: '0:A1*1 2:A1*1 4:A1*1 6:A1*1 7:C2*1 8:A1*1 10:A1*1 12:G1*1 14:E1*1 16:A1*1 18:A1*1 20:A1*1 22:A1*1 23:D2*1 24:C2*1 26:A1*1 28:G1*1 30:B1*1' },
  { id: 'half-answer', mode: 'm', h: 'A F', moods: 'mo', line: '0:A1*3 4:E2*2 6:D2*1 7:C2*3 16:F1*3 20:C2*2 22:A1*1 23:G1*3' },
  { id: 'long-short', mode: 'm', h: 'F C', moods: 'nm', line: '0:F1*7 8:F1*1 10:A1*3 14:B1*2 16:C2*7 24:C2*1 26:G1*3 30:E1*2' },
  { id: 'syncopator', mode: 'm', h: 'D A', moods: 'an', line: '0:D2*2 3:F2*2 7:D2*2 10:C2*1 11:D2*3 16:A1*2 19:C2*2 23:A1*2 26:G1*1 27:A1*3' },
  { id: 'undertow', mode: 'm', h: 'A E', moods: 'mo', line: '0:A1*5 5:B1*1 6:C2*4 12:A1*4 16:E1*5 21:F1*1 22:G1*4 28:B1*4' },
];

/** Four chords, a bar each: roots as semitones over the tonic, qualities as in generate.ts. */
export interface ProgText { id: string; major: boolean; moods: string; chords: string }
export const PROGRESSIONS: ProgText[] = [
  { id: 'falling-home', major: false, moods: 'm', chords: '0:m7 10:add9 8:maj7 7:m7' },
  { id: 'lift-to-three', major: false, moods: 'nm', chords: '0:m9 3:maj7 10:add9 5:m9' },
  { id: 'six-first', major: false, moods: 'nm', chords: '8:maj7 10:maj6 7:m7 0:m9' },
  { id: 'four-first', major: false, moods: 'n', chords: '5:m9 10:dom7 3:maj9 8:maj7' },
  { id: 'slow-orbit', major: false, moods: 'mn', chords: '0:madd9 5:m7 8:maj7 10:sus4' },
  { id: 'quiet-climb', major: false, moods: 'm', chords: '0:min 3:maj 5:m7 8:maj7' },
  { id: 'two-rooms', major: false, moods: 'h', chords: '0:m9 0:m9 5:dom7 5:dom7' },
  { id: 'tide', major: false, moods: 'h', chords: '0:m7 0:m11 10:add9 0:m7' },
  { id: 'sleeper', major: false, moods: 'ho', chords: '0:m9 8:maj7s11 0:m9 8:maj7s11' },
  { id: 'glass-floor', major: false, moods: 'o', chords: '0:sus2 8:maj7s11 3:sus2 10:quartal' },
  { id: 'two-moons', major: false, moods: 'o', chords: '0:min 4:min 8:min 0:min' },
  { id: 'fog', major: false, moods: 'o', chords: '0:madd9 6:maj7s11 5:m9 1:maj7' },
  { id: 'tightrope', major: false, moods: 'a', chords: '0:min 1:maj7 0:min 10:min' },
  { id: 'red-light', major: false, moods: 'a', chords: '0:min 8:maj 5:min 7:b9' },
  { id: 'descending-wire', major: false, moods: 'a', chords: '0:min 11:aug 3:maj 9:m7b5' },
  { id: 'false-exit', major: false, moods: 'am', chords: '0:mb6 5:m6 1:maj 7:dom7' },
  { id: 'open-road', major: true, moods: 'n', chords: '0:add9 7:sus4 9:m7 5:maj7' },
  { id: 'golden-hour', major: true, moods: 'n', chords: '5:maj9 7:maj6 4:m7 9:m9' },
  { id: 'borrowed-four', major: true, moods: 'nm', chords: '0:maj9 0:dom7 5:maj7 5:m6' },
  { id: 'soft-landing', major: true, moods: 'n', chords: '2:m9 7:dom7 0:maj9 9:m7' },
  { id: 'rainy-kitchen', major: true, moods: 'nm', chords: '4:m7 9:m9 2:m9 7:sus4' },
  { id: 'letter-home', major: true, moods: 'm', chords: '9:m7 4:m7 5:maj7 0:add9' },
  { id: 'harbour', major: true, moods: 'mn', chords: '0:add9 9:m7 2:m7 5:maj7' },
  { id: 'sundown', major: true, moods: 'h', chords: '0:maj9 10:maj7 0:maj9 10:maj7' },
  { id: 'hammock', major: true, moods: 'hn', chords: '5:maj9 0:maj9 5:maj9 0:add9' },
  { id: 'mirage', major: true, moods: 'o', chords: '0:maj7s11 3:maj7 8:maj7 1:maj7' },
  { id: 'side-street', major: true, moods: 'oa', chords: '0:add9 4:maj 9:m9 8:aug' },
  { id: 'nerves', major: true, moods: 'a', chords: '0:maj 1:dim7 2:m7 7:b9' },
];

/** Two bars of kick, snare and hat; a row of 16 repeats. X accent, x hit, o soft, - ghost, 2 3 4 a roll. */
export interface GrooveText { id: string; moods: string; kick: string; snare: string; hat: string }
export const GROOVES: GrooveText[] = [
  { id: 'steady-club', moods: 'h', kick: 'X...X...X...X...', snare: '....x.......x...  ....x.......x.-.', hat: '-.x.-.x.-.x.-.x.  -.x.-.x.-.x.-.xo' },
  { id: 'deep-club', moods: 'hn', kick: 'X...X...X...X..o', snare: '....x..-....x...', hat: 'o-x-o-x-o-x-o-x-' },
  { id: 'warehouse', moods: 'ha', kick: 'X...X...X...X...  X...X...X...X.o.', snare: '............x...', hat: '-ox--ox--ox--ox-' },
  { id: 'broken-club', moods: 'ha', kick: 'X..x..x...x.X...', snare: '....x.......x..-', hat: 'o.x.o.x.o.x.o.x-' },
  { id: 'dust', moods: 'nm', kick: 'X......x..x.....  X......xx.......', snare: '....X..-....X...  ....X..-.-..X...', hat: 'x.o.x.o.x.o.x.o.' },
  { id: 'corner-table', moods: 'n', kick: 'X..o......x.....  X..o...x..x.....', snare: '....X.......X..-', hat: 'x.o.x.oox.o.x.o.' },
  { id: 'brushes', moods: 'nm', kick: 'x.........o.....  x.....o...x.....', snare: '....x..-.-..x.-.', hat: 'o.-.o.-.o.-.o.--' },
  { id: 'slow-march', moods: 'mo', kick: 'X.....o.........  X.........x..o..', snare: '........X.......  ........X.....-.', hat: 'x...o...x...o...' },
  { id: 'half-asleep', moods: 'mo', kick: 'X..........o....  X......x........', snare: '........x......-', hat: 'o.-.o.-.x.-.o.-.' },
  { id: 'rain-gutter', moods: 'om', kick: 'X......o........  X...........o...', snare: '.......-X.......  ..........-.x...', hat: 'o..o..o...o..o..' },
  { id: 'scatter', moods: 'o', kick: 'X....x......x...  ...x....X.....o.', snare: '........x..-....  ......-...x.....', hat: '..o..-..o.-...o.' },
  { id: 'loose-break', moods: 'an', kick: 'X.x.......x.....  X.x.......xx....', snare: '....X..-.-..X..-', hat: 'x.o.x.o.x.o.x.o.' },
  { id: 'chopped-break', moods: 'a', kick: 'X.x....x..x.....  X..x..x...x..x..', snare: '....X..-.-..X..-  ....X..-.-X..-.x', hat: 'x.o.x.o.x.o.x.oo' },
  { id: 'fast-break', moods: 'a', kick: 'X.........x.....  X..x......x.....', snare: '....X.......X..-  ....X..-.-..X...', hat: 'x.o.xoo.x.o.xoo.' },
  { id: 'skip', moods: 'hn', kick: 'X.........x.....  X......x..x.....', snare: '....X.......X...', hat: 'x-ox-.oxx-ox-.ox' },
  { id: 'shuffle-step', moods: 'nh', kick: 'X.....x.........  X.....x....x....', snare: '....X..-....X.-.', hat: 'o.x-.ox.o.x-.ox.' },
  { id: 'ice', moods: 'a', kick: 'X......x..x.....  X..x......x..x..', snare: '........X.......', hat: 'x.x.x.x.x.x.x.3.  x.x.x.2.x.x.xx2.' },
  { id: 'long-fall', moods: 'ao', kick: 'X.....x...x.....  X..x.........x..', snare: '........X.......  ........X.....o.', hat: 'x.o.x.o.x.o.2.o.' },
  { id: 'slide-street', moods: 'ao', kick: 'X..x......x.....  X.....x..x......', snare: '......X.......X.  ......X.....X...', hat: 'x..x..o.x..x..o.' },
  { id: 'harbour-dance', moods: 'hn', kick: 'X...X...X...X...', snare: '...x..x....x..x.  ...x..x....x..xo', hat: 'o.x.o.x.o.x.o.x.' },
  { id: 'log-yard', moods: 'hn', kick: 'x...x...x...x...', snare: '...o..x....o....  ...o..x...o..x..', hat: 'x-o-x-o-x-o-x-o-' },
  { id: 'circuit', moods: 'ha', kick: 'X.....x...x.....  X..x..x...x.....', snare: '....X.......X...', hat: 'xoooxoooxoooxoxo' },
  { id: 'clockwork', moods: 'h', kick: 'X...X...X...X...', snare: '..-.x..-..-.x..-', hat: 'x..o..x..o..x.o.' },
  { id: 'five-against', moods: 'ho', kick: 'X...X...X...X...', snare: '....x.......x...', hat: 'x....x....x....x  ....x....x....x.' },
];

/** The last bar of a phrase: what each drum plays there instead. '=' keeps what it had. */
export interface FillText { id: string; kick: string; snare: string; hat: string }
export const FILLS: FillText[] = [
  { id: 'last-beat', kick: '=', snare: '....X.......x-xX', hat: 'x.o.x.o.x.o.....' },
  { id: 'build-up', kick: '=', snare: '....X...o.o.oxxX', hat: 'x.o.x.o.x.......' },
  { id: 'triplet-feel', kick: 'X.....x.........', snare: '....X...x..x..x.', hat: 'x.o.x.o.........' },
  { id: 'stop', kick: 'X...X...........', snare: '....X.........xX', hat: 'x.o.x.o.........' },
  { id: 'ghost-run', kick: '=', snare: '....X..-.-.-X-x-', hat: '=' },
  { id: 'roll-out', kick: 'X...X...X.......', snare: '....X.......2.4.', hat: 'x.o.x.o.x.o.....' },
  { id: 'question', kick: 'X......x..x...x.', snare: '....X......x....', hat: 'x.o.x.o.x.o.x...' },
  { id: 'kick-answer', kick: 'X...X...X..x.xx.', snare: '....X.......X...', hat: '=' },
];
