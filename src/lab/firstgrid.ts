/** The start page's beat as data, and its short code for a link. No imports of the app: the landing page stays light. */

/** `track`: its name in the default project. `vol` in dB is that track's own, so the page and the app sound alike. */
export const ROWS = [
  { track: 'Kick', label: 'Kick', kind: 'kick', preset: '909x', vol: -4, vel: 1, c: 0 },
  { track: 'Snare', label: 'Snare', kind: 'snare', preset: '909x', vol: -8, vel: 0.9, c: 1 },
  { track: 'Closed hat', label: 'Hat', kind: 'hat', preset: '909x', vol: -18, vel: 0.9, c: 2 },
  { track: 'Bass', label: 'Bass', kind: 'bass', preset: 'pickx', vol: -8, vel: 0.9, c: 4 },
] as const;

export const BPM = 120;
export const GRID_KEY = { root: 9, scale: 'pentaMinor' } as const;
/** The bass has one row of pads, so every step brings its own note: whatever is lit makes a line in A minor pentatonic. */
export const BASS_LINE = [33, 33, 45, 36, 33, 40, 38, 31, 33, 33, 36, 45, 33, 38, 40, 43];

/** rows of 8 or 16 steps */
export type Grid = boolean[][];

const START = [[0, 4, 8, 12], [4, 12], [2, 6, 10, 14], [0, 3, 6, 10]];
/** what is on the pads when the page opens: Play sounds good at once */
export const startGrid = (): Grid => START.map((hits) => Array.from({ length: 16 }, (_, s) => hits.includes(s)));

/** One hex digit per four pads, a row after a row: 8 digits for half a bar, 16 for a bar. */
export function encodeGrid(g: Grid): string {
  let out = '';
  for (const row of g) for (let i = 0; i < row.length; i += 4) out += row.slice(i, i + 4).reduce((n, on, k) => n | (on ? 8 >> k : 0), 0).toString(16);
  return out;
}

export function decodeGrid(code: string): Grid | null {
  if (!/^(?:[0-9a-f]{8}|[0-9a-f]{16})$/.test(code)) return null;
  const per = code.length / ROWS.length;
  return ROWS.map((_, r) => [...code.slice(r * per, (r + 1) * per)].flatMap((d) => [8, 4, 2, 1].map((b) => (parseInt(d, 16) & b) > 0)));
}
