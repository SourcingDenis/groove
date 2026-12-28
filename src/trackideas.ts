import { BAR_STEPS, MAX_BARS, placeBlock } from './arrangement';
import { holdsNotes } from './engine/sequencer';
import { mulberry32 } from './lab/generate';
import { autoRisers } from './risers';
import type { ArrBlock, Mark, Project, Riser, TrackKind } from './model';

/**
 * Ready-made tracks from the clips a project already has: each idea is a form (sections), and per section which
 * tracks are on and which of their clips plays. Every `PHRASE` bars something is added, taken away or swapped.
 * Nothing new is written into the clip grid. Pure and seeded.
 */

/** A track is at least this long. */
export const IDEA_SECONDS = 120;

/** Bars that never sound the same as the ones before them. */
export const PHRASE = 4;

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
  risers: Riser[];
  bars: number;
  seconds: number;
}

/** Bars that last `IDEA_SECONDS` at this tempo, in whole 8-bar phrases, never under 32. */
export const ideaBars = (bpm: number): number =>
  Math.min(MAX_BARS, Math.max(32, Math.ceil((IDEA_SECONDS * bpm) / 240 / 8) * 8));

/** What a clip sounds like: two scenes holding the same one are one choice. */
export const clipSound = (p: Project, scene: number, track: number): string => {
  const pt = p.patterns[scene];
  return JSON.stringify(pt.steps[track].slice(0, Math.min(pt.trackLen[track] ?? pt.length, pt.length)));
};

/**
 * The clips each track can play: the scenes where it has notes. The scene that holds the most tracks comes first
 * (`current` wins a tie), so a track's main clip belongs with the others'.
 */
export function clipsByTrack(p: Project): number[][] {
  const full = p.patterns.map((pt) => p.tracks.filter((_, t) => holdsNotes(pt, t)).length);
  const order = p.patterns.map((_, s) => s).sort((a, b) => full[b] - full[a] || Number(b === p.current) - Number(a === p.current) || a - b);
  return p.tracks.map((track, t) => {
    // a muted track coming or going is not a change anyone hears
    if (track.muted) return [];
    const heard = new Set<string>();
    return order.filter((s) => {
      if (!holdsNotes(p.patterns[s], t)) return false;
      const sound = clipSound(p, s, t);
      return !heard.has(sound) && !!heard.add(sound);
    });
  });
}

/** Lengths in whole phrases that follow the shares and add up to `total`. */
function lengths(plan: Section[], total: number): number[] {
  const units = total / PHRASE;
  const sum = plan.reduce((n, s) => n + s.share, 0);
  let at = 0;
  let share = 0;
  return plan.map((s, i) => {
    share += s.share;
    const end = Math.min(units - (plan.length - 1 - i), Math.max(at + 1, Math.round((units * share) / sum)));
    const len = end - at;
    at = end;
    return len * PHRASE;
  });
}

/** Instruments in the order they come into a track; they are taken out in the reverse one, the pulse last. */
const ENTRY: TrackKind[] = ['kick', 'hat', 'bass', 'snare', 'chord', 'sampler', 'lead', 'bell'];
const rank = (p: Project, t: number) => ENTRY.indexOf(p.tracks[t].kind);

/** Sections that are a pit: the kick is out of them. */
const PITS = ['Break', 'Bridge'];

/** What plays in one phrase: track → scene of its clip. */
type Phrase = Map<number, number>;
const same = (a: Phrase, b: Phrase) => a.size === b.size && [...a].every(([t, s]) => b.get(t) === s);

/**
 * `next` changed so that it does not repeat `prev`: a section that builds gets an instrument more, the end of the
 * track one less, any other one swaps a clip if a track has a second one and else rests an instrument for a phrase.
 * `turn` moves on with every change, so it is not the same instrument each time.
 */
function vary(p: Project, clips: number[][], prev: Phrase, next: Phrase, label: string, turn: number): Phrase {
  const live = clips.flatMap((c, t) => (c.length ? [t] : []));
  const by = (a: number, b: number) => rank(p, a) - rank(p, b) || a - b;
  const add = live.filter((t) => !next.has(t) && !(PITS.includes(label) && p.tracks[t].kind === 'kick')).sort(by).map((t) => new Map(next).set(t, clips[t][0]));
  // the kick goes only when nothing else can; a phrase is never left empty
  const on = [...next.keys()].sort((a, b) => by(b, a));
  const soft = on.filter((t) => p.tracks[t].kind !== 'kick');
  const rotate = <T,>(list: T[]) => list.map((_, i) => list[(i + turn) % list.length]);
  const drop = next.size < 2 ? [] : [...rotate(soft), ...on.filter((t) => !soft.includes(t))].map((t) => {
    const out = new Map(next);
    out.delete(t);
    return out;
  });
  const swap = rotate(on.filter((t) => clips[t].length > 1)).map((t) => new Map(next).set(t, clips[t][(clips[t].indexOf(next.get(t)!) + 1) % clips[t].length]));
  const order = label.startsWith('Build') || label === 'Intro' ? [add, swap, drop] : label === 'Outro' ? [drop, swap, add] : [swap, drop, add];
  // with next to nothing to play with, the kick may come back even in a pit: something has to change
  const back = live.filter((t) => !next.has(t)).map((t) => new Map(next).set(t, clips[t][0]));
  return [...order.flat(), ...back].find((o) => !same(o, prev)) ?? next;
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
  const marks: Mark[] = [];
  const phrases: { label: string; on: Phrase }[] = [];
  let bar = 0;
  plan.forEach((s, i) => {
    let on = live.filter((t) => !s.on || s.on.includes(p.tracks[t].kind));
    // none of the section's instruments are here: a part of what there is, in a pit without the kick and the bass
    if (!on.length) {
      const light = PITS.includes(s.label) ? live.filter((t) => !['kick', 'bass'].includes(p.tracks[t].kind)) : [];
      const from = light.length ? light : live;
      on = from.slice(0, Math.max(1, Math.ceil(from.length / 3)));
    }
    if (seed && on.length > 2 && rng() < 0.6) {
      const out = on[Math.floor(rng() * on.length)];
      if (p.tracks[out].kind !== 'kick' || s.on) on = on.filter((t) => t !== out);
    }
    const heard: Phrase = new Map(on.map((track) => {
      const c = clips[track];
      const k = c.length < 2 ? 0 : seed && rng() < 0.4 ? Math.floor(rng() * c.length) : s.alt ? 1 : 0;
      return [track, c[k]];
    }));
    for (let n = 0; n < lens[i] / PHRASE; n++) phrases.push({ label: s.label, on: heard });
    if (marks.at(-1)?.label !== s.label) marks.push({ bar, label: s.label });
    bar += lens[i];
  });
  let turn = seed;
  for (let i = 1; i < phrases.length; i++) {
    const prev = phrases[i - 1].on;
    if (same(prev, phrases[i].on)) phrases[i] = { ...phrases[i], on: vary(p, clips, prev, phrases[i].on, phrases[i].label, turn++) };
  }
  let arr: ArrBlock[] = [];
  phrases.forEach(({ on }, i) => {
    for (const [track, scene] of on) {
      const start = i * PHRASE;
      const prev = arr.find((b) => b.track === track && b.start + b.bars === start && b.scene === scene);
      // a clip that goes on stays one block: it keeps its phrase
      if (prev) arr = placeBlock(arr.filter((b) => b !== prev), { ...prev, bars: prev.bars + PHRASE });
      else arr = placeBlock(arr, { track, scene, start, bars: PHRASE });
    }
  });
  return { id, name, arr, marks, risers: autoRisers({ arr, marks, tracks: p.tracks }), bars: total, seconds: (total * BAR_STEPS * 15) / p.bpm };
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
