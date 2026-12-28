// "How to make a rolling tech house bassline": where the notes go, one decision at a time.
import { C } from './kit.js';
import { lesson } from './howto.js';

const bass = (f) => (h, t) => t === 'Bass' && f(h);
export default () => lesson({
  beat: 'how-bass', cover: ['How to make a', 'rolling tech', 'house bassline'],
  lanes: [{ track: 'Kick', label: 'KICK', color: C.blue }, { track: 'Bass', label: 'BASS', color: C.amber, grow: 2.5, pitch: [28, 35] }, { track: 'Clap', label: 'CLAP', color: C.pink, grow: 0.9 }, { track: 'Hat', label: 'HAT', color: C.teal, grow: 0.9 }],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Flat', title: ['How to make a', 'rolling tech', 'house bassline'], marks: { rolling: C.amber }, note: 'This one just sits on the kick.' },
    { kind: 'step', bars: 1, scene: 'Kick', title: ['Kick on', 'every beat'], fresh: (_, t) => t === 'Kick', note: 'Steps 1, 5, 9, 13.' },
    { kind: 'step', bars: 1, scene: 'Off', title: ['Bass between', 'the kicks'], fresh: bass(() => true), note: 'Steps 3, 7, 11, 15.' },
    { kind: 'step', bars: 2, scene: 'Pairs', title: ['Add a softer', 'note after it'], fresh: bass((h) => h.s % 4 === 3), note: 'Loud, soft. That is the roll.' },
    { kind: 'step', bars: 2, scene: 'Gap', title: ['Never play', 'on the kick'], note: 'The gap is what makes it bounce.', gap: true },
    { kind: 'step', bars: 2, scene: 'Turn', title: ['Change the', 'last 2 notes'], fresh: bass((h) => h.s % 16 >= 14), note: 'Now the loop pulls you back in.' },
    { kind: 'before', bars: 1, scene: 'Flat', title: ['Before'] },
    { kind: 'after', bars: 2, scene: 'Drop', title: ['After:', 'it rolls'], note: '+ congas, open hat and a stab' },
  ],
  hit: 11,
  extra(f, s, b, d, { X, rows, cell }) {
    if (!s.gap) return;
    const r = rows[1]; f.strokeStyle = C.amber; f.lineWidth = 6; f.setLineDash([16, 12]);
    for (let i = 0; i < 16; i += 4) { f.beginPath(); f.roundRect(X + i * cell + 4, r.y, cell - 8, r.h, 10); f.stroke(); }
    f.setLineDash([]);
  },
});
