import type { PlayPosition } from '../../engine/engine';
import type { Project } from '../../model';
import { TRACK_COLORS } from '../palette';
import { glow, placeIn, rangesOf, ringsOf, ringTracks, sectionsOf, type Ahead, type Note, type Ring, type Sections } from './data';
import type { Feed, Frame } from './feed';
import { drawSong } from './shapes';

export interface BoardView {
  project: Project;
  pos: PlayPosition;
  playing: boolean;
  ahead: Ahead;
  /** Session: the scene that waits for its bar */
  queued: number | null;
}
export interface ProjectWords { bar: string; next: string; silence: string }

/** The board of the project: a ring for every track, the song below. */
export class ProjectFeed implements Feed {
  // what the project says, worked out when it changes
  private seen: Project | null = null;
  private sections: Sections = { song: false, items: [] };
  private tracks: number[] = [];
  private ranges: [number, number][] = [];
  private rings: Ring[] = [];
  private ringKey = '';

  // the clock between two steps
  private g = -1;
  private since = 0;

  private fired = new Map<number, ({ at: number; note: Note | null } | undefined)[]>();
  private struck = new Map<number, number>();

  constructor(private o: { view: () => BoardView; words: () => ProjectWords; foot: (v: BoardView) => [string, string] }) {}

  private stepMs() { return 15000 / this.o.view().project.bpm; }
  /** steps since Play, with the fraction */
  private phase(now: number) { return this.g < 0 ? 0 : this.g + Math.min(1, Math.max(0, now - this.since) / this.stepMs()); }

  /** A hit is heard this moment. Its step is announced just after it, so the clock says which one it is. */
  hit(track: number, vel: number) {
    const now = performance.now();
    this.struck.set(track, now);
    if (this.g < 0 || vel <= 0) return;
    let f = this.fired.get(track);
    if (!f) this.fired.set(track, (f = []));
    const slot = Math.round(this.phase(now)) % 16;
    f[slot] = { at: now, note: this.rings[this.tracks.indexOf(track)]?.slots[slot] ?? null };
  }

  private take(v: BoardView, now: number) {
    if (v.project !== this.seen) {
      this.seen = v.project;
      this.sections = sectionsOf(v.project, this.o.words().silence);
      this.tracks = ringTracks(v.project);
      this.ranges = rangesOf(v.project);
      this.ringKey = '';
    }
    const g = v.playing ? v.pos.g : -1;
    if (g !== this.g) { this.g = g; this.since = now; if (g < 0) this.fired.clear(); }
    const key = `${g}:${v.pos.bar}:${v.queued}:${v.ahead.jump?.start}:${v.ahead.hold?.start}`;
    if (key !== this.ringKey) { this.ringKey = key; this.rings = ringsOf(v.project, this.tracks, this.ranges, v.pos, v.ahead); }
  }

  frame(now: number, depth: number, still: boolean): Frame {
    const v = this.o.view();
    this.take(v, now);
    const { items, song } = this.sections;
    const at = placeIn(this.sections, v.pos.g < 0 ? { ...v.pos, bar: Math.max(0, v.pos.bar), pattern: v.project.current } : v.pos);
    const phase = this.phase(now);

    const { jump, hold } = v.ahead;
    const find = (start: number) => items.findIndex((x) => x.start === start);
    const queued = song ? (jump ? find(jump.start) : -1) : v.queued === null ? -1 : find(v.queued);
    const after = queued >= 0 ? queued : hold || !song || items.length < 2 ? -1 : (at.i + 1) % items.length;

    return {
      playing: v.playing,
      g: this.g,
      phase,
      section: at.i,
      part: song && items[at.i] ? { into: at.bar + (phase % 16) / 16, left: items[at.i].bars - at.bar - (phase % 16) / 16 } : undefined,
      stepMs: this.stepMs(),
      rings: {
        rings: this.rings,
        names: this.tracks.map((t) => v.project.tracks[t].name),
        colors: this.tracks.map((t) => TRACK_COLORS[v.project.tracks[t].color % TRACK_COLORS.length]),
        heard: (i, s) => glow(this.fired.get(this.tracks[i])?.[s], now, this.stepMs()),
        flash: (i) => (still ? 0 : Math.exp(-(now - (this.struck.get(this.tracks[i]) ?? -Infinity)) / 180) * Math.min(1, depth)),
      },
      strip: (c, r, pulse) => drawSong(c, r, {
        sections: this.sections, now: at.i, bar: at.bar, phase: phase % 16, playing: v.playing, next: after, queued, held: !!hold,
        pulse, text: this.o.words(),
      }),
      foot: this.o.foot(v),
    };
  }
}
