import { T, drum, notes, ramp, project } from './lib.js';
import { acidBass, bed, clip, compose } from './patterns.js';
import { BASS, LEAD, BELL, PAD, RISE } from './sounds.js';
import { HOWTO } from './howto.js';

const M = 'minor';
const FOUR = [0, 4, 8, 12];
const TALK = ['callresponse', 'question', 'register', 'sequence', 'develop', 'modulate', 'displace', 'echo'];
const riser = (o) => T('Riser', 'lead', 'squarex', { patch: RISE, mix: -9, sendB: 0.35, params: { tone: 0.6 }, color: 5, ...o });
const rise = (n = 60) => notes([[64, n, 64, 0.8]], { auto: [ramp('vol', [0, -60], [64, -34], [127, -14]), ramp('tone', [0, 0.3], [64, 0.3], [127, 1])] });
const roll = drum(['................', '................', '................', '................', 'x...x...x...x...', 'x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'xxxxxxxxx2x2x2x3'], { ramp: [0.1, 1] });

// ---------------------------------------------------------------- 1. melodic techno, 126, F minor
function undertow() {
  const p = compose({ key: { root: 5, scale: M }, mood: 'hypnotic', density: 0.62, seed: 1261, kick: FOUR, styles: { bass: ['pulse', 'kick', 'walk'], chords: ['pad', 'swell', 'push'], lead: TALK, bells: ['callresponse', 'echo', 'question'], run: ['arp', 'sequence', 'displace'] } });
  const seq = (...tone) => clip(p.run, { long: 2, auto: [ramp('tone', ...tone)] });
  const bassA = clip(p.bass);
  const pad = bed(p.chords, { auto: [ramp('tone', [0, 0.45], [64, 0.7], [127, 0.5])] });
  const bell = clip(p.bells);
  const song = clip(p.lead), song2 = clip(p.lead2);
  const kick = drum(['X...X...X...X...'], { human: 0, fill: 'X...X...X...X.o.' });
  const clap = drum(['....x.......x...', '....x.......x..-'], { seed: 3, late: 0.05 });
  const hat = drum(['o-x-o-x-o-x-o-x-', 'o-x-o-x-o-xoo-x2'], { seed: 4 });
  const open = drum(['..x...x...x...x.'], { seed: 5 });
  const perc = drum(['...o..o....o..-.', '...o..o...-o..oo'], { seed: 6, len: 96, loose: 0.08 });
  const ride = drum(['x.o.x.o.x.o.x.o.'], { seed: 8 });
  const base = { Kick: kick, Hat: hat, Open: open, Perc: perc, Bass: bassA, Bell: bell };
  return { report: p.report, ...project({
    bpm: 126, key: { root: 5, scale: M }, pump: { shape: 'pump' },
    tracks: [
      T('Kick', 'kick', 'techx', { color: 0 }),
      T('Clap', 'snare', 'clapx', { sendB: 0.18, color: 1 }),
      T('Hat', 'hat', 'techx', { pan: 0.12, color: 2 }),
      T('Open', 'hat', 'openx', { mix: -1, duck: 0.4, params: { decay: 0.35 }, color: 2 }),
      T('Ride', 'hat', 'ridex', { mix: -4, duck: 0.5, pan: -0.15, color: 2 }),
      T('Perc', 'snare', 'congax', { mix: -6, pan: -0.35, sendA: 0.2, color: 3 }),
      T('Bass', 'bass', 'sawx', { patch: BASS.undertow, duck: 0.85, color: 4 }),
      T('Sequence', 'lead', 'squarex', { patch: LEAD.sequence, mix: 1, duck: 0.45, sendB: 0.18, color: 7, fx: [['delay', { time: 2, feedback: 0.42, damp: 4200, thin: 350, mode: 1, tape: 0.2, mix: 0.24 }]], lfos: [{ target: 'pan', shape: 'triangle', rate: 32, depth: 0.25 }] }),
      T('Pad', 'chord', 'padx', { patch: PAD.choir, mix: -4, duck: 0.7, sendB: 0.35, color: 9 }),
      T('Bell', 'chord', 'fmkeysx', { patch: BELL.frost, mix: -1, duck: 0.3, sendA: 0.3, sendB: 0.3, pan: 0.2, color: 11 }),
      T('Lead', 'lead', 'softx', { patch: LEAD.singer, mix: -0.5, duck: 0.4, sendA: 0.28, sendB: 0.35, color: 13 }),
      riser(),
    ],
    sections: {
      Intro: { Kick: kick, Hat: hat, Perc: perc, Bell: bell, Pad: pad },
      Groove: { ...base, Sequence: seq([0, 0.35], [127, 0.62]) },
      Lift: { ...base, Clap: clap, Pad: pad, Sequence: seq([0, 0.5], [127, 0.8]), Riser: rise(65) },
      Drop: { ...base, Clap: clap, Ride: ride, Pad: pad, Lead: song, Sequence: seq([0, 0.78], [64, 0.95], [127, 0.82]) },
      'Drop B': { ...base, Clap: clap, Ride: ride, Pad: pad, Lead: song2, Sequence: seq([0, 0.85], [64, 0.7], [127, 1]) },
      Break: { Pad: pad, Bell: bell, Lead: song, Sequence: seq([0, 0.7], [64, 0.35], [127, 0.95]), Hat: drum(['................', '..x...x...x...x.'], { seed: 4 }), Clap: roll, Riser: rise(65) },
      Outro: { Kick: kick, Hat: hat, Perc: perc, Bass: bassA, Bell: bell, Pad: pad },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

// ---------------------------------------------------------------- 2. acid and iron, 136, A phrygian
function redline() {
  const key = { root: 9, scale: 'phrygian' };
  const line = acidBass({ key, seed: 1362, bpm: 136 });
  const p = compose({ key, mood: 'anxious', density: 0.6, seed: 1363, kick: FOUR, bass: line, styles: { chords: ['pad', 'swell'], lead: TALK, bells: ['callresponse', 'register', 'echo'], run: ['displace', 'ostinato', 'sequence'] } });
  // the line's own filter moves stay in its steps; a filter after it opens and closes the whole of it
  const acid = (...f) => clip(line, { auto: [ramp('d:fx0.cutoff', ...f)] });
  const low = (h) => (h.notes.some((n) => n % 12 === 9) ? 33 : 28 + (((Math.min(...h.notes) - 28) % 12) + 12) % 12);
  const under = { hits: Array.from({ length: 8 }, (_, b) => p.chords.hits.findLast((h) => h.step < b * 16 + 4) ?? p.chords.hits[0]).flatMap((h, b) => [[0, 3, 1], ...(b % 2 ? [[7, 1, 0.7]] : []), [b % 4 === 3 ? 10 : 11, 4, 0.85]].map(([s, len, vel]) => ({ step: b * 16 + s, notes: [low(h)], len, vel }))) };
  // the low stab answers the acid: only where the line leaves room, on the roots of the chords
  const beast = clip(under, { long: 4 });
  const siren = clip(p.lead), siren2 = clip(p.lead2);
  const iron = clip(p.bells);
  const bow = bed(p.chords, { auto: [ramp('tone', [0, 0.35], [127, 0.75])] });
  const kick = drum(['X...X...X...X...', 'X...X...X...X..o'], { human: 0, fill: 'X...X...X..xX.xx' });
  const clap = drum(['....x.......x...', '....x..-....x..-', '....x.......x...', '....x..-....x.2-'], { seed: 13 });
  const hat = drum(['ooxoooxoooxoooxo', 'ooxoooxoooxo2oxo'], { seed: 14 });
  const open = drum(['..x...x...x...x.'], { seed: 15 });
  const tom = drum(['...........o..x.', '......o....o..x.', '...........o..x.', '...x..x..x..x.xx'], { seed: 16 });
  const ride = drum(['x.x.x.x.x.x.x.x.'], { seed: 17 });
  const base = { Kick: kick, Hat: hat, Acid: acid([0, 1600], [64, 4000], [127, 3000]), Tom: tom, 'Bell iron': iron };
  return { report: p.report, ...project({
    bpm: 136, key: { root: 9, scale: 'phrygian' }, pump: { shape: 'tight' },
    tracks: [
      T('Kick', 'kick', 'hardx', { color: 0 }),
      T('Clap', 'snare', 'clapx', { sendB: 0.2, color: 1, fx: [['sat', { type: 0, drive: 0.4, out: -2, mix: 0.5 }]] }),
      T('Hat', 'hat', 'techx', { pan: 0.15, color: 2 }),
      T('Open', 'hat', 'openx', { duck: 0.3, params: { decay: 0.3 }, color: 2 }),
      T('Ride', 'hat', 'ridex', { mix: -4, pan: -0.2, duck: 0.5, color: 2 }),
      T('Tom', 'snare', 'tomx', { mix: -3, pan: -0.3, sendB: 0.2, color: 3 }),
      T('Acid', 'bass', 'acidx', { patch: BASS.redline, mix: 0.5, duck: 0.35, color: 4, fx: [['filter', { cutoff: 12000 }], ['delay', { time: 2, feedback: 0.36, damp: 4500, thin: 400, mode: 1, mix: 0.2 }]] }),
      T('Beast', 'bass', 'beastx', { patch: BASS.beast, mix: -1, duck: 0.75, sendB: 0.12, color: 13 }),
      T('Bell iron', 'chord', 'fmkeysx', { patch: BELL.iron, mix: -2, pan: 0.3, sendA: 0.25, sendB: 0.25, duck: 0.3, color: 11 }),
      T('Siren', 'lead', 'alienx', { patch: LEAD.siren, mix: -1, sendA: 0.35, sendB: 0.4, duck: 0.4, color: 7, lfos: [{ target: 'pan', shape: 'sine', rate: 32, depth: 0.4 }] }),
      T('Bow', 'chord', 'bowx', { patch: PAD.bowed, mix: -5, duck: 0.6, sendB: 0.4, color: 9 }),
      riser({ mix: -8 }),
    ],
    sections: {
      Intro: { Kick: kick, Hat: hat, Tom: tom, Acid: acid([0, 350], [127, 1600]) },
      Groove: { ...base, Clap: clap, Open: open },
      Lift: { ...base, Clap: clap, Open: open, Bow: bow, Acid: acid([0, 2500], [127, 9000]), Riser: rise(69) },
      Drop: { ...base, Clap: clap, Open: open, Ride: ride, Beast: beast, Siren: siren, Bow: bow, Acid: acid([0, 9000], [96, 6000], [127, 12000]) },
      'Drop B': { ...base, Clap: clap, Open: open, Ride: ride, Beast: beast, Siren: siren2, Bow: bow, Acid: acid([0, 12000], [127, 12000]) },
      Break: { Acid: acid([0, 5000], [48, 500], [127, 12000]), Bow: bow, Siren: siren, 'Bell iron': iron, Clap: roll, Riser: rise(69) },
      Outro: { Kick: kick, Hat: hat, Open: open, Tom: tom, Acid: acid([0, 5000], [127, 350]), 'Bell iron': iron },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

/** What Paper Moon was asked for; a reel shows the takes. */
export const PAPERMOON = { key: { root: 7, scale: 'major' }, mood: 'nostalgic', density: 0.55, seed: 1323, kick: [0, 10], styles: { bass: ['walk', 'kick', 'pulse'], chords: ['push', 'pulse'], lead: TALK, bells: ['callresponse', 'arp', 'echo'], run: ['arp', 'sequence'] } };

// ---------------------------------------------------------------- 3. two-step with worn tape, 132, G major / E minor
function papermoon() {
  const p = compose(PAPERMOON);
  const tape = clip(p.chords, { long: 3, auto: [ramp('tone', [0, 0.55], [64, 0.78], [127, 0.6])] });
  const tapeSoft = bed(p.chords, { auto: [ramp('tone', [0, 0.35], [127, 0.6])] });
  const bassA = clip(p.bass), flute = clip(p.lead), flute2 = clip(p.lead2), kal = clip(p.bells);
  const kick = drum(['X.........x.....', 'X.....o...x.....', 'X.........x.....', 'X..o......x..o..'], { human: 0.04 });
  const snare = drum(['....X.......X...', '....X..-....X.-.', '....X.......X..-', '....X..-.-..X.2-'], { seed: 23, late: 0.06 });
  const hat = drum(['x.o-x.ox.-x.o-x.', 'x.o-x.ox.-xo2-x.'], { seed: 24, loose: 0.1 });
  const shaker = drum(['-o-x-o-x-o-x-o-x'], { seed: 25, loose: 0.12 });
  const rim = drum(['...x..x...-..x..', '.-.x..x..x...x..'], { seed: 26, len: 96 });
  const open = drum(['......x.......x.', '......x.......x-'], { seed: 27 });
  const pad = bed(p.chords, { vel: 0.6 });
  const base = { Kick: kick, Snare: snare, Hat: hat, Shaker: shaker, Rim: rim, Bass: bassA, Tape: tape };
  return { report: p.report, ...project({
    bpm: 132, swing: 0.2, key: { root: 7, scale: 'major' }, pump: { shape: 'soft', len: 4 },
    tracks: [
      T('Kick', 'kick', '909x', { color: 0 }),
      T('Snare', 'snare', '909x', { sendB: 0.14, color: 1 }),
      T('Hat', 'hat', '909x', { pan: 0.18, color: 2 }),
      T('Open', 'hat', 'openx', { params: { decay: 0.28 }, color: 2 }),
      T('Shaker', 'hat', 'shakerx', { mix: -3, pan: -0.25, color: 2 }),
      T('Rim', 'snare', 'rimx', { mix: -4, pan: -0.3, sendA: 0.22, sendB: 0.2, color: 3 }),
      T('Bass', 'bass', 'vowelx', { patch: BASS.talker, duck: 0.6, color: 4 }),
      T('Tape', 'chord', 'tapex', { patch: PAD.tape, mix: 1.5, duck: 0.4, sendB: 0.2, sendA: 0.1, color: 9, fx: [['phaser', { rate: 0.12, depth: 2.5, base: 300, mix: 0.3 }]] }),
      T('Choir', 'chord', 'choirx', { patch: PAD.choir, mix: -4, duck: 0.5, sendB: 0.35, color: 9 }),
      T('Bell', 'chord', 'fmkeysx', { patch: BELL.kalimba, mix: -1, duck: 0.2, sendA: 0.28, sendB: 0.22, pan: 0.22, color: 11 }),
      T('Flute', 'lead', 'flutex', { patch: LEAD.flute, mix: 0.5, duck: 0.2, sendA: 0.22, sendB: 0.35, color: 13 }),
      riser({ mix: -12 }),
    ],
    sections: {
      Intro: { Tape: tapeSoft, Shaker: shaker, Rim: rim, Bell: kal, Choir: pad },
      Groove: { ...base, Bell: kal },
      Lift: { ...base, Open: open, Choir: pad, Flute: flute },
      Drop: { ...base, Open: open, Choir: pad, Flute: flute, Bell: kal },
      'Drop B': { ...base, Open: open, Choir: pad, Flute: flute2, Bell: kal },
      Break: { Tape: tapeSoft, Choir: pad, Flute: flute, Bell: kal, Shaker: shaker, Snare: roll, Riser: rise(62) },
      Outro: { Kick: kick, Snare: snare, Hat: hat, Shaker: shaker, Tape: tapeSoft, Bass: bassA, Bell: kal },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

// ---------------------------------------------------------------- 4. dub techno, 122, D minor
function deepwell() {
  const p = compose({ key: { root: 2, scale: M }, mood: 'hypnotic', density: 0.45, seed: 1224, kick: FOUR, styles: { bass: ['drone', 'walk', 'kick'], chords: ['push', 'pulse'], lead: ['callresponse', 'question', 'echo', 'fragments', 'register', 'modulate'], bells: ['fragments', 'echo', 'callresponse'], run: ['arp'] } });
  const stab = (o) => clip(p.chords, { long: 1, ...o });
  const bassA = clip(p.bass), temple = clip(p.bells), flute = clip(p.lead), flute2 = clip(p.lead2);
  const grains = bed(p.chords, { auto: [ramp('tone', [0, 0.35], [80, 0.75], [127, 0.45])] });
  const kick = drum(['X...X...X...X...'], { human: 0 });
  const hat = drum(['..o-..x-..o-..x-', '..o-..x-..o-.-xo'], { seed: 34, loose: 0.06 });
  const open = drum(['..x...x...x...x.'], { seed: 35 });
  const rim = drum(['.......o.....x..', '...o.........x.-'], { seed: 36, len: 96 });
  const clap = drum(['....x.......x...'], { seed: 37, late: 0.08 });
  const shaker = drum(['-ox--ox--ox--ox-'], { seed: 38, loose: 0.1 });
  const wide = ramp('tone', [0, 0.45], [64, 0.8], [127, 0.5]);
  return { report: p.report, ...project({
    bpm: 122, swing: 0.08, key: { root: 2, scale: M }, pump: { shape: 'late' },
    tracks: [
      T('Kick', 'kick', 'deepx', { color: 0 }),
      T('Clap', 'snare', 'clapx', { mix: -2, sendB: 0.35, params: { tone: 0.7 }, color: 1 }),
      T('Hat', 'hat', '909x', { pan: 0.15, color: 2 }),
      T('Open', 'hat', 'openx', { mix: -2, duck: 0.4, params: { decay: 0.3, tone: 0.8 }, color: 2 }),
      T('Shaker', 'hat', 'shakerx', { mix: -4, pan: -0.2, color: 2 }),
      T('Rim', 'snare', 'rimx', { mix: -3, pan: -0.25, color: 3, fx: [['delay', { time: 2, feedback: 0.55, damp: 3000, thin: 500, color: 1800, focus: 6, drift: 0.6, mode: 1, tape: 0.4, mix: 0.4 }]] }),
      T('Bass', 'bass', 'subx', { patch: BASS.well, duck: 0.65, color: 4 }),
      T('Stab', 'chord', 'stabx', { patch: PAD.dub, mix: 1.5, duck: 0.35, color: 9, fx: [['delay', { time: 3, feedback: 0.66, damp: 2600, thin: 240, color: 900, focus: 5, drift: 0.8, mode: 1, tape: 0.5, mix: 0.48 }], ['reverb', { type: 2, decay: 4.5, lowcut: 260, highcut: 3800, bloom: 1400, bloomAmt: 3, mix: 0.28 }]], lfos: [{ target: 'tone', shape: 'sine', rate: 128, depth: 0.25 }] }),
      T('Grains', 'chord', 'grainx', { patch: PAD.grains, mix: -4, duck: 0.6, sendB: 0.35, color: 9 }),
      T('Bell', 'chord', 'fmkeysx', { patch: BELL.temple, mix: -2, sendA: 0.35, sendB: 0.4, pan: 0.25, duck: 0.2, color: 11 }),
      T('Flute', 'lead', 'flutex', { patch: LEAD.flute, mix: -1.5, sendA: 0.4, sendB: 0.5, duck: 0.25, color: 13 }),
      riser({ mix: -13 }),
    ],
    sections: {
      Intro: { Kick: kick, Hat: hat, Stab: stab({ auto: [ramp('tone', [0, 0.2], [127, 0.5])] }), Rim: rim },
      Groove: { Kick: kick, Hat: hat, Open: open, Rim: rim, Bass: bassA, Stab: stab({ auto: [wide] }) },
      Lift: { Kick: kick, Hat: hat, Open: open, Shaker: shaker, Clap: clap, Rim: rim, Bass: bassA, Stab: stab({ auto: [wide] }), Bell: temple, Grains: grains },
      Drop: { Kick: kick, Hat: hat, Open: open, Shaker: shaker, Clap: clap, Rim: rim, Bass: bassA, Stab: stab({ auto: [ramp('tone', [0, 0.6], [64, 1], [127, 0.6])] }), Bell: temple, Grains: grains, Flute: flute },
      'Drop B': { Kick: kick, Hat: hat, Open: open, Shaker: shaker, Clap: clap, Rim: rim, Bass: bassA, Stab: stab({ auto: [ramp('tone', [0, 1], [64, 0.7], [127, 1])] }), Bell: temple, Grains: grains, Flute: flute2 },
      Break: { Stab: stab({ auto: [ramp('tone', [0, 0.7], [64, 0.3], [127, 0.9])] }), Grains: grains, Bell: temple, Flute: flute, Shaker: shaker, Riser: rise(62) },
      Outro: { Kick: kick, Hat: hat, Rim: rim, Bass: bassA, Stab: stab({ auto: [ramp('tone', [0, 0.6], [127, 0.2])] }), Bell: temple },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

// ---------------------------------------------------------------- 5. broken beat, 140, G minor
function glassteeth() {
  const p = compose({ key: { root: 7, scale: M }, mood: 'anxious', density: 0.6, seed: 1405, kick: [0, 3, 10], styles: { bass: ['kick', 'walk', 'pulse', 'drone'], chords: ['pad', 'swell'], lead: TALK, bells: ['callresponse', 'echo', 'question'], run: ['displace', 'sequence', 'arp'] } });
  const reese = clip(p.bass, { auto: [ramp('tone', [0, 0.5], [16, 0.85], [32, 0.45], [56, 0.95], [64, 0.5], [96, 0.9], [127, 0.6])] });
  const signal = clip(p.lead), signal2 = clip(p.lead2), frost = clip(p.bells);
  const pad = bed(p.chords, { auto: [ramp('tone', [0, 0.5], [64, 0.8], [127, 0.6])] });
  const seq = clip(p.run, { long: 2, auto: [ramp('tone', [0, 0.45], [127, 0.85])] });
  const kick = drum(['X..x......x.....', 'X.........xo....', 'X..x......x..o..', 'X.....x...xo....'], { human: 0.04 });
  const snare = drum(['....X..-.-..X..-', '....X..-.o..X.-.', '....X..-.-..X..-', '....X..o.-.oX.23'], { seed: 43 });
  const hat = drum(['x-o-x-o-x-o-x-o-', 'x-o-x-oox-o2x-o-'], { seed: 44, loose: 0.06 });
  const ride = drum(['x...x...x...x...', 'x...x...x...x.o.'], { seed: 45 });
  const conga = drum(['..o..-o...o..o..', '..o..-o..-o..oo.'], { seed: 46, len: 96, loose: 0.1 });
  const base = { Kick: kick, Snare: snare, Hat: hat, Conga: conga, Reese: reese };
  return { report: p.report, ...project({
    bpm: 140, swing: 0.06, key: { root: 7, scale: M }, pump: { shape: 'tight' },
    tracks: [
      T('Kick', 'kick', '909x', { color: 0 }),
      T('Snare', 'snare', '909x', { mix: 1, sendB: 0.12, color: 1, fx: [['comp', { threshold: -24, ratio: 4, attack: 8, release: 120, makeup: 4 }]] }),
      T('Hat', 'hat', 'techx', { pan: 0.15, color: 2 }),
      T('Ride', 'hat', 'ridex', { mix: -3, pan: -0.2, color: 2 }),
      T('Conga', 'snare', 'congax', { mix: -5, pan: -0.35, sendA: 0.15, color: 3 }),
      T('Reese', 'bass', 'reesex', { patch: BASS.teeth, duck: 0.65, color: 4 }),
      T('Sequence', 'lead', 'digitalx', { patch: LEAD.sequence, mix: -1.5, duck: 0.35, sendB: 0.2, color: 7, fx: [['delay', { time: 2, feedback: 0.4, damp: 5000, thin: 400, mode: 1, mix: 0.25 }]], lfos: [{ target: 'pan', shape: 'sine', rate: 16, depth: 0.35 }] }),
      T('Signal', 'lead', 'alienx', { patch: LEAD.signal, mix: 0, duck: 0.3, sendA: 0.3, sendB: 0.3, color: 13 }),
      T('Bowed', 'chord', 'bowx', { patch: PAD.bowed, mix: -4, duck: 0.45, sendB: 0.35, color: 9 }),
      T('Bell', 'chord', 'fmkeysx', { patch: BELL.frost, mix: -1.5, sendA: 0.3, sendB: 0.35, pan: 0.25, color: 11 }),
      riser({ mix: -9 }),
    ],
    sections: {
      Intro: { Bowed: pad, Bell: frost, Hat: hat, Conga: conga, Sequence: seq },
      Groove: { ...base, Bell: frost },
      Lift: { ...base, Bell: frost, Bowed: pad, Sequence: seq, Riser: rise(67) },
      Drop: { ...base, Ride: ride, Bowed: pad, Bell: frost, Sequence: seq, Signal: signal },
      'Drop B': { ...base, Ride: ride, Bowed: pad, Bell: frost, Sequence: seq, Signal: signal2 },
      Break: { Bowed: pad, Bell: frost, Signal: signal, Conga: conga, Snare: roll, Riser: rise(67) },
      Outro: { ...base, Bell: frost, Bowed: pad },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

// ---------------------------------------------------------------- 6. house for the first of January, 124, C minor
function firstlight() {
  const p = compose({ key: { root: 0, scale: M }, mood: 'nostalgic', density: 0.62, seed: 1246, kick: FOUR, styles: { bass: ['kick', 'pulse', 'walk'], chords: ['push', 'pulse'], lead: ['callresponse', 'question', 'sequence', 'register', 'displace'], bells: ['arp', 'callresponse', 'echo'], run: ['arp'] } });
  const stab = clip(p.chords, { long: 2, auto: [ramp('tone', [0, 0.6], [127, 0.9])] });
  const bassA = clip(p.bass), hook = clip(p.lead), hook2 = clip(p.lead2), bell = clip(p.bells);
  const pad = bed(p.chords, { auto: [ramp('tone', [0, 0.5], [127, 0.8])] });
  const kick = drum(['X...X...X...X...'], { human: 0, fill: 'X...X...X...X.x.' });
  const clap = drum(['....x.......x...', '....x.......x.-.', '....x.......x...', '....x..-....x.-2'], { seed: 53 });
  const hat = drum(['o-.-o-.-o-.-o-.-', 'o-.-o-.-o-.oo-.-'], { seed: 54 });
  const open = drum(['..X...X...X...X.'], { seed: 55 });
  const shaker = drum(['xoxoxoxoxoxoxoxo'], { seed: 56, loose: 0.05 });
  const conga = drum(['...o..x....o.x..', '.-.o..x..-.o.xo.'], { seed: 57, loose: 0.08 });
  const base = { Kick: kick, Hat: hat, Open: open, Conga: conga, Bass: bassA, Clap: clap };
  return { report: p.report, ...project({
    bpm: 124, swing: 0.1, key: { root: 0, scale: M }, pump: { shape: 'pump' },
    tracks: [
      T('Kick', 'kick', '909x', { color: 0 }),
      T('Clap', 'snare', 'clapx', { sendB: 0.16, color: 1 }),
      T('Hat', 'hat', '909x', { pan: 0.1, color: 2 }),
      T('Open', 'hat', 'openx', { mix: 0.5, duck: 0.4, params: { decay: 0.35 }, color: 2 }),
      T('Shaker', 'hat', 'shakerx', { mix: -3, pan: -0.2, duck: 0.4, color: 2 }),
      T('Conga', 'snare', 'congax', { mix: -4, pan: 0.3, sendB: 0.15, color: 3 }),
      T('Bass', 'bass', 'sawx', { patch: BASS.rubber, duck: 0.6, color: 4 }),
      T('Brass', 'chord', 'brassx', { patch: PAD.brass, mix: 1, duck: 0.5, sendB: 0.2, sendA: 0.12, color: 9 }),
      T('Pad', 'chord', 'ensemblex', { patch: PAD.choir, mix: -4, duck: 0.75, sendB: 0.3, color: 9 }),
      T('Bell', 'chord', 'fmkeysx', { patch: BELL.kalimba, mix: -1.5, pan: -0.2, sendA: 0.3, sendB: 0.25, duck: 0.25, color: 11 }),
      T('Hook', 'lead', 'digitalx', { patch: LEAD.sunrise, mix: 1.5, duck: 0.4, sendA: 0.2, sendB: 0.25, color: 13 }),
      riser(),
    ],
    sections: {
      Intro: { Kick: kick, Hat: hat, Conga: conga, Bell: bell },
      Groove: { ...base, Bell: bell },
      Lift: { ...base, Shaker: shaker, Brass: stab, Bell: bell, Pad: pad, Riser: rise(67) },
      Drop: { ...base, Shaker: shaker, Brass: stab, Pad: pad, Bell: bell, Hook: hook },
      'Drop B': { ...base, Shaker: shaker, Brass: stab, Pad: pad, Bell: bell, Hook: hook2 },
      Break: { Pad: pad, Bell: bell, Hook: hook, Shaker: shaker, Clap: roll, Riser: rise(67) },
      Outro: { ...base, Brass: stab, Bell: bell },
    },
    song: ['Intro', 'Groove', 'Lift', 'Drop', 'Break', 'Drop B', 'Drop', 'Outro'],
  }) };
}

export const BEATS = {
  undertow: { title: 'Undertow', make: undertow }, redline: { title: 'Red Line', make: redline }, papermoon: { title: 'Paper Moon', make: papermoon },
  deepwell: { title: 'Deep Well', make: deepwell }, glassteeth: { title: 'Glass Teeth', make: glassteeth }, firstlight: { title: 'First Light', make: firstlight },
  ...HOWTO,
};
