import { DEFAULT_NOTES, isMelodic, isPoly, type Project, type TrackKind } from './model';
import { rects, rowsFor, windowFor } from './pianoroll';

/**
 * The phone's simple interface shows instruments, not tracks: every drum track (kick, snare, hat)
 * is one "Beat" column, every other track is a column of its own. Pure, so it is tested.
 */
export const isDrum = (kind: TrackKind) => kind === 'kick' || kind === 'snare' || kind === 'hat';

export interface Column {
  /** stable id: 'beat' for the drums, `t<index>` for a single track */
  id: string;
  kind: 'beat' | TrackKind;
  /** track indices in the column, in project order */
  tracks: number[];
  /** colour index of the column (the first track's) */
  color: number;
  name: string;
}

export function columns(p: Project): Column[] {
  const out: Column[] = [];
  let beat: Column | null = null;
  p.tracks.forEach((t, i) => {
    if (isDrum(t.kind)) {
      if (!beat) {
        beat = { id: 'beat', kind: 'beat', tracks: [], color: t.color, name: 'Beat' };
        out.push(beat);
      }
      beat.tracks.push(i);
    } else out.push({ id: `t${i}`, kind: t.kind, tracks: [i], color: t.color, name: t.name });
  });
  return out;
}

/** The mixer's strips: the columns, with every drum a strip of its own after the Beat when it is unfolded. */
export const strips = (p: Project, cols: Column[], unfolded: boolean): Column[] =>
  cols.flatMap((c) => (c.kind === 'beat' && unfolded
    ? [c, ...c.tracks.map((t): Column => ({ id: `d${t}`, kind: p.tracks[t].kind, tracks: [t], color: p.tracks[t].color, name: p.tracks[t].name }))]
    : [c]));

/** The column a track belongs to. */
export const columnOf = (cols: Column[], track: number) => cols.find((c) => c.tracks.includes(track)) ?? null;

/** A column holds a clip in a scene when any of its tracks does. */
export const hasClip = (p: Project, c: Column, scene: number) => c.tracks.some((t) => !!p.patterns[scene]?.has[t]);

/**
 * What a tap on a grid cell does. An empty slot opens; a clip takes two taps, whoever started it (a tap or its row):
 * the first launches it, or only picks it when it is on already, the second opens it. A stray tap never leaves the grid.
 */
export const clipTap = (c: { has: boolean; /** tapped last, and says "Edit ›" */ chosen: boolean; /** playing, or picked for ▶ */ on: boolean }): 'open' | 'pick' | 'launch' =>
  !c.has || c.chosen ? 'open' : c.on ? 'pick' : 'launch';

/** The scenes that hold at least one clip, in order: the rows of the grid that make a song. */
export const usedScenes = (p: Project): number[] => p.patterns.flatMap((pt, s) => (p.tracks.some((_, t) => pt.has[t]) ? [s] : []));

/** Loop length of a column's clip: its longest track. */
export function clipLen(p: Project, c: Column, scene: number): number {
  const pt = p.patterns[scene];
  if (!pt) return 16;
  return Math.max(1, ...c.tracks.map((t) => Math.min(pt.trackLen[t] ?? pt.length, pt.length)));
}

/** One row of the simple roll: a pitch of a track, or (pitch null) a drum track's on/off hits. */
export interface RollRow {
  track: number;
  /** midi pitch, or the slice index on a sampler; null for a drum row */
  note: number | null;
  label: string;
}

/** Rows of the roll, top to bottom. Melodic: pitches folded to the key around the clip's notes; Beat: one row per drum (hat on top); sampler: one row per slice. */
export function rollRows(p: Project, c: Column, scene: number, fold: boolean, window?: [number, number], extra: number[] = []): RollRow[] {
  const pt = p.patterns[scene];
  if (c.kind === 'beat') return [...c.tracks].reverse().map((t) => ({ track: t, note: null, label: p.tracks[t].name }));
  const t = c.tracks[0];
  const tr = p.tracks[t];
  if (tr.kind === 'sampler') {
    const n = Math.max(1, tr.slices);
    return Array.from({ length: n }, (_, i) => ({ track: t, note: n - 1 - i, label: String(n - i) }));
  }
  const len = Math.min(pt.trackLen[t] ?? pt.length, pt.length);
  const [lo, hi] = window ?? windowFor(pt.steps[t], len, DEFAULT_NOTES[tr.kind]?.[0] ?? 60);
  const used = [...rects(pt.steps[t], len).map((r) => r.pitch), ...extra];
  return rowsFor(p.key, fold, lo, hi, used).map((n) => ({ track: t, note: n, label: noteLabel(n) }));
}

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteLabel = (n: number) => `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;

/** Only the rows that hold notes (the ⤡ "fit" view), keeping at least one. */
export function fitRows(p: Project, rows: RollRow[], scene: number): RollRow[] {
  const pt = p.patterns[scene];
  const used = rows.filter((r) => {
    const row = pt.steps[r.track];
    const len = Math.min(pt.trackLen[r.track] ?? pt.length, pt.length);
    return row.slice(0, len).some((s) => s.on && (r.note === null || s.notes.includes(r.note)));
  });
  return used.length ? used : rows.slice(0, 1);
}

/** The phone roll's zoom: the whole clip, a bar across the screen, or half a bar with steps wide enough for a thumb. */
export type RollZoom = 'fit' | 'bar' | 'half';
export const nextZoom = (z: RollZoom): RollZoom => (z === 'bar' ? 'half' : z === 'half' ? 'fit' : 'bar');

/** Width of one step in px for `view` px of notes. */
export function stepWidth(z: RollZoom, view: number, total: number): number {
  if (z === 'fit') return Math.max(10, Math.floor(view / total));
  return Math.max(20, Math.floor(view / (z === 'half' ? 8 : 16)));
}

/** The step at the left edge while the roll follows the playhead: it turns whole bars, or half bars when a bar does not fit. */
export function followPage(head: number, visible: number): number {
  const page = visible >= 16 ? 16 : 8;
  return Math.floor(head / page) * page;
}

/** Thumbnail of a clip: bars in 0..1 coordinates (x along the loop, y top = high), for the grid cells. */
export interface Thumb { x: number; y: number; w: number }
export function thumb(p: Project, c: Column, scene: number): Thumb[] {
  const pt = p.patterns[scene];
  if (!pt) return [];
  const total = clipLen(p, c, scene);
  const out: Thumb[] = [];
  if (c.kind === 'beat') {
    const rows = [...c.tracks].reverse();
    rows.forEach((t, r) => {
      const len = Math.min(pt.trackLen[t] ?? pt.length, pt.length);
      for (let i = 0; i < len; i++) if (pt.steps[t][i]?.on) out.push({ x: i / total, y: (r + 0.5) / rows.length, w: 1 / total });
    });
    return out;
  }
  const t = c.tracks[0];
  const len = Math.min(pt.trackLen[t] ?? pt.length, pt.length);
  const bars = rects(pt.steps[t], len);
  if (!bars.length) return [];
  const lo = Math.min(...bars.map((b) => b.pitch));
  const hi = Math.max(...bars.map((b) => b.pitch));
  const span = Math.max(1, hi - lo);
  for (const b of bars) out.push({ x: b.step / total, y: hi === lo ? 0.5 : 0.1 + 0.8 * (1 - (b.pitch - lo) / span), w: b.len / total });
  return out;
}

/** Notes on these kinds have a length you can drag; drum hits are one step. */
export const canStretch = (kind: TrackKind) => isMelodic(kind) || kind === 'sampler';

/** Notes a sound-preview pad plays: pad 0 is the lowest; melodic pads walk up the key from the track's register. */
export function padNotes(p: Project, track: number, pad: number): number[] {
  const t = p.tracks[track];
  if (!t) return [];
  if (t.kind === 'sampler') return [pad % Math.max(1, t.slices)];
  if (!isMelodic(t.kind)) return [];
  const base = (DEFAULT_NOTES[t.kind]?.[0] ?? 60) - 7;
  const scale = rowsFor(p.key, true, base, base + 36).reverse();
  const n = scale[Math.min(pad, scale.length - 1)];
  return isPoly(t.kind) ? [n, ...[2, 4].map((d) => scale[Math.min(pad + d, scale.length - 1)])] : [n];
}

// --- the simple mixer: one fader per column ---

/** The level a column's fader shows: its loudest track. */
export const columnVol = (p: Project, c: Column) => Math.max(...c.tracks.map((t) => p.tracks[t].vol));

/** New volumes when a column's fader moves from `from` to `to` dB: every track moves by the same amount, so the drum balance stays; silence stays silent at the bottom. */
export function shiftVols(vols: number[], from: number, to: number, min = -60, max = 6): number[] {
  if (to <= min) return vols.map(() => min);
  const d = to - from;
  return vols.map((v) => Math.min(max, Math.max(min, (v <= min ? from : v) + d)));
}

/** A column is muted (soloed) when all its tracks are. */
export const columnMuted = (p: Project, c: Column) => c.tracks.every((t) => p.tracks[t].muted);
export const columnSolo = (p: Project, c: Column) => c.tracks.every((t) => p.tracks[t].solo);

/**
 * Where to scroll a roll so that a take is seen: stays put when all its rows are in view, centres them when they
 * fit, else shows the stretch that holds the most notes (a stray high note must not hide the rest).
 */
export function frameRows(rows: number[], rowH: number, view: number, now: number): number {
  if (!rows.length) return now;
  const lo = Math.min(...rows) * rowH;
  const hi = (Math.max(...rows) + 1) * rowH;
  if (lo >= now && hi <= now + view) return now;
  if (hi - lo <= view) return Math.max(0, (lo + hi - view) / 2);
  const inView = (top: number) => rows.filter((r) => r * rowH >= top && (r + 1) * rowH <= top + view).length;
  return [...new Set(rows)].map((r) => r * rowH).reduce((a, b) => (inView(b) > inView(a) ? b : a));
}
