// "Kick and bass fighting?": the loudness of both, measured from the stems; red is where they sound at once.
import { C, clamp, font } from './kit.js';
import { lesson } from './howto.js';

const LOW = 1440, TALL = 420, N = 300;
export default async () => lesson({
  beat: 'how-sidechain', cover: ['Kick and bass', 'fighting?'], bottom: 950,
  lanes: [{ track: 'Kick', label: 'KICK', color: C.blue, grow: 0.9 }, { track: 'Bass', or: 'Ducked', label: 'BASS', color: C.amber, grow: 1.2, pitch: [28, 33] }],
  // the ducked copy is the same bass at the same fader
  gains: (name, s) => { const v = (n) => s.data.project.tracks.find((t) => t.name === n).vol; return name === 'Ducked' ? 10 ** ((v('Bass') - v('Ducked')) / 20) : 1; },
  sections: [
    { kind: 'hook', bars: 2, scene: 'Clash', title: ['Kick and bass', 'fighting?'], marks: { 'fighting?': C.red }, note: 'Red: both sound at the same time.' },
    { kind: 'step', bars: 2, scene: 'Moved', title: ['Move the bass', 'off the kick'], fresh: (_, t) => t === 'Bass', note: 'Start on step 3, not on step 1.' },
    { kind: 'step', bars: 2, scene: 'Duck', title: ['Long notes?', 'Sidechain it'], fresh: (_, t) => t === 'Ducked', curve: true, note: 'Every kick turns the bass down.' },
    { kind: 'step', bars: 2, scene: 'Duck', title: ['Down fast,', 'back slowly'], curve: true, note: 'Full again before the next kick.' },
    { kind: 'before', bars: 1, scene: 'Before', title: ['Before'] },
    { kind: 'after', bars: 3, scene: 'Drop', only: ['Kick', 'Clap', 'Hat', 'Open', 'Ducked', 'Stab'], title: ['After'], note: '+ clap, hats and a stab' },
  ],
  hit: 9,
  // a note this low takes longer than one measured window: the loudest of three neighbours is its loudness
  extra(f, s, b, d, { X, WIDE }) {
    const kick = s.tracks.Kick, bass = s.tracks.Bass ?? s.tracks.Ducked, from = Math.floor(b);
    const env = (tr) => Array.from({ length: N + 1 }, (_, i) => Math.max(...[-1, 0, 1].map((w) => tr.at(from + clamp(i / N + w / 114, 0, 0.999)))));
    const k = env(kick), l = env(bass), both = k.map((v, i) => Math.min(v, l[i]));
    const area = (e, color, a) => { f.globalAlpha = a; f.fillStyle = color; f.beginPath(); f.moveTo(X, LOW); e.forEach((v, i) => f.lineTo(X + (i / N) * WIDE, LOW - v * TALL)); f.lineTo(X + WIDE, LOW); f.fill(); f.globalAlpha = 1; };
    area(l, C.amber, 0.75); area(k, C.blue, 0.75); area(both, C.red, 1);
    if (s.curve) {
      const { shape } = s.data.project.pump; f.strokeStyle = '#fff'; f.lineWidth = 7; f.lineJoin = 'round'; f.beginPath();
      for (let q = 0; q < 4; q++) shape.forEach((v, i) => f.lineTo(X + ((q + i / (shape.length - 1)) / 4) * WIDE, LOW - v * TALL));
      f.stroke();
    }
    font(f, 34); f.fillStyle = C.blue; f.fillText('KICK', X, 994); f.fillStyle = C.amber; f.fillText('BASS', X + 110, 994); f.fillStyle = C.red; f.fillText('BOTH', X + 220, 994); if (s.curve) { f.fillStyle = '#fff'; f.fillText('BASS VOLUME', X + 330, 994); }
    f.fillStyle = '#fff'; f.fillRect(X + (b - from) * WIDE - 2, LOW - TALL - 10, 4, TALL + 10);
  },
});
