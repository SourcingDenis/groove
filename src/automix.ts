import { defaultDevice } from './devices';
import { hitLufs, lowPower, peakOf } from './loudness';
import { FADER_MIN } from './mixer';
import { MAX_DEVICES, type Project, type Track } from './model';

/**
 * The automatic mix: from what every track measures alone, the changes that put them in balance. It sets faders,
 * cuts lows that are not needed and makes room for the kick; it never touches a sound. Pure, so it is tested.
 */
export interface Heard {
  /** loudness of its strongest moments at a fader of 0 dB, LUFS; -Infinity = nothing to hear */
  lufs: number;
  /** highest sample at a fader of 0 dB, in dB */
  peak: number;
  /** power below `LOW_HZ`, in dB */
  low: number;
  /** how far that is under the whole, in dB (0 = nothing but lows) */
  lowShare: number;
}

export const LOW_HZ = 120;
const db = (p: number) => (p > 0 ? 10 * Math.log10(p) : -Infinity);

export function hear(sides: Float32Array[], sr: number): Heard {
  if (!sides.length) return { lufs: -Infinity, peak: -Infinity, low: -Infinity, lowShare: -Infinity };
  const { low, all } = lowPower(sides, sr, LOW_HZ);
  return { lufs: hitLufs(sides, sr), peak: 2 * db(peakOf(sides)), low: db(low), lowShare: db(low) - db(all) };
}

/** What a track is in the mix. */
export type Part = 'kick' | 'snare' | 'clap' | 'hat' | 'drum' | 'cymbal' | 'bass' | 'lead' | 'chord' | 'bell' | 'sample';
export function partOf(t: Pick<Track, 'kind' | 'preset'>): Part {
  if (t.kind === 'sampler') return 'sample';
  if (/^(clap|rim)/.test(t.preset) && t.kind === 'snare') return 'clap';
  if (['tomx', 'congax', 'cowbellx'].includes(t.preset)) return 'drum';
  if (/^(open|ride|crash|shaker)/.test(t.preset) && t.kind === 'hat') return 'cymbal';
  return t.kind;
}

/** Loudness against the kick in LU, and where a track's lows may be cut (Hz). */
const PLAN: Record<Part, { at: number; cut?: number }> = {
  kick: { at: 0 }, snare: { at: -9, cut: 90 }, clap: { at: -10, cut: 160 }, hat: { at: -21, cut: 250 }, drum: { at: -10 },
  cymbal: { at: -20, cut: 250 }, bass: { at: -4 }, lead: { at: -9, cut: 150 }, chord: { at: -9, cut: 130 }, bell: { at: -12, cut: 180 }, sample: { at: -7, cut: 90 },
};
/** A track this close to its place (LU) is where its owner wants it: only what is further out moves, and only to this edge. */
export const LEEWAY = 3;
/** Between these the kick is left where it is (LUFS), as long as its peak leaves the master room. */
const KICK = [-20, -14] as const;
const KICK_PEAK = -2;
/** Lows this much quieter than the kick's and the bass's are not worth a filter. */
const LOW_MATTERS = -24;
/** the sidechain that keeps a bass out of the kick's way */
export const BASS_DUCK = 0.55;
/** the low cut this mix added earlier: found again by its id */
export const CUT_ID = 'mixcut';

export interface Change {
  track: number;
  /** the new fader, in dB */
  vol?: number;
  /** cut the lows below this many Hz */
  cut?: number;
  duck?: number;
}

export function planMix(p: Project, heard: Heard[]): Change[] {
  const on = p.tracks.map((_, i) => Number.isFinite(heard[i]?.lufs) && heard[i].lufs > -65);
  const parts = p.tracks.map(partOf);
  const kick = p.tracks.findIndex((_, i) => on[i] && parts[i] === 'kick');
  if (!on.some(Boolean)) return [];

  // the kick sets the scale. Without one, the tracks keep their common level and only the balance between them changes
  let scale: number;
  if (kick >= 0) scale = Math.min(KICK[1], heard[kick].lufs + (KICK_PEAK - heard[kick].peak), Math.max(KICK[0], heard[kick].lufs + p.tracks[kick].vol));
  else {
    const off = p.tracks.flatMap((t, i) => (on[i] && t.vol > FADER_MIN ? [heard[i].lufs + t.vol - PLAN[parts[i]].at] : [])).sort((a, b) => a - b);
    scale = off.length ? off[Math.floor(off.length / 2)] : KICK[0];
  }

  const vols = p.tracks.map((t, i) => {
    if (!on[i]) return t.vol;
    const now = heard[i].lufs + t.vol;
    const want = scale + PLAN[parts[i]].at;
    const slack = i === kick ? 0.5 : LEEWAY;
    // a fader at the bottom is a decision, not a balance
    if (t.vol <= FADER_MIN || Math.abs(now - want) <= slack) return t.vol;
    const to = now > want ? want + slack : want - slack;
    return Math.min(6, Math.max(-48, Math.round((to - heard[i].lufs) * 2) / 2));
  });

  const deep = (i: number) => parts[i] === 'kick' || parts[i] === 'bass' || parts[i] === 'drum';
  const lows = Math.max(-Infinity, ...p.tracks.flatMap((_, i) => (on[i] && deep(i) ? [heard[i].low + vols[i]] : [])));

  return p.tracks.flatMap((t, i): Change[] => {
    if (!on[i]) return [];
    const c: Change = { track: i };
    if (vols[i] !== t.vol) c.vol = vols[i];
    const cut = PLAN[parts[i]].cut;
    // a loop with a bass line in it keeps its lows
    const carries = parts[i] === 'sample' && heard[i].lowShare > -6;
    if (cut && !carries && Number.isFinite(lows) && heard[i].low + vols[i] - lows > LOW_MATTERS
      && t.devices.length < MAX_DEVICES && !t.devices.some((d) => d.id === CUT_ID)) c.cut = cut;
    if (kick >= 0 && parts[i] === 'bass' && t.duck < BASS_DUCK - 0.1) c.duck = BASS_DUCK;
    return c.vol !== undefined || c.cut || c.duck ? [c] : [];
  });
}

/** Writes the changes into a draft project. */
export function applyMix(p: Project, changes: Change[]) {
  for (const c of changes) {
    const t = p.tracks[c.track];
    if (!t) continue;
    if (c.vol !== undefined) t.vol = c.vol;
    if (c.duck !== undefined) t.duck = c.duck;
    if (c.cut) {
      const d = defaultDevice('filter', CUT_ID);
      d.params = { ...d.params, type: 1, cutoff: c.cut, q: 0.7 };
      // first in the chain: what is not needed should not feed the effects either
      t.devices.unshift(d);
    }
  }
}
