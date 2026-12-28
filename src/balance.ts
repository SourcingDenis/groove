import type { Project, TrackKind } from './model';
import { holdsNotes } from './engine/sequencer';

/**
 * What the mix has too much and too little of: the power of every track in five zones of the spectrum, the share
 * each zone has of the whole, and how that stands against what the app's own styles have. Pure, so it is tested.
 */
export type ZoneId = 'sub' | 'bass' | 'lowmid' | 'mid' | 'high';

export interface Zone { id: ZoneId; label: string; lo: number; hi: number; /** tracks that belong here, the first is the one to add */ kinds: TrackKind[] }

export const ZONES: Zone[] = [
  { id: 'sub', label: 'Sub', lo: 20, hi: 60, kinds: ['kick', 'bass'] },
  { id: 'bass', label: 'Bass', lo: 60, hi: 150, kinds: ['bass', 'kick'] },
  { id: 'lowmid', label: 'Low mids', lo: 150, hi: 500, kinds: ['chord', 'snare', 'bass'] },
  { id: 'mid', label: 'Mids', lo: 500, hi: 3000, kinds: ['lead', 'chord', 'bell', 'snare'] },
  { id: 'high', label: 'Highs', lo: 3000, hi: 16000, kinds: ['hat'] },
];

const SIZE = 4096;

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const step = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(step * k), s = Math.sin(step * k);
      for (let a = k; a < n; a += len) {
        const b = a + len / 2;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
}

/** Mean power of a sound in each zone, its sides together. Silence is all zeros. */
export function zonePowers(sides: Float32Array[], sr: number): number[] {
  const out = ZONES.map(() => 0);
  const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const norm = window.reduce((s, w) => s + w * w, 0) * SIZE;
  const zoneOf = Array.from({ length: SIZE / 2 }, (_, k) => ZONES.findIndex((z) => (k * sr) / SIZE >= z.lo && (k * sr) / SIZE < z.hi));
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  for (const x of sides) {
    let frames = 0;
    const sum = ZONES.map(() => 0);
    for (let at = 0; at === 0 || at + SIZE <= x.length; at += SIZE / 2) {
      for (let i = 0; i < SIZE; i++) { re[i] = (x[at + i] ?? 0) * window[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 1; k < SIZE / 2; k++) if (zoneOf[k] >= 0) sum[zoneOf[k]] += 2 * (re[k] * re[k] + im[k] * im[k]);
      frames++;
    }
    sum.forEach((p, z) => (out[z] += p / (frames * norm * sides.length)));
  }
  return out;
}

/** What each track gives the mix as it is set now: its measured power at its fader, nothing when it is not heard. */
export function atFaders(p: Pick<Project, 'tracks'>, powers: number[][]): number[][] {
  const solo = p.tracks.some((t) => t.solo);
  return p.tracks.map((t, i) => {
    const gain = t.muted || (solo && !t.solo) ? 0 : 10 ** (t.vol / 10);
    return ZONES.map((_, z) => (powers[i]?.[z] ?? 0) * gain);
  });
}

/** Each zone against the whole mix, in dB (0 = everything is here). -Infinity: nothing there. */
export function shares(mix: number[][]): number[] {
  const zones = ZONES.map((_, z) => mix.reduce((s, t) => s + t[z], 0));
  const all = zones.reduce((s, v) => s + v, 0);
  return zones.map((v) => (v > 0 ? 10 * Math.log10(v / all) : -Infinity));
}

/** The range of shares that is usual, per zone, in dB. */
export type Range = [number, number];

/**
 * Each style as this app plays it: the mean shares of its own starter beats (three seeds each, measured from
 * renders), in the order of `ZONES`. The keys are the ids in lab/starter.ts.
 */
export const STYLES: Record<string, number[]> = {
  techno: [-4.9, -3, -8.7, -14.6, -21.3],
  house: [-6.1, -3.6, -6, -12.4, -20.6],
  hiphop: [-2.1, -5.3, -11.9, -18, -27.8],
  lofi: [-2.9, -4.7, -9.8, -16.6, -28.3],
  trap: [-2.9, -4.2, -13, -14.9, -23.1],
  darkwave: [-2.3, -4.9, -12, -15.2, -31.6],
  electro: [-2.1, -5.6, -10.7, -18.1, -23.9],
  dubtechno: [-3.4, -3.2, -14.1, -17, -23.7],
  acid: [-5.6, -3, -8.1, -12.4, -20.4],
  hardtechno: [-4.2, -3.4, -8.9, -15.7, -22.6],
  industrial: [-4.1, -3.6, -8.4, -16, -23],
  breaks: [-4.8, -3.6, -7.6, -15.4, -17.6],
  minimal: [-4.6, -2.9, -9.7, -15.4, -26.2],
};
/** How far from a style's own share still passes, per zone, in dB: the higher up, the more taste decides. */
const ROOM = [3, 2.5, 3.5, 4, 4];

/** The usual range of every zone for a style; with no style, from the lowest of them to the highest. */
export function ranges(style: string): Range[] {
  const one = STYLES[style];
  return ZONES.map((_, z) => {
    const all = Object.values(STYLES).map((v) => v[z]);
    return one ? [one[z] - ROOM[z], one[z] + ROOM[z]] : [Math.min(...all) - 1, Math.max(...all) + 1];
  });
}

export type Call = 'over' | 'under' | 'ok';
export const call = (share: number, [lo, hi]: Range): Call => (share > hi ? 'over' : share < lo ? 'under' : 'ok');

/** How far outside its range a zone is, in dB. */
export const off = (share: number, [lo, hi]: Range) => (share > hi ? share - hi : share < lo ? lo - share : 0);

export type Advice =
  | { do: 'lower' | 'raise'; track: number }
  | { do: 'add'; kind: TrackKind; /** a track of that kind, if the project has one */ track: number | null };

/** What to do about a zone that is out: turn down what fills it, turn up what should, or write the part that is not there. */
export function advise(p: Pick<Project, 'tracks'>, mix: number[][], zone: number, what: 'over' | 'under'): Advice | null {
  const most = (list: number[]) => list.reduce((a, b) => (mix[b][zone] > mix[a][zone] ? b : a));
  const heard = p.tracks.map((_, i) => i).filter((i) => mix[i].some((v) => v > 0));
  if (what === 'over') return heard.length ? { do: 'lower', track: most(heard) } : null;
  const fit = heard.filter((i) => ZONES[zone].kinds.includes(p.tracks[i].kind));
  if (fit.length) return { do: 'raise', track: most(fit) };
  const kind = ZONES[zone].kinds[0];
  const track = p.tracks.findIndex((t) => t.kind === kind);
  return { do: 'add', kind, track: track < 0 ? null : track };
}

export type RowId = 'drums' | 'bass' | 'chords' | 'melody';
const ROWS: { id: RowId; label: string; kinds: TrackKind[] }[] = [
  { id: 'drums', label: 'Drums', kinds: ['kick', 'snare', 'hat'] },
  { id: 'bass', label: 'Bass', kinds: ['bass'] },
  { id: 'chords', label: 'Chords', kinds: ['chord'] },
  { id: 'melody', label: 'Melody', kinds: ['lead', 'bell'] },
];

/** Which part of the track has what: a column for every scene with notes, a row for every role the project has tracks for. */
export function partsGrid(p: Pick<Project, 'tracks' | 'patterns'>) {
  const scenes = p.patterns.map((_, s) => s).filter((s) => p.tracks.some((_, t) => holdsNotes(p.patterns[s], t)));
  const rows = ROWS.flatMap((r) => {
    const tracks = p.tracks.flatMap((t, i) => (r.kinds.includes(t.kind) ? [i] : []));
    if (!tracks.length) return [];
    return [{ id: r.id, label: r.label, track: tracks[0], has: scenes.map((s) => tracks.some((t) => holdsNotes(p.patterns[s], t))) }];
  });
  return { scenes, rows };
}
