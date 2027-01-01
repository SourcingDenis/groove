/** One house beat and one order of scenes for the three looks, so that they differ in nothing but the look. */
import type { Beat, Part, Scene } from './score.ts';

export const PARTS: Part[] = [{ id: 'kick', voices: ['kick'] }, { id: 'clap', voices: ['clap'] }, { id: 'hat', voices: ['hat'] }, { id: 'open', voices: ['open'] }, { id: 'bass', voices: ['bass'] }];
export const HOUSE: Beat = { bpm: 124, mpc: 57, kit: '909x', rows: { kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'x-.ox-.ox-.ox-.o', open: '..x...x...x...x.', bass: '2:A1*1 3:A1*1 6:C2*2 10:G1*1 11:A1*2 14:E1*2' } };
/** everything, then one more each bar, then everything again: `say` is a scene's words in this order */
export const build = (say: string[][]): Scene[] => [
  { bars: 1, say: say[0] },
  ...PARTS.map((p, i) => ({ bars: 1, say: say[i + 1], of: p.id, play: PARTS.slice(0, i + 1).map((x) => x.id) })),
  { bars: 2, say: say[6] },
];
