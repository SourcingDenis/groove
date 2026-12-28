// "How to chop a vocal": the recording on top, its three pieces in colour, and where each of them goes.
import { C, font } from './kit.js';
import { lesson } from './howto.js';
import { PIECES, SLICE, source } from '../beats/voice.js';

const HUES = [C.amber, C.teal, C.pink];
export default () => {
  const { x, cuts } = source(), long = cuts[3], N = 110;
  const wave = Array.from({ length: N }, (_, i) => { let m = 0; for (let k = Math.floor((i / N) * x.length); k < ((i + 1) / N) * x.length; k++) m = Math.max(m, Math.abs(x[k] ?? 0)); return m; }), top = Math.max(...wave);
  return lesson({
    beat: 'voc-chop', cover: ['How to', 'chop a vocal'], top: 850,
    gains: (n, s) => (n === 'Voice' ? (s.kind === 'after' ? 0.75 : 1) * 1.3 : 0.75),
    lanes: [{ track: 'Voice', label: 'VOICE', color: C.amber, words: 96, pitch: [54, 68], hues: HUES, grow: 2.4 }, { track: 'Kick', label: 'KICK', color: C.blue }],
    sections: [
      { kind: 'hook', bars: 2, scene: 'Bed', voice: 'plain', from: 0, title: ['How to', 'chop a vocal'], marks: { chop: C.amber }, note: 'One boring line, on repeat.' },
      { kind: 'step', bars: 2, scene: 'Bed', voice: 'cut', from: 0, title: ['Cut it into', '3 pieces'], cut: true, note: 'One piece per word.' },
      { kind: 'step', bars: 2, scene: 'Bed', voice: 'groove', from: 0, title: ['Change the', 'order'], cut: true, note: 'UP comes first, off the kick.' },
      { kind: 'step', bars: 2, scene: 'Bed', voice: 'roll', from: 0, title: ['Repeat one', 'tiny bit'], cut: true, tiny: true, note: 'One slice of TURN, 4 times.' },
      { kind: 'step', bars: 2, scene: 'Bed', voice: 'pitch', from: 0, title: ['Move pieces', 'up and down'], cut: true, note: 'By +5, -5 and +7 semitones.' },
      { kind: 'after', bars: 4, scene: 'Drop', voice: 'after', from: 0, title: ['After:', 'a new hook'], cut: true, note: '+ clap, hats, bass and a stab' },
    ],
    hit: 10,
    extra(f, s, b, d, { X, WIDE }) {
      const y = 700, h = 150, now = b * 16, h0 = s.tracks.Voice.hits.find((q) => now >= q.s && now < q.s + q.l);
      font(f, 34); f.fillStyle = C.soft; f.fillText('THE RECORDING', X, 606);
      wave.forEach((v, i) => { const k = cuts.findLastIndex((c) => (i / N) * long >= c), on = h0?.hue === k; f.fillStyle = s.cut ? (on ? '#fff' : HUES[k]) : C.soft; const q = Math.max(4, (v / top) * h), gap = s.cut ? (k - 1) * 12 : 0; f.beginPath(); f.roundRect(X + 12 + (i / N) * (WIDE - 24) + gap, y - q / 2, (WIDE - 24) / N - 2, q, 3); f.fill(); });
      if (s.cut) PIECES.forEach((t, k) => { const x0 = X + 12 + (cuts[k] / long) * (WIDE - 24) + (k - 1) * 12; font(f, 34); f.fillStyle = HUES[k]; f.fillText(t, x0, 818); });
      if (s.tiny) { f.strokeStyle = '#fff'; f.lineWidth = 5; f.strokeRect(X + (SLICE[0] / long) * (WIDE - 24), y - h / 2 - 6, ((SLICE[1] - SLICE[0]) / long) * (WIDE - 24), h + 12); }
    },
  });
};
