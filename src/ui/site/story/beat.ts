/** The one beat the scroll story follows from chapter to chapter: six tracks, sixteen steps, four scenes. */
export interface StoryTrack { name: string; /** index of the track colour */ c: number; /** four hits in the bar */ hits: number[] }

export const TRACKS: StoryTrack[] = [
  { name: 'Kick', c: 0, hits: [0, 4, 8, 12] },
  { name: 'Snare', c: 1, hits: [4, 7, 12, 15] },
  { name: 'Hat', c: 2, hits: [2, 6, 10, 14] },
  { name: 'Bass', c: 4, hits: [0, 3, 6, 10] },
  { name: 'Chord', c: 5, hits: [0, 5, 8, 13] },
  { name: 'Bell', c: 3, hits: [5, 9, 11, 14] },
];
/** clips (and later song blocks) per track: every track has one in each scene it plays in */
export const BLOCKS = 4;

/** Scene names double as the song's sections. */
export const SCENES = ['Intro', 'Build', 'Drop', 'Break'] as const;
/** which tracks play in which scene */
const PLAYS = [[2, 4], [0, 2, 3, 4], [0, 1, 2, 3, 4, 5], [3, 4, 5]];
export const plays = (scene: number, track: number) => PLAYS[scene].includes(track);
/** [first bar, bars] of each section on the timeline */
export const SECTIONS: [number, number][] = [[0, 2], [2, 3], [5, 4], [9, 3]];
export const SONG_BARS = 12;

/** the melody of the piano roll, one note at a time: [step, length, scale steps above the first note] */
export const MELODY: [number, number, number][] = [
  [0, 2, 0], [2, 1, 1], [3, 2, 3], [5, 1, 2], [6, 2, 4], [8, 2, 2], [10, 1, 1], [11, 1, 3], [12, 1, 5], [13, 1, 3], [14, 1, 2], [15, 1, 0],
];

export const FADERS = [0.8, 0.66, 0.44, 0.7, 0.56, 0.5];
/** delay, reverb and duck amount per track */
export const SENDS = [[0, 0, 0], [0.2, 0.35, 0], [0.35, 0.1, 0], [0, 0, 0.6], [0.15, 0.65, 0.75], [0.5, 0.65, 0.2]];
