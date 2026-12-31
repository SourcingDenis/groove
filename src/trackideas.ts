import { BAR_STEPS, MAX_BARS, placeBlock } from './arrangement';
import { holdsNotes } from './engine/sequencer';
import { mulberry32 } from './lab/generate';
import type { ArrBlock, Mark, Project, TrackKind } from './model';

/**
 * Ready-made tracks from the clips a project already has: each idea is a form (sections), and per section which
 * tracks are on and which of their clips plays. Nothing new is written into the clip grid. Pure and seeded.
 */

/** A track is at least this long. */
export const IDEA_SECONDS = 120;

export type IdeaId = 'drop' | 'hook' | 'layers' | 'melody';

/** `share` of the whole; `on`: the instruments heard (none = all); `alt`: tracks with a second clip play that one. */
interface Section { label: string; share: number; on?: TrackKind[]; alt?: boolean }

const DRUMS: TrackKind[] = ['kick', 'snare', 'hat'];
const TUNE: TrackKind[] = ['chord', 'lead', 'bell', 'sampler'];

export const IDEAS: { id: IdeaId; name: string; plan: Section[] }[] = [
  {
    id: 'drop', name: 'Build and drop', plan: [
      { label: 'Intro', share: 1, on: ['kick', 'hat'] },
      { label: 'Build-up', share: 1, on: ['kick', 'hat', 'bass', 'chord'] },
      { label: 'Drop', share: 2 },
      { label: 'Break', share: 1, on: TUNE },
      { label: 'Drop', share: 2, alt: true },
      { label: 'Outro', share: 1, on: ['kick', 'hat', 'bass'] },
    ],
  },
  {
    id: 'hook', name: 'Verse and chorus', plan: [
      { label: 'Intro', share: 1, on: ['hat', 'chord', 'bell', 'sampler'] },
      { label: 'Verse', share: 2, on: [...DRUMS, 'bass', 'chord'] },
      { label: 'Hook', share: 2 },
      { label: 'Verse', share: 2, on: [...DRUMS, 'bass', 'sampler'], alt: true },
      { label: 'Hook', share: 2 },
      { label: 'Bridge', share: 1, on: ['chord', 'lead', 'bell'], alt: true },
      { label: 'Hook', share: 2, alt: true },
      { label: 'Outro', share: 1, on: ['kick', 'hat', 'chord'] },
    ],
  },
  {
    id: 'layers', name: 'Layering', plan: [
      { label: 'Intro', share: 1, on: ['kick'] },
      { label: 'Build', share: 1, on: ['kick', 'hat'] },
      { label: 'Build', share: 1, on: ['kick', 'hat', 'bass'] },
      { label: 'Build', share: 1, on: [...DRUMS, 'bass', 'chord'] },
      { label: 'Peak', share: 3 },
      { label: 'Peak', share: 2, alt: true },
      { label: 'Outro', share: 1, on: ['kick', 'hat', 'bass'] },
      { label: 'Outro', share: 1, on: ['kick'] },
    ],
  },
  {
    id: 'melody', name: 'Melody first', plan: [
      { label: 'Intro', share: 2, on: TUNE },
      { label: 'Build-up', share: 1, on: [...TUNE, 'hat', 'bass'] },
      { label: 'Drop', share: 2 },
      { label: 'Break', share: 1, on: ['chord', 'bass', 'sampler'] },
      { label: 'Build-up', share: 1, on: [...DRUMS, 'bass'], alt: true },
      { label: 'Drop', share: 2, alt: true },
      { label: 'Outro', share: 1, on: TUNE },
    ],
  },
];

export interface TrackIdea {
  id: IdeaId;
  name: string;
  arr: ArrBlock[];
  marks: Mark[];
  bars: number;
  seconds: number;
}

/** Bars that last `IDEA_SECONDS` at this tempo, in whole 8-bar phrases, never under 32. */
export const ideaBars = (bpm: number): number =>
  Math.min(MAX_BARS, Math.max(32, Math.ceil((IDEA_SECONDS * bpm) / 240 / 8) * 8));

/**
 * The clips each track can play: the scenes where it has notes. The scene that holds the most tracks comes first
 * (`current` wins a tie), so a track's main clip belongs with the others'.
 */
export function clipsByTrack(p: Project): number[][] {
  const full = p.patterns.map((pt) => p.tracks.filter((_, t) => holdsNotes(pt, t)).length);
  // a ride is only what lies between two places of the map
  const order = p.patterns.flatMap((pt, s) => (pt.between ? [] : [s])).sort((a, b) => full[b] - full[a] || Number(b === p.current) - Number(a === p.current) || a - b);
  return p.tracks.map((_, t) => order.filter((s) => holdsNotes(p.patterns[s], t)));
}

/** Lengths in 4-bar steps that follow the shares and add up to `total`. */
function lengths(plan: Section[], total: number): number[] {
  const units = total / 4;
  const sum = plan.reduce((n, s) => n + s.share, 0);
  let at = 0;
  let share = 0;
  return plan.map((s, i) => {
    share += s.share;
    const end = Math.min(units - (plan.length - 1 - i), Math.max(at + 1, Math.round((units * share) / sum)));
    const len = end - at;
    at = end;
    return len * 4;
  });
}

/** `seed` 0 is the form as written; any other one swaps clips and drops an instrument here and there. */
export function trackIdea(p: Project, id: IdeaId, seed = 0): TrackIdea | null {
  const clips = clipsByTrack(p);
  const live = clips.flatMap((c, t) => (c.length ? [t] : []));
  if (!live.length) return null;
  const { name, plan } = IDEAS.find((i) => i.id === id)!;
  const rng = mulberry32(seed * 31 + IDEAS.findIndex((i) => i.id === id));
  const total = ideaBars(p.bpm);
  const lens = lengths(plan, total);
  let arr: ArrBlock[] = [];
  const marks: Mark[] = [];
  let bar = 0;
  plan.forEach((s, i) => {
    let on = live.filter((t) => !s.on || s.on.includes(p.tracks[t].kind));
    // none of the section's instruments are here: a part of what there is, more of it the longer the section
    if (!on.length) on = live.slice(0, Math.max(1, Math.ceil(live.length / 3)));
    if (seed && on.length > 2 && rng() < 0.6) {
      const out = on[Math.floor(rng() * on.length)];
      if (p.tracks[out].kind !== 'kick' || s.on) on = on.filter((t) => t !== out);
    }
    for (const track of on) {
      const c = clips[track];
      const k = c.length < 2 ? 0 : seed && rng() < 0.4 ? Math.floor(rng() * c.length) : s.alt ? 1 : 0;
      const prev = arr.find((b) => b.track === track && b.start + b.bars === bar && b.scene === c[k]);
      // a clip that goes on into the next section stays one block: it keeps its phrase
      if (prev) arr = placeBlock(arr.filter((b) => b !== prev), { ...prev, bars: prev.bars + lens[i] });
      else arr = placeBlock(arr, { track, scene: c[k], start: bar, bars: lens[i] });
    }
    if (marks.at(-1)?.label !== s.label) marks.push({ bar, label: s.label });
    bar += lens[i];
  });
  return { id, name, arr, marks, bars: total, seconds: (total * BAR_STEPS * 15) / p.bpm };
}

/** Every idea for this project; those that would come out the same as an earlier one are left out. */
export function trackIdeas(p: Project, seed = 0): TrackIdea[] {
  const seen = new Set<string>();
  return IDEAS.flatMap(({ id }) => {
    const idea = trackIdea(p, id, seed);
    const key = idea && JSON.stringify(idea.arr);
    if (!idea || seen.has(key!)) return [];
    seen.add(key!);
    return [idea];
  });
}
