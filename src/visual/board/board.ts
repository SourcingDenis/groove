import type { PlayPosition } from '../../engine/engine';
import type { ScopeRead } from '../../engine/scope';
import type { Project } from '../../model';
import type { VisualSignal } from '../signal';
import { placeIn, rangesOf, ringsOf, ringTracks, sectionsOf, type Ahead, type Note, type Ring, type Sections } from './data';
import { look } from './camera';
import { between, ease, layout, planOf, SHAPES, type Places, type Plan, type Rect, type ShapeId } from './layout';
import { COLUMNS, corners, DIGITS, drawFoot, drawGlobe, drawKnot, drawRelief, drawRings, drawSong, drawTunnel, drawWave, INK, knot, landscape, shot, WORDS } from './shapes';
import { TRACK_COLORS } from '../palette';

export interface BoardView {
  project: Project;
  pos: PlayPosition;
  playing: boolean;
  ahead: Ahead;
  /** Session: the scene that waits for its bar */
  queued: number | null;
}
export interface BoardOptions {
  view: () => BoardView;
  signal: (dt: number) => VisualSignal;
  scope: () => ScopeRead | null;
  intensity: () => number;
  words: () => { bar: string; next: string; silence: string };
  foot: (v: BoardView) => [string, string];
  /** the number of the layout (`planOf`) */
  seed: () => number;
  /** goes in to a shape between two changes */
  camera: () => boolean;
  /** reduced motion: no pulses, no camera, nothing flies, and the shapes stay where they are */
  still: boolean;
}

/** seconds a shape takes to change places */
const MOVE = 1.4;
/** bars between two changes when the part goes on, and the shortest time between any two */
const TURN = 8;
const LEAST = 4;
const DEPTH = 34;
const ROW_MS = 85;
const GHOSTS = 5;

/** Draws the track itself. The same life as Lumen: rests when hidden, lowers its resolution when frames get slow. */
export class Board {
  scale = 1;
  /** ms the last frames took to draw, smoothed */
  cost = 0;
  private c: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private ema = 16;
  private ro: ResizeObserver;
  private w = 2;
  private h = 2;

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
  private waves: Float32Array[] = [new Float32Array(512)];
  private knots: Float32Array[] = [];
  private waveAt = 0;
  private gain = 1;
  private rows: Float32Array[] = Array.from({ length: DEPTH }, () => new Float32Array(COLUMNS));
  private rowAt = 0;

  private main = 0;
  /** what is on screen now, and what was when the last move began */
  private shown: Places['shapes'] = {};
  private from: Places['shapes'] = {};
  private view: Rect | null = null;
  private viewFrom: Rect | null = null;
  private moved = -Infinity;
  private plan: Plan = planOf(0);
  private seed = 0;
  private filmed = false;
  private turns = 0;
  /** steps the turning shapes have turned for */
  private spin = 0;
  private turnedAt = 0;
  private section = -2;

  constructor(private canvas: HTMLCanvasElement, private o: BoardOptions) {
    this.c = canvas.getContext('2d', { alpha: false })!;
    this.ro = new ResizeObserver(() => { this.resize(); if (!this.raf) return; this.draw(performance.now(), 0); });
    this.ro.observe(canvas);
    this.resize();
    // a canvas does not ask for a font by itself: until it is here, a frame is drawn in the system's
    for (const f of [WORDS, DIGITS]) void document.fonts?.load(`600 16px ${f}`, 'AЯ').catch(() => {});
  }

  private resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1) * this.scale;
    this.w = Math.max(2, this.canvas.clientWidth);
    this.h = Math.max(2, this.canvas.clientHeight);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const ms = now - this.last;
      if (document.hidden) { this.last = now; return; }
      if (ms < 15) return;
      this.last = now;
      const t = performance.now();
      this.draw(now, Math.min(0.1, ms / 1000));
      this.cost += (performance.now() - t - this.cost) * 0.05;
      this.canvas.dataset.cost = this.cost.toFixed(1);
      this.adapt(ms);
    };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.ro.disconnect(); }

  private adapt(ms: number) {
    // a pause (another tab, a long task) says nothing about the drawing
    if (ms > 200) return;
    this.ema += (ms - this.ema) * 0.05;
    const s = this.ema > 26 ? Math.max(0.5, this.scale - 0.1) : this.ema < 18 && this.scale < 1 ? Math.min(1, this.scale + 0.1) : this.scale;
    if (Math.abs(s - this.scale) > 1e-6) { this.scale = s; this.ema = 21; this.resize(); }
  }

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

  private turn(section: number, now: number) {
    if (this.g < 0) { this.turnedAt = 0; return; }
    if (section === this.section && this.g >= this.turnedAt && this.g - this.turnedAt < TURN * 16) return;
    const first = this.section === -2;
    const soon = this.g >= this.turnedAt && this.g - this.turnedAt < LEAST * 16;
    this.section = section;
    if (first || soon || this.o.still) return;
    this.turnedAt = this.g;
    this.turns++;
    this.main++;
    this.move(now);
  }
  /** Something goes elsewhere: from where everything is this moment. */
  private move(now: number) {
    this.from = this.shown;
    this.viewFrom = this.view;
    this.moved = this.o.still ? -Infinity : now;
  }

  private places(now: number): Places {
    const to = layout(this.w, this.h, this.main, this.plan, this.o.still ? 'tunnel' : undefined);
    const k = ease((now - this.moved) / 1000 / MOVE);
    if (k < 1) {
      // one that comes or goes grows out of its middle, or shrinks into it
      const point = (r: Rect): Rect => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 });
      const mid: Places['shapes'] = {};
      for (const id of SHAPES) {
        const a = this.from[id], b = to.shapes[id];
        if (a || b) mid[id] = between(a ?? point(b!), b ?? point(a!), k);
      }
      to.shapes = mid;
    }
    this.shown = to.shapes;
    return to;
  }

  /** The piece of the stage that fills it. */
  private film(pl: Places, at: { i: number; bar: number }, phase: number, now: number): Rect {
    let to = pl.stage;
    if (this.filmed && this.g >= 0) {
      const target = layout(this.w, this.h, this.main, this.plan).shapes;
      const into = at.bar + (phase % 16) / 16;
      const part = this.sections.song ? this.sections.items[at.i] : undefined;
      to = look(
        { since: Math.max(0, (phase - this.turnedAt) / 16), into: part ? into : Infinity, left: part ? part.bars - into : Infinity },
        TURN, this.turns, this.seed, pl.stage, target[pl.big]!, SHAPES.flatMap((id) => (id !== pl.big && target[id] ? [target[id]!] : [])),
      );
    }
    const k = ease((now - this.moved) / 1000 / MOVE);
    return (this.view = k < 1 && this.viewFrom ? between(this.viewFrom, to, k) : to);
  }

  private listen(now: number, playing: boolean) {
    const read = this.o.scope();
    if (!read) return;
    if (now - this.waveAt > 30) {
      this.waveAt = now;
      let top = 0;
      for (let i = read.wave.length - 4096; i < read.wave.length; i++) top = Math.max(top, Math.abs(read.wave[i]));
      // a quiet mix fills the picture too, but never by more than four times, and silence stays silence
      this.gain += (Math.min(4, 0.85 / Math.max(0.02, top)) - this.gain) * (top * this.gain > 1 ? 0.5 : 0.02);
      this.waves.unshift(shot(read.wave, this.gain));
      this.waves.length = Math.min(this.waves.length, GHOSTS);
      if (this.shown.knot) {
        this.knots.unshift(knot(read.wave, this.gain));
        this.knots.length = Math.min(this.knots.length, GHOSTS);
      }
    }
    if (playing && now - this.rowAt >= ROW_MS) {
      this.rowAt = now;
      this.rows.unshift(landscape(read.spectrum, read.hz));
      this.rows.length = DEPTH;
    }
  }

  private draw(now: number, dt: number) {
    const { c } = this;
    const v = this.o.view();
    const sig = this.o.signal(dt || 1 / 60);
    this.take(v, now);
    this.listen(now, v.playing);
    const { items, song } = this.sections;
    const at = placeIn(this.sections, v.pos.g < 0 ? { ...v.pos, bar: Math.max(0, v.pos.bar), pattern: v.project.current } : v.pos);
    const seed = this.o.seed(), film = this.o.camera() && !this.o.still;
    if (seed !== this.seed || film !== this.filmed) {
      // the first picture is simply there
      if (this.view) this.move(now);
      this.seed = seed;
      this.filmed = film;
      this.plan = planOf(seed);
    }
    this.turn(at.i, now);
    const pl = this.places(now);
    const phase = this.phase(now);
    const view = this.film(pl, at, phase, now);
    const depth = this.o.intensity();
    const kick = this.o.still ? 0 : Math.min(1, sig.kick * depth);
    if (v.playing && !this.o.still) this.spin += (dt * 1000) / this.stepMs();
    const slide = v.playing ? Math.min(1, (now - this.rowAt) / ROW_MS) : 0;
    const notes = {
      rings: this.rings,
      names: this.tracks.map((t) => v.project.tracks[t].name),
      colors: this.tracks.map((t) => TRACK_COLORS[v.project.tracks[t].color % TRACK_COLORS.length]),
      phase: phase % 16,
      playing: v.playing,
      heard: (i: number, s: number) => {
        const f = this.fired.get(this.tracks[i])?.[s];
        if (!f) return null;
        const steps = (now - f.at) / this.stepMs();
        // full at the hit, calmer while the note is held, gone soon after it ends
        const over = Math.max(0, steps - (f.note?.len ?? 1));
        return { note: f.note, steps, heat: (0.55 + 0.45 * Math.exp(-steps)) * Math.exp(-over * this.stepMs() / 260) };
      },
      flash: (i: number) => (this.o.still ? 0 : Math.exp(-(now - (this.struck.get(this.tracks[i]) ?? -Infinity)) / 180) * Math.min(1, depth)),
    };
    const draw: Record<ShapeId, (r: Rect) => void> = {
      rings: (r) => drawRings(c, r, { ...notes, kick }),
      relief: (r) => drawRelief(c, r, this.rows, slide, DEPTH, v.playing, 0.7 + 0.3 * depth),
      knot: (r) => drawKnot(c, r, this.knots, (this.spin / 128) * Math.PI * 2 + 0.6, sig.level),
      tunnel: (r) => drawTunnel(c, r, notes),
      globe: (r) => drawGlobe(c, r, this.rows, slide, v.playing),
      wave: (r) => drawWave(c, r, this.waves, sig.level),
    };

    c.fillStyle = INK.back;
    c.fillRect(0, 0, this.w, this.h);
    c.save();
    c.beginPath();
    c.rect(pl.stage.x, pl.stage.y, pl.stage.w, pl.stage.h);
    c.clip();
    const zoom = pl.stage.w / view.w;
    c.scale(zoom, zoom);
    c.translate(-view.x, -view.y);
    // the large one last: it goes over the others while they change places
    for (const id of [...SHAPES.filter((x) => x !== pl.big), pl.big]) {
      const r = pl.shapes[id];
      if (!r || r.w < 16 || r.h < 16) continue;
      if (r.x > view.x + view.w || r.x + r.w < view.x || r.y > view.y + view.h || r.y + r.h < view.y) continue;
      draw[id](r);
      corners(c, r);
    }
    c.restore();

    const { jump, hold } = v.ahead;
    const find = (start: number) => items.findIndex((x) => x.start === start);
    const queued = song ? (jump ? find(jump.start) : -1) : v.queued === null ? -1 : find(v.queued);
    const after = queued >= 0 ? queued : hold || !song || items.length < 2 ? -1 : (at.i + 1) % items.length;
    drawSong(c, pl.song, {
      sections: this.sections, now: at.i, bar: at.bar, phase: phase % 16, playing: v.playing, next: after, queued, held: !!hold,
      pulse: this.o.still ? 1 : 0.5 + 0.5 * Math.sin(now / 160), text: this.o.words(),
    });
    drawFoot(c, pl.foot, ...this.o.foot(v));
  }
}
