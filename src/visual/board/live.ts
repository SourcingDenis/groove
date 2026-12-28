import { BANDS, type Heard } from '../input';
import { TRACK_COLORS } from '../palette';
import type { Beats } from '../clock';
import { glow, type Note, type Ring } from './data';
import type { Feed, Frame } from './feed';
import { drawEnergy } from './shapes';

/** The board for sound from outside: a ring per band of the spectrum, and the last bars of it under them. */

export const HISTORY = 32;
const STEPS = 16;
/** a band's own blue to violet, lows first */
const COLORS = [TRACK_COLORS[1], TRACK_COLORS[4], TRACK_COLORS[3], TRACK_COLORS[0], TRACK_COLORS[5], TRACK_COLORS[6]];

interface Band {
  /** the loudest and the quietest it has lately been, dB */
  peak: number;
  floor: number;
  /** the top of the sound that is heard, and the lowest since that top: a new one jumps out of it */
  top: number;
  dip: number;
  /** a note was written in this step */
  noted: boolean;
  /** the note that still sounds */
  open: Note | null;
  last: number;
}

/**
 * What is remembered of the sound: in every band the notes of the last bar (what comes is what was there a bar ago,
 * until it is heard again), and how loud each of the last 32 bars was.
 */
export class BandHistory {
  readonly rings: Ring[] = BANDS.map((_, track) => ({ track, on: false, slots: new Array<Note | null>(STEPS).fill(null) }));
  readonly fired: ({ at: number; note: Note } | undefined)[][] = BANDS.map(() => []);
  readonly struck: number[] = BANDS.map(() => -Infinity);
  /** bars gone by, newest last, and the one that plays */
  private done: number[] = [];
  private sum = 0;
  private count = 0;
  private bar = 0;
  private g: number | null = null;
  private at = 0;
  private bands: Band[] = BANDS.map(() => ({ peak: -70, floor: -90, top: -120, dip: -120, noted: false, open: null, last: -Infinity }));

  get bars(): number[] { return [...this.done, this.count ? this.sum / this.count : 0]; }

  private close(step: number) {
    const slot = ((step % STEPS) + STEPS) % STEPS;
    this.bands.forEach((b, i) => {
      if (!b.noted) {
        this.rings[i].slots[slot] = null;
        this.fired[i][slot] = undefined;
        // it has not died away since it began: the same note, longer
        if (b.open && b.open.len < STEPS) b.open.len++;
      }
      b.noted = false;
    });
  }

  /** `g`: the step of the music now; `bands` in dB; `level` 0..1 */
  hear(g: number, bands: number[], level: number, now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - this.at) / 1000));
    this.at = now;
    if (this.g === null) { this.g = g; this.bar = Math.floor(g / STEPS); }
    if (g !== this.g) {
      this.close(this.g);
      // a gap (a hidden page, a beat moved by a tap): what was not heard is empty
      if (g > this.g + 1) {
        for (const b of this.bands) b.open = null;
        for (let s = this.g + 1; s < Math.min(g, this.g + STEPS); s++) this.close(s);
      }
      this.g = g;
      const bar = Math.floor(g / STEPS);
      if (bar !== this.bar) {
        this.done = [...this.done, this.count ? this.sum / this.count : 0].slice(-(HISTORY - 1));
        this.sum = this.count = 0;
        this.bar = bar;
      }
    }
    this.sum += level;
    this.count++;
    const slot = ((g % STEPS) + STEPS) % STEPS;
    this.bands.forEach((b, i) => {
      const x = bands[i] ?? -120;
      b.peak = Math.max(x, b.peak - 6 * dt);
      b.floor = Math.max(-100, Math.min(x, b.floor + 3 * dt));
      // a band of its own range, at least 12 dB of it, so that hiss does not fill a ring
      const n = (x - b.floor) / Math.max(12, b.peak - b.floor);
      if (x > -70 && n >= 0.55 && x - b.dip >= 6) {
        b.top = b.dip = x;
        if (!b.noted) {
          const note: Note = { vel: Math.min(1, Math.max(0.2, n)), len: 1, high: 0.5 };
          this.rings[i].slots[slot] = note;
          this.fired[i][slot] = { at: now, note };
          this.struck[i] = now;
          b.open = note;
          b.noted = true;
          b.last = g;
        }
      } else if (x > b.top) {
        b.top = b.dip = x; // still on its way up
      } else {
        b.dip = Math.min(b.dip, x);
        if (x < b.top - 9) b.open = null; // it has died away
      }
      this.rings[i].on = g - b.last < HISTORY;
    });
  }
}

export interface LiveOptions {
  /** what was read this frame */
  heard: () => Heard | null;
  beats: Beats;
  /** the name of the source */
  title: () => string;
  /** "BAR" and where the beat comes from, translated */
  words: () => { bar: string; from: string; names: string[] };
}

export class LiveFeed implements Feed {
  private history = new BandHistory();
  constructor(private o: LiveOptions) {}

  frame(now: number, depth: number, still: boolean): Frame {
    const phase = Math.max(0, this.o.beats.beatAt(now) * 4);
    // a sound arrives a little late, or a tap a little early: a fifth of a step of leeway
    const g = Math.floor(phase + 0.2);
    const heard = this.o.heard();
    if (heard) this.history.hear(g, heard.bands, heard.level, now);
    const bpm = Math.round(this.o.beats.bpm());
    const stepMs = 15000 / this.o.beats.bpm();
    const h = this.history;
    const words = this.o.words();
    const bar = Math.floor(g / 16) + 1;
    return {
      playing: true,
      g,
      phase,
      section: 0,
      stepMs,
      rings: {
        rings: h.rings,
        names: words.names,
        colors: COLORS,
        heard: (i, s) => glow(h.fired[i]?.[s], now, stepMs),
        flash: (i) => (still ? 0 : Math.exp(-(now - h.struck[i]) / 180) * Math.min(1, depth)),
      },
      strip: (c, r) => drawEnergy(c, r, {
        title: this.o.title(), count: `${words.bar} ${bar}`, sub: words.from, bars: h.bars, of: HISTORY, into: (phase % 16) / 16,
      }),
      foot: [`${bpm} BPM`, `${bar}.${Math.floor((g % 16) / 4) + 1}`],
    };
  }
}
