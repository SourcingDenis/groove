import type { Note, Ring, Sections } from './data';
import { TRAIL } from './data';
import { cells, cellTop, type Rect } from './layout';
import { NOW, TEXT } from '../palette';

/** The drawing itself. A track is its colour: faint where a note waits, full while it sounds. Amber is this moment, and only ever a thin or small thing. */
export const INK = { back: '#060607', line: '#26282c', dim: '#5b5f68', grey: '#9a9ea7', white: TEXT, now: NOW, ember: '#3d2c04', part: '#141518' };
/** names in the letters of the interface, counters in its digits */
export const WORDS = "'Onest', system-ui, sans-serif", DIGITS = "'Martian Mono', ui-monospace, monospace";
const TAU = Math.PI * 2;
type C = CanvasRenderingContext2D;

export const font = (c: C, px: number, weight = 500, family = WORDS) => { c.font = `${weight} ${Math.round(px * 10) / 10}px ${family}`; };
/** the text as large as `px`, or smaller until it fits */
function fit(c: C, text: string, px: number, width: number, weight: number, family = WORDS) {
  font(c, px, weight, family);
  const w = c.measureText(text).width;
  if (w > width) font(c, Math.max(9, (px * width) / w), weight, family);
}

/** short corners instead of a frame */
export function corners(c: C, r: Rect) {
  const k = Math.min(12, r.w / 8, r.h / 8);
  c.strokeStyle = INK.dim;
  c.lineWidth = 1;
  c.beginPath();
  for (const [x, y, dx, dy] of [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x, r.y + r.h, 1, -1], [r.x + r.w, r.y + r.h, -1, -1]]) {
    c.moveTo(x + dx * k, y); c.lineTo(x, y); c.lineTo(x, y + dy * k);
  }
  c.stroke();
}

export interface RingsView {
  rings: Ring[];
  names: string[];
  /** the track's colour, for every ring */
  colors: string[];
  /** steps into the bar, with the fraction */
  phase: number;
  playing: boolean;
  /** what slot `s` of ring `i` last played: how lit it still is (0..1), and how many steps of it have sounded */
  heard: (i: number, s: number) => { note: Note | null; heat: number; steps: number } | null;
  /** the last hit of ring `i`, 0..1 */
  flash: (i: number) => number;
  kick: number;
}

export function drawRings(c: C, r: Rect, v: RingsView) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const R = Math.min(r.w, r.h) / 2 - 4;
  const hole = R * 0.2;
  const n = Math.max(1, v.rings.length);
  const outer = R * 0.93;
  const band = (outer - hole) / n;
  const angle = (s: number) => (s / 16) * TAU - Math.PI / 2;

  // the ruler round the edge
  c.lineWidth = 1;
  c.strokeStyle = INK.dim;
  c.beginPath();
  for (let i = 0; i < 64; i++) {
    const a = angle(i / 4);
    const from = R * (i % 16 === 0 ? 0.945 : i % 4 === 0 ? 0.965 : 0.985);
    c.moveTo(cx + Math.cos(a) * from, cy + Math.sin(a) * from);
    c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
  }
  c.stroke();
  // the four beats, through all rings
  c.strokeStyle = INK.line;
  c.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = angle(i * 4);
    c.moveTo(cx + Math.cos(a) * hole, cy + Math.sin(a) * hole);
    c.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
  }
  c.stroke();

  v.rings.forEach((ring, i) => {
    const from = hole + i * band;
    const flash = v.flash(i);
    c.lineWidth = 1;
    c.strokeStyle = INK.line;
    c.beginPath(); c.arc(cx, cy, from, 0, TAU); c.stroke();
    if (flash > 0.02) {
      // a hit sends one thin line round its ring
      c.globalAlpha = flash * 0.8;
      c.strokeStyle = v.colors[i];
      c.beginPath(); c.arc(cx, cy, from + band / 2, 0, TAU); c.stroke();
      c.globalAlpha = 1;
    }
    ring.slots.forEach((written, k) => {
      const h = v.heard(i, k);
      const heat = h?.heat ?? 0;
      // a long note is still there while it sounds, though its place already belongs to the next bar
      const s = heat > 0.02 ? (h!.note ?? written) : written;
      if (!s) return;
      const thick = Math.max(1.5, band * (0.16 + 0.3 * s.vel));
      const at = from + thick / 2 + band * 0.1 + (band * 0.8 - thick) * s.high;
      const a0 = angle(k) + 0.012;
      const a1 = angle(k + Math.min(16, Math.max(0.55, s.len - 0.25)));
      const behind = v.playing ? (v.phase - k + 16) % 16 : 99;
      c.globalAlpha = ring.on ? (behind < TRAIL ? 0.22 : 0.26 + 0.24 * s.vel) : 0.1;
      c.strokeStyle = v.colors[i];
      c.lineWidth = thick;
      c.beginPath(); c.arc(cx, cy, at, a0, a1); c.stroke();
      if (heat > 0.02) {
        c.globalAlpha = heat;
        c.lineWidth = thick + band * 0.22 * heat;
        c.beginPath(); c.arc(cx, cy, at, a0, Math.min(a1, angle(k + Math.max(0.55, h!.steps)))); c.stroke();
      }
      c.globalAlpha = 1;
    });
  });
  c.strokeStyle = INK.dim;
  c.lineWidth = 1;
  c.beginPath(); c.arc(cx, cy, outer, 0, TAU); c.stroke();

  // the playhead
  if (v.playing) {
    const a = angle(v.phase);
    c.strokeStyle = INK.now;
    c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * hole, cy + Math.sin(a) * hole); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke();
    c.fillStyle = INK.now;
    c.beginPath(); c.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, Math.max(2.5, R * 0.012), 0, TAU); c.fill();
  }
  // the heart: the kick
  c.strokeStyle = v.kick > 0.05 ? INK.white : INK.dim;
  c.lineWidth = 1 + 3 * v.kick;
  c.beginPath(); c.arc(cx, cy, hole * (0.45 + 0.4 * v.kick), 0, TAU); c.stroke();

  // names only where a ring is wide enough to carry one
  if (band >= 16) {
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    font(c, Math.min(14, band * 0.58));
    v.rings.forEach((ring, i) => {
      const y = cy - (hole + i * band + band / 2);
      const text = v.names[i];
      const w = c.measureText(text).width;
      c.fillStyle = INK.back;
      c.globalAlpha = 0.75;
      c.fillRect(cx - w - 12, y - band * 0.3, w + 8, band * 0.6);
      c.globalAlpha = 1;
      c.fillStyle = v.flash(i) > 0.4 ? INK.white : ring.on ? v.colors[i] : INK.dim;
      c.fillText(text, cx - w - 8, y);
    });
  }
}

const POINTS = 512;
/** Where to begin so that the wave stands still: the steepest way up through zero in the first half. */
export function steady(wave: ArrayLike<number>, from: number, span: number): number {
  let best = from, rise = 0;
  for (let i = from + 1; i < from + span; i++) if (wave[i - 1] <= 0 && wave[i] > 0 && wave[i] - wave[i - 1] > rise) { rise = wave[i] - wave[i - 1]; best = i; }
  return best;
}
/** `past`: earlier pictures of the wave, the newest first; the first one is what sounds now. */
export function drawWave(c: C, r: Rect, past: Float32Array[], level: number) {
  const mid = r.y + r.h / 2;
  c.strokeStyle = INK.line;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(r.x, mid); c.lineTo(r.x + r.w, mid);
  for (let i = 0; i <= 32; i++) { const k = i % 8 ? 3 : 7; const x = r.x + (r.w * i) / 32; c.moveTo(x, mid - k); c.lineTo(x, mid + k); }
  c.stroke();
  for (let p = past.length - 1; p >= 0; p--) {
    const now = p === 0;
    const w = past[p];
    c.strokeStyle = now && level > 0.03 ? INK.white : INK.grey;
    c.globalAlpha = now ? 1 : 0.4 * (1 - p / past.length);
    c.lineWidth = now ? Math.max(1.5, r.h / 220) : 1;
    c.beginPath();
    for (let i = 0; i < w.length; i++) {
      const x = r.x + (r.w * i) / (w.length - 1);
      const y = mid - Math.max(-1, Math.min(1, w[i])) * r.h * 0.46;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}
/** One picture of the wave out of the scope's samples, evened out so that a quiet beat is still seen. */
export function shot(wave: Float32Array, gain: number): Float32Array {
  const span = 2048;
  const from = steady(wave, wave.length - span * 2, span);
  return Float32Array.from({ length: POINTS }, (_, i) => wave[from + Math.round((i / (POINTS - 1)) * (span - 1))] * gain);
}

export const COLUMNS = 96;
/** The spectrum on a scale of octaves, 0..1, lows on the left; highs are lifted 3 dB an octave, as the ear hears them. */
export function landscape(spectrum: ArrayLike<number>, hz: number): Float32Array {
  const per = hz / 2 / spectrum.length;
  return Float32Array.from({ length: COLUMNS }, (_, i) => {
    const a = 35 * 400 ** (i / COLUMNS), b = 35 * 400 ** ((i + 1) / COLUMNS);
    const lo = Math.max(1, Math.floor(a / per)), hi = Math.max(lo + 1, Math.ceil(b / per));
    let top = -120;
    for (let k = lo; k < Math.min(hi, spectrum.length); k++) top = Math.max(top, spectrum[k]);
    return Math.min(1, Math.max(0, (top + 3 * Math.log2(a / 35) + 88) / 66));
  });
}
/** Rows of the spectrum, the newest in front; `slide` 0..1 is how far the next row is on its way. */
export function drawRelief(c: C, r: Rect, rows: Float32Array[], slide: number, depth: number, playing: boolean, height = 1) {
  c.lineWidth = 1;
  const rise = r.h * 0.5 * height;
  for (let k = Math.min(rows.length, depth) - 1; k >= 0; k--) {
    const z = (k + slide) / depth;
    const near = 1 - z;
    const w = r.w * (0.55 + 0.45 * near * near);
    const x0 = r.x + (r.w - w) / 2;
    const base = r.y + r.h * (0.4 + 0.58 * near * near);
    const row = rows[k];
    c.beginPath();
    for (let i = 0; i < COLUMNS; i++) {
      // the ends lie flat, so the hill stands in the plain
      const edge = Math.min(1, Math.min(i, COLUMNS - 1 - i) / 6);
      const x = x0 + (w * i) / (COLUMNS - 1);
      const y = Math.max(r.y, base - row[i] ** 1.6 * edge * rise * (0.45 + 0.55 * near));
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    const front = k === 0 && playing;
    c.globalAlpha = 1;
    c.fillStyle = INK.back;
    c.fill();
    c.strokeStyle = front ? INK.now : INK.white;
    c.globalAlpha = front ? 1 : 0.08 + 0.62 * near ** 1.5;
    c.lineWidth = front ? 1.8 : 1;
    c.stroke();
  }
  c.globalAlpha = 1;
}

export interface SongView {
  sections: Sections;
  /** the section that plays (-1 = none), the bar in it and the step in the bar with its fraction */
  now: number;
  bar: number;
  phase: number;
  playing: boolean;
  next: number;
  queued: number;
  held: boolean;
  /** slow 0..1 wave for the part that waits */
  pulse: number;
  text: { bar: string; next: string };
}
export function drawSong(c: C, r: Rect, v: SongView) {
  const { items } = v.sections;
  const top = cellTop(r);
  const head = top - r.y;
  const cur = items[v.now];
  c.textBaseline = 'alphabetic';
  if (cur) {
    const right = Math.min(r.w * 0.42, 420);
    c.textAlign = 'left';
    c.fillStyle = INK.white;
    fit(c, cur.name, head * 0.86, r.w - right - 16, 600);
    c.fillText(cur.name, r.x, top - head * 0.2);
    c.textAlign = 'right';
    const count = `${v.text.bar} ${v.bar + 1}/${cur.bars}`;
    c.fillStyle = v.playing ? INK.now : INK.grey;
    fit(c, count, Math.min(20, head * 0.33), right, 600, DIGITS);
    c.fillText(count, r.x + r.w, r.y + head * 0.38);
    const to = items[v.next];
    if (to) {
      const line = `${v.text.next} ${to.name}`;
      c.fillStyle = INK.grey;
      fit(c, line, Math.min(16, head * 0.27), right, 500);
      c.fillText(line, r.x + r.w, r.y + head * 0.76);
    }
  }
  const h = r.y + r.h - top;
  for (const cell of cells(items.map((x) => x.bars), r.w, v.now)) {
    const s = items[cell.i];
    const x = r.x + cell.x;
    const on = cell.i === v.now;
    const w = cell.w - 3;
    const y = (e: number) => top + h - 2 - e * (h - 8 - Math.min(16, Math.max(11, h * 0.12)));
    const step = w / s.energy.length;
    c.beginPath();
    c.moveTo(x, top + h);
    s.energy.forEach((e, i) => { c.lineTo(x + i * step, y(e)); c.lineTo(x + (i + 1) * step, y(e)); });
    c.lineTo(x + w, top + h);
    c.fillStyle = on && v.playing ? INK.ember : INK.part;
    c.fill();
    c.strokeStyle = on ? INK.white : INK.dim;
    c.lineWidth = 1;
    c.stroke();
    if (!on) {
      c.textAlign = 'left';
      c.fillStyle = INK.grey;
      const px = Math.min(16, Math.max(11, h * 0.12));
      fit(c, s.name, px, w - 4, 500);
      c.fillText(s.name, x + 2, top + px - 1);
    }
    if (on && v.held) {
      c.strokeStyle = INK.white;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x + 8, top + 1); c.lineTo(x + 1, top + 1); c.lineTo(x + 1, top + h - 1); c.lineTo(x + 8, top + h - 1);
      c.moveTo(x + w - 8, top + 1); c.lineTo(x + w - 1, top + 1); c.lineTo(x + w - 1, top + h - 1); c.lineTo(x + w - 8, top + h - 1);
      c.stroke();
    }
    if (cell.i === v.queued) {
      c.globalAlpha = 0.35 + 0.65 * v.pulse;
      c.strokeStyle = INK.now;
      c.lineWidth = 2;
      c.strokeRect(x + 1, top + 1, w - 2, h - 2);
      c.globalAlpha = 1;
    }
    if (on && v.playing) {
      const px = x + (w * (v.bar + v.phase / 16)) / s.bars;
      c.fillStyle = INK.now;
      c.fillRect(px - 1, top - 2, 2, h + 4);
    }
  }
}

export interface EnergyView {
  title: string;
  /** right of the title, and under it */
  count: string;
  sub: string;
  /** how loud each bar was, 0..1, the newest last; `of` of them fit */
  bars: number[];
  of: number;
  /** how far into the newest bar, 0..1 */
  into: number;
}
/** The last bars of sound from outside: where the song strip stands, with the newest at the right. */
export function drawEnergy(c: C, r: Rect, v: EnergyView) {
  const top = cellTop(r);
  const head = top - r.y;
  const right = Math.min(r.w * 0.42, 420);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillStyle = INK.white;
  fit(c, v.title, head * 0.86, r.w - right - 16, 600);
  c.fillText(v.title, r.x, top - head * 0.2);
  c.textAlign = 'right';
  c.fillStyle = INK.now;
  fit(c, v.count, Math.min(20, head * 0.33), right, 600, DIGITS);
  c.fillText(v.count, r.x + r.w, r.y + head * 0.38);
  c.fillStyle = INK.grey;
  fit(c, v.sub, Math.min(16, head * 0.27), right, 500);
  c.fillText(v.sub, r.x + r.w, r.y + head * 0.76);

  const h = r.y + r.h - top;
  const w = r.w / v.of;
  // what is within 21 dB of the loudest of them is seen (the level runs over 60 dB)
  const loud = Math.max(0.35, ...v.bars);
  const first = v.of - v.bars.length;
  v.bars.forEach((b, i) => {
    const last = i === v.bars.length - 1;
    const e = Math.min(1, Math.max(0.04, (b - (loud - 0.35)) / 0.35));
    const x = r.x + (first + i) * w;
    const y = top + h - 2 - e * (h - 6);
    c.fillStyle = last ? INK.ember : INK.part;
    c.fillRect(x, y, Math.max(1, w - 3), top + h - y);
    c.strokeStyle = last ? INK.white : INK.dim;
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, Math.max(1, w - 4), top + h - y - 1);
  });
  // a mark every four bars, where the phrases begin
  c.strokeStyle = INK.line;
  c.beginPath();
  for (let k = 0; k <= v.of; k += 4) { const x = r.x + k * w - 1.5; c.moveTo(x, top + h - 8); c.lineTo(x, top + h); }
  c.stroke();
  const px = r.x + (v.of - 1) * w + (w - 3) * v.into;
  c.fillStyle = INK.now;
  c.fillRect(px - 1, top - 2, 2, h + 4);
}

export function drawFoot(c: C, r: Rect, left: string, right: string) {
  c.textBaseline = 'middle';
  c.fillStyle = INK.dim;
  font(c, 12);
  c.textAlign = 'left';
  c.fillText(left, r.x, r.y + r.h / 2);
  c.textAlign = 'right';
  c.fillText(right, r.x + r.w, r.y + r.h / 2);
}

