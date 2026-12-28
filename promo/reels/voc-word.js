// "One word, five sound effects": the recipe above, the sound it makes below.
import { C, clamp, font } from './kit.js';
import { chips, envelope, lesson } from './howto.js';

const FX = ['SWELL', 'STUTTER', 'RISER', 'FALL', 'IMPACT'];
export default () => lesson({
  beat: 'voc-word', cover: ['One word,', '5 sound effects'], lanes: [],
  gains: (n, s) => (n === 'Voice' ? 1.45 : s.scene === 'Drop' ? 0.8 : 0.6),
  sections: [
    { kind: 'hook', bars: 2, scene: 'Bed', voice: 'plain', from: 0, title: ['One word,', '5 sound effects'], marks: { 5: C.amber }, recipe: ['LOUDER'], note: 'The word is "louder". Nothing else.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'swell', from: 0, title: ['Swell: play', 'it backwards'], recipe: ['BIG REVERB', 'REVERSE'], note: 'It pulls you into the next bar.' },
    { kind: 'step', bars: 1, scene: 'Bed', voice: 'stutter', from: 0, title: ['Stutter:', 'repeat LOU'], recipe: ['CUT 1/16', '1/8', '1/16', '1/32'], note: 'Faster and faster.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'riser', from: 0, title: ['Riser:', 'climb up'], recipe: ['STUTTER', 'PITCH +14'], line: (q) => q, note: 'Repeats that go up with the pitch.' },
    { kind: 'step', bars: 1, scene: 'Bed', voice: 'fall', from: 0, title: ['Fall: slow', 'it down'], recipe: ['TAPE STOP', 'PITCH -29'], line: (q) => 1 - clamp(q * 1.33), note: 'Good right after a drop.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'boom', from: 0, title: ['Impact: low', 'and huge'], recipe: ['PITCH -10', 'DRIVE', 'BIG REVERB'], note: 'Put it on beat 1.' },
    { kind: 'after', bars: 2, scene: 'Bed', voice: 'all', from: 0, only: ['Hat'], title: ['All 5', 'in one track'], use: (d) => (d < 0.9 ? [2] : [0, 2]), note: 'Riser and swell build it up...' },
    { kind: 'after', bars: 2, scene: 'Drop', voice: 'all', from: 2, title: ['All 5', 'in one track'], use: (d) => (d < 1 ? [4] : d < 1.5 ? [3] : [1]), note: '...the impact lands on the drop.' },
  ],
  hit: 12,
  picture(f, s, b, d, b0, { X, WIDE }) {
    const all = s.kind === 'after', color = all ? C.purple : C.amber, box = { x: X, y: 860, w: WIDE, h: 580 };
    font(f, 34); f.fillStyle = C.soft; f.fillText(all ? 'FROM ONE WORD' : 'RECIPE', X, 640);
    if (all) chips(f, FX, 0, 664, { all: s.use(d), color, h: 110 }); else chips(f, s.recipe, s.recipe.length, 664, { all: s.recipe.map((_, i) => i), h: 110 });
    f.fillStyle = C.soft; font(f, 34); f.fillText(s.bars > 1 ? '2 BARS' : '1 BAR', X, 836);
    f.fillStyle = '#1a1a1a'; f.beginPath(); f.roundRect(box.x, box.y, box.w, box.h, 14); f.fill();
    for (let i = 1; i < s.bars * 4; i++) { f.fillStyle = i % 4 ? '#262626' : '#444'; f.fillRect(X + (i / (s.bars * 4)) * WIDE - 1, box.y, 2, box.h); }
    envelope(f, s.tracks.Voice, s.from, s.bars, s.from + d, box, color);
    if (s.line) { f.strokeStyle = '#fff'; f.lineWidth = 6; f.beginPath(); for (let i = 0; i <= 60; i++) f.lineTo(X + (i / 60) * WIDE, box.y + 40 + (1 - s.line(i / 60)) * (box.h - 80)); f.globalAlpha = 0.8; f.stroke(); f.globalAlpha = 1; font(f, 34); f.fillStyle = '#fff'; f.fillText('PITCH', X + (s.line(0) ? 700 : 20), s.line(0) ? box.y + 60 : box.y + box.h - 90); }
  },
});
