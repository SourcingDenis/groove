// The beats of the "how to" reels. A scene is one stage of the lesson, written by hand: what the reel draws is what these
// lines say. 'Drop' is the finished groove (the levels are set on it, see balance.js), so every track plays in it.
import { T, drum, notes, ramp, project } from './lib.js';
import { BASS, PAD, RISE } from './sounds.js';

const FOUR = 'X...X...X...X...';
const even = { human: 0 };
const kick = drum([FOUR], even), clap = drum(['....x.......x...'], even), open = drum(['..x...x...x...x.'], even);
/** One or two bars of a bass line, round and round: [step, note, length, strength]. */
const riff = (list, bars = 1, o = {}) => notes(Array.from({ length: 8 / bars }, (_, k) => list.map(([s, n, l = 1, v = 0.85]) => [s + k * bars * 16, n, l, v])).flat(), o);
const song = ['Drop'];
const key = (root) => ({ root, scale: 'minor' });
const K = (o) => T('Kick', 'kick', '909x', { color: 0, ...o });
const C = (o) => T('Clap', 'snare', 'clapx', { sendB: 0.14, color: 1, ...o });
const H = (o) => T('Hat', 'hat', '909x', { pan: 0.1, color: 2, ...o });
const O = (o) => T('Open', 'hat', 'openx', { duck: 0.3, params: { decay: 0.3 }, color: 2, ...o });
const P = (o) => T('Conga', 'snare', 'congax', { mix: -2, pan: -0.25, sendB: 0.1, color: 3, ...o });
const B = (o) => T('Bass', 'bass', 'sawx', { patch: BASS.rubber, duck: 0.35, color: 4, ...o });
const S = (o) => T('Stab', 'chord', 'stabx', { patch: PAD.dub, duck: 0.4, sendA: 0.18, sendB: 0.2, color: 5, ...o });

// 1. a rolling bass line, G minor
function bass() {
  const G = 31, hat = drum(['o.-.o.-.o.-.o.-.'], even), conga = drum(['...o..x....o..x.', '...o..x..-.o.xo.'], even);
  const off = [2, 6, 10, 14], pairs = (last = []) => off.flatMap((s) => [[s, G, 1, 0.95], [s + 1, G, 1, 0.6]]).map((x) => last.find((y) => y[0] === x[0]) ?? x);
  const roll = riff(pairs([[14, G + 3, 1, 0.95], [15, G - 2, 1, 0.75]]));
  const stab = riff([[3, [55, 58, 62], 1, 0.8], [10, [55, 58, 62], 1, 0.6], [19, [55, 58, 62], 1, 0.8], [29, [53, 57, 60], 1, 0.7]], 2);
  return project({ bpm: 126, key: key(7), pump: { shape: 'tight' }, song, tracks: [K(), C(), H(), O(), P(), B(), S()], sections: {
    Flat: { Kick: kick, Hat: hat, Bass: riff([0, 4, 8, 12].map((s) => [s, G, 3, 0.85])) },
    Kick: { Kick: kick },
    Off: { Kick: kick, Bass: riff(off.map((s) => [s, G, 1, 0.95])) },
    Pairs: { Kick: kick, Bass: riff(pairs()) },
    Gap: { Kick: kick, Hat: hat, Bass: riff(pairs()) },
    Turn: { Kick: kick, Hat: hat, Clap: clap, Bass: roll },
    Drop: { Kick: kick, Hat: hat, Clap: clap, Open: open, Conga: conga, Bass: roll, Stab: stab },
  } });
}

// 2. eight bars of drums that change, A minor
function drums() {
  const A = 33, hat = drum(['x.x.x.x.x.x.x.x.'], even), hatG = drum(['x-x.x-x.x-x.x-x-'], even);
  const clapG = drum(['....x..-.-..x..-'], even), conga = drum('x..x..o.x.o.'.repeat(11).slice(0, 128).match(/.{16}/g), even); // twelve steps, written out over the eight bars
  const drop = drum([FOUR, FOUR, FOUR, 'X...X...X.......'], even);
  const full = drum([FOUR, FOUR, FOUR, 'X...X...X.......', FOUR, FOUR, FOUR, 'X...X...X..X..X.'], even);
  const clapF = drum([...Array(7).fill('....x..-.-..x..-'), '....x..-x.x.xxxx'], even);
  const line = riff([[2, A, 1, 0.95], [3, A, 1, 0.6], [6, A, 1, 0.9], [10, A, 1, 0.95], [11, A + 3, 1, 0.7], [14, A - 2, 1, 0.9]]);
  return project({ bpm: 126, key: key(9), pump: { shape: 'tight' }, song, tracks: [K(), C(), H(), P({ mix: 1 }), O(), B()], sections: {
    Loop: { Kick: kick, Clap: clap, Hat: hat },
    Ghost: { Kick: kick, Clap: clapG, Hat: hatG },
    Twelve: { Kick: kick, Clap: clapG, Hat: hatG, Conga: conga },
    Fourth: { Kick: drop, Clap: clapG, Hat: hatG, Conga: conga },
    Eighth: { Kick: full, Clap: clapF, Hat: hatG, Conga: conga },
    Drop: { Kick: full, Clap: clapF, Hat: hatG, Conga: conga, Open: open, Bass: line },
  } });
}

// 3. the kick and the bass share the low end, F minor; the same line on two tracks, one of them ducked
function sidechain() {
  const F = 29, long = riff([[0, F, 4, 0.9], [4, F, 4, 0.9], [8, F, 4, 0.9], [12, F + 3, 4, 0.9]]), moved = riff([[2, F, 1, 0.9], [6, F, 1, 0.9], [10, F, 1, 0.9], [14, F + 3, 1, 0.9]]);
  const patch = { ...BASS.rubber, decay: 0.4, sustain: 0.75, release: 0.05 };
  const hat = drum(['o.-.o.-.o.-.o.-.'], even), stab = riff([[6, [56, 60, 63], 1, 0.8], [13, [56, 60, 63], 1, 0.6], [22, [56, 60, 63], 1, 0.8], [27, [55, 58, 61], 1, 0.7]], 2);
  return project({ bpm: 126, key: key(5), pump: { shape: 'pump' }, song, tracks: [K(), C(), H(), O(), B({ patch, duck: 0 }), T('Ducked', 'bass', 'sawx', { patch, duck: 1, color: 4 }), S()], sections: {
    Clash: { Kick: kick, Bass: long },
    Moved: { Kick: kick, Bass: moved },
    Duck: { Kick: kick, Ducked: long },
    Before: { Kick: kick, Clap: clap, Hat: hat, Bass: long },
    Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Bass: long, Ducked: long, Stab: stab },
  } });
}

// 4. the same drums straight and with a feel; swing belongs to the project, so there are two
const LATE = 0.1; // of a step: 12 ms at 124
function swing(amount) {
  const D = 26 + 12, flat = drum(['xxxxxxxxxxxxxxxx'], even), feel = drum(['x-o-x-o-x-o-x-o-'], even), ghosts = drum(['...-.-.o...-.-.o'], even);
  const late = drum(['....x.......x...'], { ...even, late: LATE });
  const line = riff([[2, D, 1, 0.9], [3, D, 1, 0.6], [7, D + 3, 1, 0.8], [10, D, 1, 0.9], [11, D, 1, 0.6], [15, D - 2, 1, 0.8]]);
  return project({ bpm: 124, swing: amount, key: key(2), pump: { shape: 'tight' }, song, tracks: [K(), C(), T('Rim', 'snare', 'rimx', { mix: 0, pan: -0.2, sendB: 0.12, color: 3 }), H({ mix: 2 }), O(), B({ mix: -1 })], sections: {
    Robot: { Kick: kick, Clap: clap, Hat: flat },
    Loud: { Kick: kick, Clap: clap, Hat: feel },
    Ghost: { Kick: kick, Clap: clap, Hat: feel, Rim: ghosts },
    Late: { Kick: kick, Clap: late, Hat: feel, Rim: ghosts },
    Drop: { Kick: kick, Clap: late, Hat: feel, Rim: ghosts, Open: open, Bass: line },
  } });
}

// 5. one loop, taken apart and given back, A minor
function drop() {
  const A = 33, list = [[2, A], [3, A, 1, 0.6], [6, A], [7, A, 1, 0.6], [10, A], [11, A + 3, 1, 0.8], [14, A - 2], [15, A, 1, 0.6]];
  const st = [[3, [57, 60, 64], 1, 0.85], [6, [57, 60, 64], 1, 0.6], [19, [57, 60, 64], 1, 0.85], [26, [55, 59, 62], 1, 0.75]];
  const hat = drum(['x-o-x-o-x-o-x-o-'], even), conga = drum(['...o..x....o..x.', '...o..x..-.o.xo.'], even), ride = drum(['x.x.x.x.x.x.x.x.'], even);
  const roll = drum(['x...x...x...x...', 'x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'xxxxxxxx2222....'], { ...even, bars: 4, len: 64, ramp: [0.35, 1] });
  return project({ bpm: 128, key: key(9), pump: { shape: 'pump' }, song, tracks: [K(), C(), H(), O(), P(), B({ duck: 0.5 }), S({ mix: 1 }), T('Ride', 'hat', 'ridex', { mix: -2, duck: 0.4, color: 2 }), T('Roll', 'snare', '909x', { sendB: 0.2, mix: 1, color: 1 }), T('Riser', 'lead', 'squarex', { patch: RISE, mix: -5, sendB: 0.2, color: 6 })], sections: {
    Loop: { Kick: kick, Clap: clap, Hat: hat, Conga: conga, Bass: riff(list), Stab: riff(st, 2) },
    Filter: { Bass: riff(list, 1, { auto: [ramp('tone', [0, 0.5], [30, 0.02], [127, 0.02])] }), Stab: riff(st, 2) },
    Build: { Stab: riff(st, 2, { auto: [ramp('tone', [0, 0.5], [60, 1], [127, 1])] }), Roll: roll, Riser: notes([[0, 57, 60, 0.8]], { len: 64, auto: [ramp('vol', [0, -40], [59, -12]), ramp('tone', [0, 0.2], [59, 1])] }) },
    Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Conga: conga, Ride: ride, Bass: riff(list), Stab: riff(st, 2), Roll: roll, Riser: notes([[0, 57, 60, 0.8]], { len: 64 }) },
  } });
}

// 6. old skool house drums, five layers; 64% swing in drum machine terms: a second 16th comes 0.28 of a step late
export const OLDSKOOL = { bpm: 125, swing: 0.42 };
function oldskool() {
  const all = {
    Kick: kick, Clap: clap,
    Loop: drum(['xo.ox.ooxo.ox.oo'], even),
    Hat: open,
    Ghost: drum(['.......o.o.....o'], even),
  };
  return project({ ...OLDSKOOL, key: key(9), pump: { shape: 'tight' }, song, tracks: [K(), C(), T('Loop', 'hat', '909x', { mix: -3, pan: 0.15, color: 2 }), T('Hat', 'hat', 'openx', { duck: 0.2, params: { decay: 0.3 }, color: 2 }), T('Ghost', 'snare', 'rimx', { mix: -2, pan: -0.2, sendB: 0.12, color: 3 })], sections: { Drop: all } });
}

// ---------------------------------------------------------------- beds for the voices (beats/voice.js)
const eightBars = (roots, line) => notes(Array.from({ length: 8 }, (_, b) => line.map(([s, up, l = 1, v = 0.85]) => [b * 16 + s, roots[b % roots.length] + up, l, v])).flat());
const pads = (chords) => notes(Array.from({ length: 8 }, (_, b) => [b * 16, chords[b % chords.length], 15, 0.7]));
const bedHat = drum(['..o...o...o...o.'], even);
// A minor, F, C, G: the bass and the pad play what the vocoder sings
function vocHook() {
  const line = [[2, 0, 1, 0.9], [3, 0, 1, 0.6], [6, 0], [7, 12, 1, 0.6], [10, 0], [11, 0, 1, 0.6], [14, 12, 1, 0.8]], hat = drum(['x-o-x-o-x-o-x-o-'], even);
  return project({ bpm: 124, key: key(9), pump: { shape: 'pump' }, song, tracks: [K(), C(), H(), O(), B({ duck: 0.5 }), T('Pad', 'chord', 'padx', { patch: PAD.choir, mix: -3, duck: 0.8, sendB: 0.3, color: 5 })], sections: {
    Bed: { Kick: kick, Hat: bedHat }, Bass: { Kick: kick, Hat: bedHat, Bass: eightBars([33], line) },
    Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Bass: eightBars([33, 29, 36, 31], line), Pad: pads([[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]]) },
  } });
}
function vocLine() {
  const E = 28, hat = drum(['x-o-x-o-x-o-x-o-'], even), conga = drum(['...o..x....o..x.'], even);
  // the bass answers in the half of the bar that the words leave
  const bass = riff([[2, E, 1, 0.8], [10, E, 1, 0.95], [11, E, 1, 0.6], [12, E + 3, 1, 0.8], [14, E, 1, 0.9], [15, E - 2 + 12, 1, 0.7]]);
  return project({ bpm: 126, key: key(4), pump: { shape: 'tight' }, song, tracks: [K(), C(), H(), O(), P(), B()], sections: {
    Bed: { Kick: kick, Hat: bedHat }, Groove: { Kick: kick, Clap: clap, Hat: hat, Bass: bass }, Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Conga: conga, Bass: bass },
  } });
}
function vocChop() {
  const A = 33, hat = drum(['x-xox-xox-xox-xo'], even), bass = riff([[0, A, 1, 0.7], [3, A], [6, A + 3], [8, A, 1, 0.7], [11, A], [14, A - 2]]);
  const stab = riff([[4, [57, 60, 64, 67], 1, 0.7], [11, [57, 60, 64, 67], 1, 0.8], [20, [53, 57, 60, 64], 1, 0.7], [27, [55, 59, 62, 65], 1, 0.8]], 2);
  return project({ bpm: 128, swing: 0.12, key: key(9), pump: { shape: 'pump' }, song, tracks: [K(), C(), H(), O(), B({ duck: 0.55 }), S({ mix: -1 })], sections: {
    Bed: { Kick: kick, Hat: bedHat }, Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Bass: bass, Stab: stab },
  } });
}
function vocDark() {
  const F = 29, hat = drum(['..x...x...x...x.'], even), perc = drum(['...o..o....o..-.', '...o..o...-o..oo'], even), ride = drum(['x.x.x.x.x.x.x.x.'], even);
  const low = riff([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map((s) => [s, F, 1, s % 4 === 2 ? 0.95 : 0.65]));
  return project({ bpm: 130, key: key(5), pump: { shape: 'tight' }, song, tracks: [K({}), C(), H(), P({ mix: -4 }), T('Ride', 'hat', 'ridex', { mix: -4, duck: 0.4, color: 2 }), T('Bass', 'bass', 'subx', { patch: BASS.well, duck: 0.6, color: 4 })], sections: {
    Bed: { Kick: kick, Hat: hat }, Low: { Kick: kick, Hat: hat, Bass: low }, Drop: { Kick: kick, Clap: clap, Hat: hat, Conga: perc, Ride: ride, Bass: low },
  } });
}
function vocWord() {
  const G = 31, hat = drum(['x-o-x-o-x-o-x-o-'], even), bass = riff([[2, G], [3, G, 1, 0.6], [6, G], [7, G, 1, 0.6], [10, G + 3], [11, G, 1, 0.6], [14, G - 2], [15, G, 1, 0.6]]);
  const stab = riff([[3, [55, 58, 62], 1, 0.8], [10, [55, 58, 62], 1, 0.6]]);
  return project({ bpm: 130, key: key(7), pump: { shape: 'pump' }, song, tracks: [K(), C(), H(), O(), B({ duck: 0.5 }), S()], sections: {
    Bed: { Kick: kick, Hat: bedHat }, Drop: { Kick: kick, Clap: clap, Hat: hat, Open: open, Bass: bass, Stab: stab },
  } });
}

const of = (title, make) => ({ title, make: () => ({ report: [], ...make() }) });
export const HOWTO = {
  'how-bass': of('Rolling bassline', bass), 'how-drums': of('Drums that change', drums), 'how-sidechain': of('Kick and bass', sidechain),
  'how-robot': of('Straight drums', () => swing(0)), 'how-swing': of('Swung drums', () => swing(0.33)), 'how-drop': of('Loop to drop', drop), 'how-oldskool': of('Old skool house', oldskool),
  'voc-hook': of('Vocoder hook', vocHook), 'voc-line': of('Vocal line', vocLine), 'voc-chop': of('Vocal chop', vocChop), 'voc-dark': of('Dark voice', vocDark), 'voc-word': of('One word', vocWord),
};
