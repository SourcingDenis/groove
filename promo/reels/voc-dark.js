// "How to make a dark club voice": a chain of effects, one more at a time, and what it does to the sound.
import { C, font } from './kit.js';
import { chips, envelope, lesson } from './howto.js';

const CHAIN = ['VOICE', 'PITCH -4', 'WHISPER', 'DRIVE', 'ECHO'];
const voice = (_, t) => t === 'Voice';
export default () => lesson({
  beat: 'voc-dark', cover: ['How to make a', 'dark club', 'voice'], bottom: 960,
  gains: (n, s) => (n === 'Voice' ? (s.kind === 'after' ? 0.75 : 1) * 1.5 : 0.72),
  lanes: [{ track: 'Voice', label: 'VOICE', color: C.amber, words: 90, grow: 1.4 }, { track: 'Kick', label: 'KICK', color: C.blue, grow: 0.9 }],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Bed', voice: 'plain', from: 0, on: 1, title: ['How to make a', 'dark club', 'voice'], marks: { dark: C.amber }, note: 'This one belongs in an elevator.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'low', from: 0, on: 2, title: ['Pitch it down', '4 semitones'], fresh: voice, note: 'Lower and bigger at once.' },
    { kind: 'step', bars: 2, scene: 'Bed', voice: 'whisper', from: 0, on: 3, title: ['Whisper the', 'same words'], fresh: voice, note: 'Quietly under it: that is the air.' },
    { kind: 'step', bars: 2, scene: 'Low', voice: 'grit', from: 0, on: 4, title: ['Drive it', 'till it bites'], fresh: voice, note: 'Now a phone can play it too.' },
    { kind: 'step', bars: 2, scene: 'Low', voice: 'echo', from: 0, on: 5, title: ['Echo only the', 'last word'], fresh: (h, t) => t === 'Voice' && h.text === 'basement', note: 'It fills the bar you left empty.' },
    { kind: 'after', bars: 4, scene: 'Drop', voice: 'echo', from: 0, on: 6, title: ['After:', '3 in the morning'], note: '+ clap, ride, congas and bass' },
  ],
  hit: 10,
  extra(f, s, b, d, { X, WIDE }) {
    const from = Math.floor(b / 2) * 2;
    font(f, 34); f.fillStyle = C.soft; f.fillText('2 BARS OF THE VOICE', X, 1012);
    envelope(f, s.tracks.Voice, from, 2, b, { x: X, y: 1034, w: WIDE, h: 260 }, s.kind === 'after' ? C.purple : C.amber);
    chips(f, CHAIN, s.on, 1340, s.on > 5 ? { all: [0, 1, 2, 3, 4], color: C.purple } : {});
  },
});
