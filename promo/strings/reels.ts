/** What the puppet is made to do. */
import type { Reel, Str } from './score.ts';

const S: Record<'kick' | 'clap' | 'hats' | 'bass', Str> = {
  kick: { id: 'kick', label: 'KICK', limb: 'legs', color: '#ff4a26', voices: ['kick'] },
  clap: { id: 'clap', label: 'CLAP', limb: 'hands', color: '#ffc22e', voices: ['clap', 'snare'] },
  hats: { id: 'hats', label: 'HATS', limb: 'head', color: '#45d6ff', voices: ['hat', 'open'] },
  bass: { id: 'bass', label: 'BASS', limb: 'hips', color: '#a06bff', voices: ['bass'] },
};

export const REELS: Reel[] = [
  { id: 'played', strings: [S.kick, S.clap, S.hats, S.bass],
    beat: { bpm: 124, mpc: 57, kit: '909x', rows: { kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'x-.ox-.ox-.ox-.o', open: '..x...x...x...x.', bass: '2:A1*1 3:A1*1 6:C2*2 10:G1*1 11:A1*2 14:E1*2' } },
    scenes: [
      { bars: 1, say: ["YOU'RE NOT", 'DANCING.'], seen: false },
      { bars: 1, say: ["YOU'RE BEING", '*PLAYED.*'] },
      { bars: 2, say: ['*KICK* HAS', 'YOUR KNEES.'], of: 'kick', play: ['kick'], cam: 'legs' },
      { bars: 2, say: ['*CLAP* HAS', 'YOUR HANDS.'], of: 'clap', play: ['kick', 'clap'], cam: 'hands' },
      { bars: 2, say: ['*HATS* HAVE', 'YOUR HEAD.'], of: 'hats', play: ['kick', 'clap', 'hats'], cam: 'head' },
      { bars: 2, say: ['*BASS* HAS', 'YOUR HIPS.'], of: 'bass', cam: 'hips' },
      { bars: 2, say: ['NOW CUT', 'THE *KICK.*'], cut: 'kick', stop: true, cam: 'low' },
      { bars: 1, say: ['PUT IT', '*BACK.*'], of: 'kick' },
      { bars: 3, say: ['STEAL THE', '*STRINGS.*'], card: 'HOUSE / 124 BPM / SWING 57%' },
    ] },
];
export const reelBy = (id: string) => { const r = REELS.find((x) => x.id === id); if (!r) throw new Error(`no such reel: ${id}`); return r; };
