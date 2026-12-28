// "How to make a vocoder hook": a flat voice, put on the grid, then sung by a chord. The bars below are the bands of the voice that is heard.
import { C, clamp, font } from './kit.js';
import { lesson } from './howto.js';

const BANDS = 30, LEN = 2048, win = Float32Array.from({ length: LEN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / LEN));
/** how loud thirty bands from 100 Hz to 8 kHz are, 0..1 */
function bands(x) {
  return Array.from({ length: BANDS }, (_, b) => {
    let best = 0;
    for (const q of [0.2, 0.5, 0.8]) { const w = (2 * Math.PI * 100 * 80 ** ((b + q) / BANDS)) / 44100; let re = 0, im = 0; for (let i = 0; i < LEN; i++) { const v = x[i] * win[i]; re += v * Math.cos(w * i); im += v * Math.sin(w * i); } best = Math.max(best, Math.hypot(re, im) / LEN); }
    return clamp((20 * Math.log10(best + 1e-7) + 78 + b * 0.5) / 52);
  });
}
const voice = (_, t) => t === 'Voice';
export default () => lesson({
  beat: 'voc-hook', cover: ['How to make', 'a vocoder', 'hook'], bottom: 1130,
  gains: (n) => (n === 'Voice' ? 1.3 : 0.75),
  lanes: [{ track: 'Kick', label: 'KICK', color: C.blue, grow: 0.8 }, { track: 'Voice', label: 'VOICE', color: C.amber, words: 90, grow: 1.1 }, { track: 'Chord', label: 'SYNTH CHORD', name: true, color: C.purple, pitch: [47, 68], grow: 1.6 }],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Bed', voice: 'plain', from: 0, title: ['How to make', 'a vocoder', 'hook'], marks: { vocoder: C.amber }, note: 'This is just a voice talking.' },
    { kind: 'step', bars: 1, scene: 'Bed', voice: 'flat', from: 0, title: ['Say it all', 'on one note'], fresh: voice, note: 'Flat and boring is good here.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'grid', from: 0, title: ['Put words', 'on the grid'], fresh: voice, note: 'Now it has a rhythm.' },
    { kind: 'step', bars: 2, scene: 'Bass', voice: 'chord', from: 0, title: ['Let a chord', 'sing it'], fresh: (_, t) => t === 'Chord', note: 'Vocoder: voice shapes the synth.' },
    { kind: 'step', bars: 2, scene: 'Bass', voice: 'moving', from: 0, title: ['New chord', 'every bar'], fresh: (_, t) => t === 'Chord', note: 'Same words, new melody.' },
    { kind: 'after', bars: 4, scene: 'Drop', voice: 'moving', from: 0, title: ['After:', 'it is a hook'], note: '+ clap, hats, bass and a pad' },
  ],
  hit: 9,
  extra(f, s, b, d, { X, WIDE }) {
    const e = bands(s.tracks.Voice.wave(b, LEN)), w = WIDE / BANDS, sung = !!s.tracks.Chord;
    font(f, 34); f.fillStyle = sung ? C.purple : C.amber; f.fillText('WHAT YOU HEAR', X, 1180);
    e.forEach((v, i) => { const n = Math.round(v * 12); for (let k = 0; k < 12; k++) { f.fillStyle = k < n ? (sung ? C.purple : C.amber) : '#1d1d1d'; f.fillRect(X + i * w + 2, 1432 - k * 20, w - 4, 16); } });
  },
});
