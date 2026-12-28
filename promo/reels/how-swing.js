// "Your drums sound like a robot?": half a bar close up, so that a late hit is seen to be late.
import { C } from './kit.js';
import { lesson } from './howto.js';

export default () => lesson({
  beat: 'how-swing', cover: ['Your drums', 'sound like', 'a robot?'], view: 8,
  lanes: [{ track: 'Kick', label: 'KICK', color: C.blue }, { track: 'Clap', label: 'CLAP', color: C.pink }, { track: 'Rim', label: 'RIM', color: C.orange }, { track: 'Hat', label: 'HAT', color: C.teal }],
  sections: [
    { kind: 'hook', bars: 2, beat: 'how-robot', scene: 'Robot', title: ['Your drums', 'sound like', 'a robot?'], marks: { 'robot?': C.red }, note: 'Same volume. Dead on the grid.' },
    { kind: 'step', bars: 2, beat: 'how-robot', scene: 'Loud', title: ['Make hats', 'loud and soft'], fresh: (_, t) => t === 'Hat', note: 'Height = how hard you hit.' },
    { kind: 'step', bars: 2, beat: 'how-robot', scene: 'Ghost', title: ['Add quiet', 'ghost notes'], fresh: (_, t) => t === 'Rim', note: 'You feel them more than hear them.' },
    { kind: 'step', bars: 2, scene: 'Ghost', title: ['Swing: every', '2nd hit late'], fresh: (h) => h.s % 2 === 1, note: 'Here by 27 ms. See them slide?' },
    { kind: 'step', bars: 2, scene: 'Late', title: ['Clap a tiny', 'bit late'], fresh: (_, t) => t === 'Clap', note: '12 ms behind the kick.' },
    { kind: 'before', bars: 1, beat: 'how-robot', scene: 'Robot', title: ['Before'] },
    { kind: 'after', bars: 2, scene: 'Drop', title: ['After:', 'it grooves'], note: '+ bass and open hat' },
  ],
  hit: 11,
});
