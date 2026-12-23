import { DEFAULT_NOTES, isMelodic, isPoly, type Project, type TrackKind } from './model';
import { rects, rowsFor, windowFor } from './pianoroll';

/**
 * The columns of the clip grid: every track is one of its own, each drum of the kit too, unless the drums are folded into one. Pure, so it is tested.
 */
export const isDrum = (kind: TrackKind | 'beat') => kind === 'kick' || kind === 'snare' || kind === 'hat';

export interface Column {
  /** stable id: `t<index>` of its track, 'beat' for the folded drums */
  id: string;
  kind: TrackKind | 'beat';
  /** the column's track; every drum in project order when they are folded */
  tracks: number[];
  /** colour index of the column */
  color: number;
  name: string;
}

/** `folded`: the drums are one column where the first of them stands. Only the view changes, never the project. */
export function columns(p: Project, folded = false): Column[] {
  const kit = folded && canFold(p) ? drumTracks(p) : [];
  return p.tracks.flatMap((t, i): Column[] =>
    !kit.includes(i) ? [{ id: `t${i}`, kind: t.kind, tracks: [i], color: t.color, name: t.name }]
    : i === kit[0] ? [{ id: 'beat', kind: 'beat', tracks: kit, color: t.color, name: 'Drums' }]
    : []);
}

/** Every drum of the project in track order: what a drum's editor shows around it. */
export const drumTracks = (p: Project): number[] => p.tracks.flatMap((t, i) => (isDrum(t.kind) ? [i] : []));

/** One drum is a column already: there is nothing to fold. */
export const canFold = (p: Project): boolean => drumTracks(p).length > 1;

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

/** Loop length of a column's clip: its longest track, of those that have a clip here. */
export function clipLen(p: Project, c: Column, scene: number): number {
  const pt = p.patterns[scene];
  if (!pt) return 16;
  const on = c.tracks.filter((t) => pt.has[t]);
  return Math.max(1, ...(on.length ? on : c.tracks).map((t) => Math.min(pt.trackLen[t] ?? pt.length, pt.length)));
}

/** One row of the simple roll: a pitch of a track, or (pitch null) a drum track's on/off hits. */
export interface RollRow {
  track: number;
  /** midi pitch, or the slice index on a sampler; null for a drum row */
  note: number | null;
  label: string;
}

/** Rows of the roll, top to bottom. Melodic: pitches folded to the key around the clip's notes; a drum: its own row on top, then the rest of the kit; the folded drums: a row each, in order; sampler: one row per slice. */
export function rollRows(p: Project, c: Column, scene: number, fold: boolean, window?: [number, number], extra: number[] = []): RollRow[] {
  const pt = p.patterns[scene];
  const t = c.tracks[0];
  if (c.kind === 'beat') return c.tracks.map((x) => ({ track: x, note: null, label: p.tracks[x].name }));
  if (isDrum(c.kind)) return [t, ...drumTracks(p).filter((x) => x !== t)].map((x) => ({ track: x, note: null, label: p.tracks[x].name }));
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
    // a line per drum
    c.tracks.forEach((d, r) => {
      if (!pt.has[d]) return;
      const n = Math.min(pt.trackLen[d] ?? pt.length, total);
      for (let i = 0; i < n; i++) if (pt.steps[d][i]?.on) out.push({ x: i / total, y: (r + 0.5) / c.tracks.length, w: 1 / total });
    });
    return out;
  }
  const t = c.tracks[0];
  const len = Math.min(pt.trackLen[t] ?? pt.length, pt.length);
  if (isDrum(c.kind)) {
    // a line per bar (at most four), so a beat of eight bars is a picture and not a smear
    const bars = Math.min(4, Math.max(1, Math.ceil(total / 16)));
    const wide = Math.min(16, total);
    for (let i = 0; i < Math.min(len, bars * 16); i++) if (pt.steps[t][i]?.on) out.push({ x: (i % 16) / wide, y: (Math.floor(i / 16) + 0.5) / bars, w: 1 / wide });
    return out;
  }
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

// --- one fader over several drums ---

/** The level a column's fader shows: its loudest track. */
export const columnVol = (p: Project, c: Column) => Math.max(...c.tracks.map((t) => p.tracks[t].vol));

/** How far each track stands below the loudest, in dB; a silent one stays silent, unless all of them are. */
export function balanceOf(vols: number[], min = -60): number[] {
  const top = Math.max(...vols);
  return vols.map((v) => (top <= min ? 0 : v <= min ? -Infinity : v - top));
}

/** The volumes with the loudest track at `to` dB and the others below it as before. */
export const atLevel = (balance: number[], to: number, min = -60, max = 6): number[] =>
  balance.map((d) => (to <= min ? min : Math.max(min, Math.min(max, to) + d)));

/** A column is muted (soloed) when all its tracks are. */
export const columnMuted = (p: Project, c: Column) => c.tracks.every((t) => p.tracks[t].muted);
export const columnSolo = (p: Project, c: Column) => c.tracks.every((t) => p.tracks[t].solo);
