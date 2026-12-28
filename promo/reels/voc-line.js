// "How to write a catchy vocal line": few words, off the kick, a hole after them, and one turn.
import { C, font } from './kit.js';
import { lesson } from './howto.js';

const voice = (_, t) => t === 'Voice';
export default () => lesson({
  beat: 'voc-line', cover: ['How to write a', 'catchy vocal', 'line'],
  gains: (n, s) => (n === 'Voice' ? (s.kind === 'after' ? 0.75 : 1) * 1.35 : 0.75),
  lanes: [{ track: 'Voice', label: 'VOICE', color: C.amber, words: 90, grow: 1.7 }, { track: 'Kick', label: 'KICK', color: C.blue }, { track: 'Clap', label: 'CLAP', color: C.pink, grow: 0.9 }, { track: 'Bass', label: 'BASS', color: C.green, pitch: [27, 39], grow: 1.6 }],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Bed', voice: 'long', from: 0, title: ['How to write a', 'catchy vocal', 'line'], marks: { catchy: C.amber }, note: 'Twelve words. Nobody will sing it.' },
    { kind: 'step', bars: 1, scene: 'Bed', voice: 'three', from: 0, title: ['Cut it down', 'to 3 words'], fresh: voice, note: 'Say it out loud. Can you chant it?' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'grid', from: 0, title: ['Start after', 'the kick'], fresh: voice, note: 'First word on step 3.' },
    { kind: 'step', bars: 2, scene: 'Groove', voice: 'grid', from: 0, title: ['Leave a gap', 'for the bass'], fresh: (_, t) => t === 'Bass', gap: true, note: 'Voice asks, bass answers.' },
    { kind: 'step', bars: 4, scene: 'Groove', voice: 'turn', from: 0, title: ['Say it 3 times,', 'then change it'], fresh: (h, t) => t === 'Voice' && h.s % 64 >= 48, count: true },
    { kind: 'after', bars: 2, scene: 'Drop', voice: 'turn', from: 2, title: ['After:', 'they sing it'], note: '+ congas and open hat' },
  ],
  hit: 11,
  extra(f, s, b, d, { X, WIDE, rows, cell }) {
    if (s.gap) { const r = rows[0]; f.strokeStyle = C.amber; f.lineWidth = 6; f.setLineDash([16, 12]); f.beginPath(); f.roundRect(X + 13 * cell + 4, r.y, 3 * cell - 8, r.h, 10); f.stroke(); f.setLineDash([]); }
    if (s.count) ['1', '2', '3', 'NEW'].forEach((t, i) => { const w = WIDE / 4, on = Math.floor(d) === i; f.fillStyle = i <= d ? (i === 3 ? C.amber : '#5a5a5a') : '#1e1e1e'; f.beginPath(); f.roundRect(X + i * w + 4, 1462, w - 8, 64, 12); f.fill(); if (on) { f.strokeStyle = '#fff'; f.lineWidth = 5; f.stroke(); } font(f, 38); f.fillStyle = i <= d ? (i === 3 ? '#141414' : '#fff') : C.dim; f.fillText(t, X + i * w + w / 2 - f.measureText(t).width / 2, 1508); });
  },
});
