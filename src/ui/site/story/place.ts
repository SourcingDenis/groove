/**
 * Where each of the 24 blocks (6 tracks x 4) is at any point of the story. The blocks are never swapped: a hit of the
 * beat becomes a clip, the clip a block of the song, the song a file. Pure geometry on a 480 x 320 stage.
 */
import { clamp01, ramp } from '../clock.svelte';
import { FADERS, MELODY, plays, SECTIONS, SENDS, SONG_BARS, TRACKS } from './beat';
import { chapterAt, sceneTime, TRAVEL } from './progress';

export interface Box { x: number; y: number; w: number; h: number; r: number; /** opacity */ o: number; /** 1 filled, 0 a dashed outline */ solid: number }

export const CHAPTERS = ['idea', 'clips', 'notes', 'sound', 'song', 'mix', 'live', 'keep'] as const;
export const W = 480;
export const H = 320;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
export function blend(a: Box, b: Box, k: number): Box {
  if (k <= 0) return a;
  if (k >= 1) return b;
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k), r: mix(a.r, b.r, k), o: mix(a.o, b.o, k), solid: mix(a.solid, b.solid, k) };
}
const B = (x: number, y: number, w: number, h: number, r = 3, o = 1, solid = 1): Box => ({ x, y, w, h, r, o, solid });

// --- the step grid (chapters 1 and 3) ---
export const GRID = { x: 66, y: 48, col: 25.6, row: 43, w: 21.6, h: 33 };
const step = (t: number, j: number) => B(GRID.x + TRACKS[t].hits[j] * GRID.col, GRID.y + t * GRID.row, GRID.w, GRID.h, 4);

/** the waveform's envelope, 24 bars wide */
export const wave = (i: number, time: number) => (0.25 + 0.75 * Math.abs(Math.sin(i * 1.35 + 0.6))) * (0.8 + 0.2 * Math.sin(time * 0.9 + i * 1.7));
export const TAKE = { x: 72, y: 170, gap: 16.4, amp: 170 };

/** when Use is pressed on the offered parts */
export const ACCEPT = 0.76;

function idea(t: number, j: number, k: number, time: number): Box {
  const to = step(t, j);
  if (t < 3) {
    // drums: every other bar of the take flies to its step
    const i = (j * 3 + t) * 2;
    const h = TAKE.amp * wave(i, time);
    return blend(B(TAKE.x + i * TAKE.gap, TAKE.y - h / 2, 8, h, 4), to, ease(ramp(k, 0.22 + j * 0.03, 0.45 + j * 0.03)));
  }
  // the other parts are offered first, as an outline, and written when they are accepted
  return { ...to, o: ramp(k, 0.5 + (t - 3) * 0.06 + j * 0.01, 0.58 + (t - 3) * 0.06 + j * 0.01), solid: ramp(k, ACCEPT, ACCEPT + 0.06) };
}

// --- the clip grid ---
export const CLIPS = { x: 46, y: 40, col: 72, row: 57, w: 67, h: 50 };
/** bar line where the next scene takes over, and when its button was pressed */
export const LAUNCH = { press: 0.38, start: 0.66 };
export const sceneOn = (k: number) => (k < LAUNCH.start ? 1 : 2);
function clips(t: number, j: number, k: number): Box {
  const on = sceneOn(k) === j;
  return B(CLIPS.x + t * CLIPS.col, CLIPS.y + j * CLIPS.row, CLIPS.w, CLIPS.h, 5, plays(j, t) ? (on ? 1 : 0.42) : 0);
}

// --- steps, then the piano roll ---
export const ROLL = { x: 36, y: 44, col: 27.5, row: 18, rows: 11, mid: 5 };
/** the roll opens; Develop turns the line upside down around its first note */
export const NOTES = { open: 0.3, opened: 0.46, develop: 0.6, developed: 0.76 };
const MELODY_TRACKS = 3;
function notes(t: number, j: number, k: number): Box {
  const open = ease(ramp(k, NOTES.open, NOTES.opened));
  const from = step(t, j);
  if (t < MELODY_TRACKS) return { ...from, o: 1 - ramp(k, NOTES.open, NOTES.open + 0.08) };
  const [s, len, up] = MELODY[(t - MELODY_TRACKS) * 4 + j];
  const turn = mix(1, -1, ease(ramp(k, NOTES.develop, NOTES.developed)));
  return blend(from, B(ROLL.x + s * ROLL.col + 1, ROLL.y + (ROLL.mid - up * turn) * ROLL.row + 1.5, len * ROLL.col - 3, ROLL.row - 3), open);
}

// --- sound: eight Evolve tiles and a spectrum ---
export const TILES = { x: 10, y: 206, col: 56, row: 54, w: 50, h: 48 };
export const SPECTRUM = { x: 256, base: 308, gap: 13.6, h: 96 };
function sound(t: number, j: number, k: number, time: number): Box {
  if (t < 2) return B(TILES.x + j * TILES.col, TILES.y + t * TILES.row, TILES.w, TILES.h, 6);
  const i = (t - 2) * 4 + j;
  // the filter knob opens: the top of the spectrum comes up with it
  const open = clamp01(1.25 - i / 16 - (1 - ramp(k, 0.05, 0.5)) * 0.75);
  const h = Math.max(4, SPECTRUM.h * open * (0.62 + 0.38 * Math.sin(time * 1.1 + i * 2.1)));
  return B(SPECTRUM.x + i * SPECTRUM.gap, SPECTRUM.base - h, 9.6, h, 2);
}

// --- the song ---
export const SONG = { x: 58, y: 66, bar: 35, row: 40, h: 32 };
export const placedAt = (section: number) => 0.04 + section * 0.15;
function song(t: number, j: number, k: number): Box {
  const [a, n] = SECTIONS[j];
  const to = B(SONG.x + a * SONG.bar + 1, SONG.y + t * SONG.row, n * SONG.bar - 2, SONG.h, 4, plays(j, t) ? 1 : 0);
  const at = placedAt(j) + t * 0.008;
  const k2 = ramp(k, at, at + 0.12);
  return { ...to, y: to.y + (1 - ease(k2)) * 20, o: to.o * k2 };
}

// --- the mixer ---
export const STRIP = { x: 68, col: 59, w: 54, top: 34, bottom: 208, send: 240, sendRow: 26 };
export const faderAt = (t: number, k: number) => mix(0.24, FADERS[t] ?? 0.75, ease(ramp(k, 0.02 + t * 0.05, 0.3 + t * 0.05)));
/** 1 on the kick, falling away before the next one */
export const pump = (time: number) => Math.max(0, 1 - (time % 4) / 2.6);
function mixer(t: number, j: number, k: number, time: number): Box {
  const x = STRIP.x + t * STRIP.col;
  if (j > 0) return B(x, STRIP.send + (j - 1) * STRIP.sendRow, Math.max(2, STRIP.w * SENDS[t][j - 1] * ease(ramp(k, 0.4, 0.7))), 8, 4);
  const duck = SENDS[t][2] * ramp(k, 0.55, 0.7) * pump(time);
  const level = faderAt(t, k) * (t === 0 ? 0.7 + 0.3 * pump(time) : 0.94 - 0.6 * duck);
  const h = (STRIP.bottom - STRIP.top) * level;
  return B(x + STRIP.w / 2 - 9, STRIP.bottom - h, 18, h, 3);
}

// --- playing live ---
export const PADS = { x: 8, y: 40, step: 76, size: 69 };
export const XY = { x: 246, y: 40, w: 226, h: 200 };
export const CAPTURE = { x: 8, y: 258, w: 464, h: 54, at: 0.5 };
/** the finger on the XY pad */
export const finger = (k: number, time: number) => ({
  x: XY.x + XY.w * (0.5 + 0.27 * Math.sin(k * 5 + time * 0.12)),
  y: XY.y + XY.h * (0.5 + 0.24 * Math.cos(k * 7 + time * 0.17)),
});
function live(t: number, j: number, k: number, time: number): Box {
  if (j === 0) return B(PADS.x + (t % 3) * PADS.step, PADS.y + Math.floor(t / 3) * PADS.step, PADS.size, PADS.size, 8);
  const i = t * 3 + j - 1;
  const f = finger(k, time);
  const a = (i / 18) * Math.PI * 2 + time * 0.08;
  const d = 26 + (i % 3) * 11 + 5 * pump(time);
  const s = 5 + (i % 3) * 2;
  // what was just played is kept: the sparks land in a clip
  const land = B(CAPTURE.x + 118 + i * 18.8, CAPTURE.y + 8 + ((i * 7) % 5) * 8, 14, 6, 2);
  return blend(B(f.x + Math.cos(a) * d - s / 2, f.y + Math.sin(a) * d - s / 2, s, s, s / 2), land, ease(ramp(k, CAPTURE.at + i * 0.004, CAPTURE.at + 0.14 + i * 0.004)));
}

// --- files: one waveform, then a stem per track ---
export const FILE = { x: 14, y: 40, w: 290, h: 272 };
export const STEMS = { at: 0.4, y: 50, row: 43 };
function keep(t: number, j: number, k: number, time: number): Box {
  const i = j * 6 + t;
  const h = 190 * wave(i, time);
  const whole = B(FILE.x + 13 + i * 11.2, FILE.y + FILE.h / 2 - h / 2, 7, h, 3.5);
  const stem = B(FILE.x + 60 + j * 55, STEMS.y + t * STEMS.row + 4, 51, 26, 4, plays(j, t) ? 1 : 0.22);
  return blend(whole, stem, ease(ramp(k, STEMS.at + t * 0.015, STEMS.at + 0.18 + t * 0.015)));
}

const PLACE = [idea, clips, notes, sound, song, mixer, live, keep];

/** Block `j` of track `t` when the story is at `p` (in chapters) and the beat at `time` (in steps). */
export function placeAt(p: number, t: number, j: number, time: number): Box {
  const c = chapterAt(p, PLACE.length);
  const here = PLACE[c](t, j, sceneTime(p, c), time);
  if (c === PLACE.length - 1 || p - c <= TRAVEL) return here;
  // blocks leave one after another, so the beat pours into the next picture
  const late = ((t * 4 + j) / 24) * 0.06;
  return blend(here, PLACE[c + 1](t, j, 0, time), ease(ramp(p - c, TRAVEL + late, 0.94 + late)));
}

/** the bar of the song under the playhead */
export const songHead = (time: number) => (time / 16) % SONG_BARS;
