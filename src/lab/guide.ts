import { emptyScene, placeBlock, MAX_BARS } from '../arrangement';
import { holdsNotes } from '../engine/sequencer';
import { defaultProject, emptyPattern, isMelodic, NEW_BARS, type ArrBlock, type Mark, type Project, type Step, type TrackKind } from '../model';
import { Store } from '../store/store';
import { generations } from '../variation';
import { barsFor, genTracks, type Bars, ORDER, orderFor, ROLE_KIND, sceneContext, type PartOptions, type Role, type SceneContext } from './build';
import { rankPart, type Part, type PartTaste, type RankedPart } from './critic';
import { mulberry32, newSeed, type DrumHits, type GenHit } from './generate';
import { spreadBeat } from './kit';
import { applyGenre, type Genre } from './starter';

/**
 * The step-by-step guide: from a style to a finished beat. One stage per part (each made to fit the parts already
 * there, `build.ts`, and picked by the critic), then the loop is laid out as a song. Pure, so it is tested; the
 * screen is ui/Guide.svelte.
 */
export type Stage = 'style' | Role | 'song';
export const STAGES: Stage[] = ['style', ...ORDER, 'song'];
export const isRole = (s: Stage): s is Role => s !== 'style' && s !== 'song';

/** What the guide starts from: the style's tempo, key and sounds, empty clips, the tracks in the order they are made. */
export function guideProject(genre: Genre): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p, i) => (i === 0 ? emptyPattern(p.name, base.tracks.length) : p));
  const store = new Store(base);
  const at = (kind: TrackKind) => store.get().tracks.findIndex((t) => t.kind === kind);
  store.removeTrack(at('sampler'));
  store.moveTrack(at('chord'), at('lead'));
  applyGenre(store, genre);
  return store.get();
}

/** The tracks a role is written to; empty when the project has no such instrument. */
export function roleTracks(p: Project, role: Role): number[] {
  const kind = ROLE_KIND[role];
  const t = p.tracks.findIndex((x) => (kind === 'beat' ? ['kick', 'snare', 'hat'].includes(x.kind) : x.kind === kind));
  return t < 0 ? [] : genTracks(p, t);
}

/** Which parts the scene has. */
export const filledRoles = (p: Project, scene: number): Record<Role, boolean> =>
  Object.fromEntries(ORDER.map((r) => [r, roleTracks(p, r).some((t) => holdsNotes(p.patterns[scene], t))])) as Record<Role, boolean>;

/** The part to make after `role`: the next one that is neither there nor skipped; when none is left, the song (null with nothing to lay out). */
export function nextStage(filled: Record<Role, boolean>, skipped: Role[], role?: Role): Role | 'song' | null {
  const order = orderFor(filled);
  const from = role ? order.indexOf(role) + 1 : 0;
  const next = [...order.slice(from), ...order.slice(0, from)].find((r) => r !== role && !filled[r] && !skipped.includes(r));
  return next ?? (ORDER.some((r) => filled[r]) ? 'song' : null);
}

/** The length a new part gets: the longest clip of the scene, or `fallback`. */
export function sceneBars(p: Project, scene: number, fallback: Bars = NEW_BARS): Bars {
  const pt = p.patterns[scene];
  const lens = p.tracks.flatMap((_, t) => (holdsNotes(pt, t) ? [Math.min(pt.trackLen[t] ?? pt.length, pt.length)] : []));
  return lens.length ? barsFor(Math.max(...lens)) : fallback;
}

export type TakeSettings = Omit<PartOptions, 'key' | 'seed'> & { seed?: number };

/** The critic's best takes of a part for this scene, best first, and what they were fitted to. */
export function takesFor(p: Project, role: Role, scene: number, o: TakeSettings, taste?: PartTaste | null, keep = 6): { items: RankedPart[]; ctx: SceneContext } {
  const ctx = sceneContext(p, scene, o.bars, roleTracks(p, role));
  return { items: rankPart(role, { ...o, key: p.key, seed: o.seed ?? newSeed() }, ctx, taste, 120, keep), ctx };
}

/** What a take writes, track by track; a drum it leaves out is not listed. */
export function takeWrites(p: Project, role: Role, part: Part): { track: number; hits: GenHit[] }[] {
  if (role !== 'beat') return roleTracks(p, role).slice(0, 1).map((track) => ({ track, hits: part as GenHit[] }));
  return spreadBeat(p, part as DrumHits);
}

/** Puts a take in the scene in place of the part that was there: one undo step. */
export function writeTake(store: Store, role: Role, scene: number, bars: number, part: Part) {
  const writes = takeWrites(store.get(), role, part);
  const used = writes.map((w) => w.track);
  store.setPhrase(scene, bars, writes, roleTracks(store.get(), role).filter((t) => !used.includes(t)));
}

/** Adds the instrument of a role when the project has none. False when there is no room for it. */
export function ensureRole(store: Store, role: Role): boolean {
  if (roleTracks(store.get(), role).length) return true;
  const kind = ROLE_KIND[role];
  if (kind === 'beat') store.addBeat();
  else store.addTrack(kind);
  return roleTracks(store.get(), role).length > 0;
}

/** "Finish it for me": the critic's best take of every part that is missing and not skipped. Returns what was written. */
export function completeScene(
  store: Store, scene: number, skipped: Role[], settings: (role: Role) => TakeSettings, taste?: (role: Role) => PartTaste | null,
): { role: Role; tracks: number[]; take: RankedPart }[] {
  const out: { role: Role; tracks: number[]; take: RankedPart }[] = [];
  for (;;) {
    const role = nextStage(filledRoles(store.get(), scene), [...skipped, ...out.map((x) => x.role)]);
    if (!role || role === 'song') return out;
    const o = settings(role);
    const take = ensureRole(store, role) ? takesFor(store.get(), role, scene, o, taste?.(role), 1).items[0] : undefined;
    if (!take) { skipped = [...skipped, role]; continue; }
    writeTake(store, role, scene, o.bars, take.part);
    out.push({ role, tracks: takeWrites(store.get(), role, take.part).map((w) => w.track), take });
  }
}

// --- the song: one loop laid out from start to finish ---

export type SongForm = 'short' | 'song' | 'club';
export const SONG_FORMS: { id: SongForm; label: string; hint: string }[] = [
  { id: 'short', label: 'Short', hint: 'One rise and a return: a sketch to send around.' },
  { id: 'song', label: 'Song', hint: 'Verses and hooks, room for a voice.' },
  { id: 'club', label: 'Club', hint: 'A long way in, two drops and a way out for mixing.' },
];

/** `alt`: the section plays the varied copy of the loop; `play`: the instruments heard in it (none listed = all). */
interface Section { label: string; bars: number; alt?: boolean; play?: TrackKind[] }
const GROOVE: TrackKind[] = ['kick', 'snare', 'hat', 'bass'];
const PLANS: Record<SongForm, Section[]> = {
  short: [
    { label: 'Intro', bars: 4, play: ['hat', 'chord', 'bell'] },
    { label: 'Drop', bars: 8 },
    { label: 'Break', bars: 4, play: ['chord', 'lead'] },
    { label: 'Drop', bars: 8, alt: true },
  ],
  song: [
    { label: 'Intro', bars: 4, play: ['hat', 'chord', 'bell'] },
    { label: 'Verse', bars: 8, play: [...GROOVE, 'chord'] },
    { label: 'Hook', bars: 8 },
    { label: 'Verse', bars: 8, alt: true, play: [...GROOVE, 'chord'] },
    { label: 'Bridge', bars: 4, play: ['chord', 'lead'] },
    { label: 'Hook', bars: 8, alt: true },
    { label: 'Outro', bars: 4, play: ['kick', 'hat', 'chord'] },
  ],
  club: [
    { label: 'Intro', bars: 8, play: ['kick', 'hat'] },
    { label: 'Build-up', bars: 8, play: ['kick', 'hat', 'bass', 'chord'] },
    { label: 'Drop', bars: 8 },
    { label: 'Drop', bars: 8, alt: true },
    { label: 'Break', bars: 8, play: ['chord', 'lead', 'bell'] },
    { label: 'Drop', bars: 8, alt: true },
    { label: 'Outro', bars: 8, play: ['kick', 'hat', 'bass'] },
  ],
};

/** Styles with verses rather than drops. */
const VERSES = ['hiphop', 'lofi', 'trap', 'darkwave'];
export const formFor = (genreId: string | null): SongForm => (genreId && !VERSES.includes(genreId) ? 'club' : 'song');

export interface SongPlan {
  scene: number;
  /** the scene the varied copy goes to; -1 = no room, the loop itself plays instead */
  alt: number;
  rows: { track: number; row: Step[]; n: number }[];
  arr: ArrBlock[];
  marks: Mark[];
}

/**
 * The loop of `scene` as a song. Sections leave instruments out, and the later ones play a copy of the loop with a few
 * small changes (the kick and the chords stay as they are: they hold the song together). A section that would be silent,
 * because its instruments were skipped, plays everything. `alt` is a scene to reuse for the copy, else an empty one is found.
 * `hook`: a track that is what the song is about; the sections that are almost empty (the way in, the breaks) have it too.
 * `perc`: a sampler that plays percussion, heard wherever the hats are.
 */
export function planSong(p: Project, scene: number, form: SongForm, seed: number, alt = -1, hook = -1, perc = -1): SongPlan | null {
  const pt = p.patterns[scene];
  const live = p.tracks.flatMap((_, t) => (holdsNotes(pt, t) ? [t] : []));
  if (!live.length) return null;
  const to = alt >= 0 && alt !== scene ? alt : emptyScene(p.patterns);
  const rng = mulberry32(seed);
  const rows = to < 0 ? [] : live.map((track) => {
    const n = Math.min(pt.trackLen[track] ?? pt.length, pt.length);
    const row = pt.steps[track].slice(0, n);
    const kind = p.tracks[track].kind;
    const changed = kind === 'kick' || kind === 'chord' ? row : generations(row, n, 3, rng, p.key, isMelodic(kind)).at(-1)!.row.slice(0, n);
    // a change never empties a clip
    return { track, n, row: changed.some((s) => s.on) ? changed : row };
  });
  let arr: ArrBlock[] = [];
  const marks: Mark[] = [];
  let bar = 0;
  for (const s of PLANS[form]) {
    if (bar + s.bars > MAX_BARS) break;
    const heard = live.filter((t) => !s.play || s.play.includes(p.tracks[t].kind) || (t === hook && ['Intro', 'Break', 'Bridge'].includes(s.label)) || (t === perc && s.play.includes('hat')));
    for (const track of heard.length ? heard : live) arr = placeBlock(arr, { track, scene: s.alt && to >= 0 ? to : scene, start: bar, bars: s.bars });
    if (marks.at(-1)?.label !== s.label) marks.push({ bar, label: s.label });
    bar += s.bars;
  }
  return { scene, alt: to, rows, arr, marks };
}
