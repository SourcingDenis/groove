import type { ScopeRead } from '../../engine/scope';
import type { VisualSignal } from '../signal';
import type { Feed } from './feed';
import { between, ease, layout, SHAPES, type Places } from './layout';
import { COLUMNS, corners, DIGITS, drawFoot, drawRelief, drawRings, drawWave, INK, landscape, shot, WORDS } from './shapes';

export interface BoardOptions {
  /** the rings, the strip and the foot */
  feed: Feed;
  signal: (dt: number) => VisualSignal;
  scope: () => ScopeRead | null;
  intensity: () => number;
  /** reduced motion: no pulses, and the shapes stay where they are */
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

/** Draws the music itself. The same life as Lumen: rests when hidden, lowers its resolution when frames get slow. */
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

  private waves: Float32Array[] = [new Float32Array(512)];
  private waveAt = 0;
  private gain = 1;
  private rows: Float32Array[] = Array.from({ length: DEPTH }, () => new Float32Array(COLUMNS));
  private rowAt = 0;

  private main = 0;
  private from = 0;
  private moved = -Infinity;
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

  private turn(section: number, g: number, now: number) {
    if (g < 0) { this.turnedAt = 0; return; }
    if (section === this.section && g >= this.turnedAt && g - this.turnedAt < TURN * 16) return;
    const first = this.section === -2;
    const soon = g >= this.turnedAt && g - this.turnedAt < LEAST * 16;
    this.section = section;
    if (first || soon || this.o.still) return;
    this.turnedAt = g;
    this.from = this.main;
    this.main = (this.main + 1) % SHAPES.length;
    this.moved = now;
  }

  private places(now: number): Places {
    const to = layout(this.w, this.h, this.main);
    const k = ease((now - this.moved) / 1000 / MOVE);
    if (k >= 1) return to;
    const a = layout(this.w, this.h, this.from);
    for (const id of SHAPES) to[id] = between(a[id], to[id], k);
    return to;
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
    }
    if (playing && now - this.rowAt >= ROW_MS) {
      this.rowAt = now;
      this.rows.unshift(landscape(read.spectrum, read.hz));
      this.rows.length = DEPTH;
    }
  }

  private draw(now: number, dt: number) {
    const { c } = this;
    const sig = this.o.signal(dt || 1 / 60);
    const depth = this.o.intensity();
    const f = this.o.feed.frame(now, depth, this.o.still);
    this.listen(now, f.playing);
    this.turn(f.section, f.g, now);
    const pl = this.places(now);
    const kick = this.o.still ? 0 : Math.min(1, sig.kick * depth);

    c.fillStyle = INK.back;
    c.fillRect(0, 0, this.w, this.h);
    drawRelief(c, pl.relief, this.rows, f.playing ? Math.min(1, (now - this.rowAt) / ROW_MS) : 0, DEPTH, f.playing, 0.7 + 0.3 * depth);
    drawWave(c, pl.wave, this.waves, sig.level);
    drawRings(c, pl.rings, { ...f.rings, phase: f.phase % 16, playing: f.playing, kick });
    SHAPES.forEach((id) => corners(c, pl[id]));
    f.strip(c, pl.song, this.o.still ? 1 : 0.5 + 0.5 * Math.sin(now / 160));
    drawFoot(c, pl.foot, ...f.foot);
  }
}
