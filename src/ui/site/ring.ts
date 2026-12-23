/** The landing page's last picture: a beat as a wheel, sixteen steps round and four sounds deep. Geometry and beats; Finale.svelte draws it. */

export const STEPS = 16;
/** seconds of a sixteenth at 120 BPM */
export const STEP = 0.125;
/** from the middle out */
export const SOUNDS = ['kick', 'snare', 'hat', 'bell'] as const;
/** the hole for the button and the outer edge, as parts of the wheel's radius */
export const HOLE = 0.4;

export type Beat = boolean[][];
const beat = (...rows: string[]): Beat => rows.map((r) => [...r].map((c) => c === 'x'));
/** what the wheel plays by itself, one after another */
export const BEATS: Beat[] = [
  beat('x...x...x...x...', '....x.......x...', '..x...x...x...x.', 'x.....x...x.....'),
  beat('x...x...x...x.x.', '....x.......x..x', 'x.x.x.x.x.x.x.x.', 'x..x..x...x..x..'),
  beat('x..x..x...x.....', '....x.......x...', 'x.xxx.x.x.xxx.x.', '..x...x..x...x..'),
  beat('x.....x.x.....x.', '....x..x....x...', '..x...x...x...xx', 'x...x..x..x..x.x'),
];
