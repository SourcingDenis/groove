/**
 * The page that makes a track one press at a time (ui/site/MakePage.svelte): beat, bass, chords, melody, a variation
 * of the melody, the song. The state holds the parts that were picked, so a press changes its own link and nothing
 * else, and it is plain JSON, so it survives the way to a sign-in. The project is always built from it anew.
 * Only sounds that are computed into buffers are used (engine/tones.ts, engine/softsynth.ts): the page needs no engine of the app.
 */
import { emptyPattern, type Project, type Step } from '../model';
import { macroDefaults } from '../presets';
import { Store } from '../store/store';
import type { TransformOp } from '../variation';
import { kitParts, type KitPart } from '../tracks';
import { repeatHits, sceneContext, type Role } from './build';
import { tonalKey } from './corpus/phrase';
import { develop, type Developed } from './develop';
import { guideProject, planSong, roleTracks, takesFor, takeWrites } from './guide';
import { kickStepsOf, MOOD_DEFS, newSeed, type DrumHits, type GenHit } from './generate';
import { partFeatures, scorePart, type Part } from './critic';
import { astray, onKick, refit, WAYS } from './refit';
import { firstTurn, lookAt, playLook, voices, type Kit } from './looks';
import { layLine } from './bassline';
import { castOf, PAGE_STYLES, TRIM, type Cast, type PageStyle } from './pagestyles';

export type LinkId = 'beat' | 'bass' | 'chords' | 'lead' | 'develop' | 'song';
export const LINKS: LinkId[] = ['beat', 'bass', 'chords', 'lead', 'develop', 'song'];
export type PageRole = Exclude<Role, 'bells'>;
export const ROLES: PageRole[] = ['beat', 'bass', 'chords', 'lead'];
export const isRoleLink = (l: LinkId): l is 'beat' | 'bass' | 'chords' | 'lead' => (ROLES as LinkId[]).includes(l);

export const STYLE_IDS = PAGE_STYLES.map((s) => s.id);
export const styleOf = (id: string): PageStyle => PAGE_STYLES.find((g) => g.id === id)!;

/** Bars of every part: a whole phrase, not a loop. */
export const BARS = 8;

export type ToolId = 'invert' | 'retrograde' | 'diminish' | 'augment' | 'octave' | 'kickbass' | 'linear';
export const TOOLS: ToolId[] = ['invert', 'retrograde', 'diminish', 'augment', 'octave', 'kickbass', 'linear'];
const TRANSFORM: Partial<Record<ToolId, TransformOp>> = { invert: 'invert', retrograde: 'retrograde', diminish: 'diminish', augment: 'augment', octave: 'octUp' };

export interface Chain {
  v: 1;
  style: string;
  /** the tempo, the key and the sounds it was given; without it the style's own */
  cast?: Cast;
  /** links done, 0..LINKS.length */
  depth: number;
  parts: Partial<Record<Role, Part>>;
  /** what the critic picked each part for (keys of TERM_LABELS) */
  why: Partial<Record<Role, string[]>>;
  /** the melody taken further, and which one plays */
  variants: Developed[];
  pick: number;
  /** switched on, in the order they were */
  tools: ToolId[];
  bars: number;
  /** the beat drum by drum, and which turn of the die it is (looks.ts); `parts.beat` is the same in three voices */
  kit?: Kit;
  turn?: number;
  /** the bass as it was written, and the kick it was written to: every new beat moves this one, not the last copy of it */
  idea?: { bass: GenHit[]; kick: number[] };
}

/** A new track: its own tempo, key and sounds within the style. */
export const freshChain = (style: string, seed = newSeed()): Chain => ({ ...emptyChain(style), cast: castOf(styleOf(style), seed) });

export const emptyChain = (style = STYLE_IDS[0], bars = BARS): Chain => ({ v: 1, style, depth: 0, parts: {}, why: {}, variants: [], pick: 0, tools: [], bars });

/** The style's project with nothing in it: the guide's, with page-playable sounds and no effects of the engine. */
export function chainBase(style: string, cast?: Cast): Project {
  const g = styleOf(style);
  const p = guideProject(cast ? { ...g, bpm: cast.bpm, key: { ...g.key, root: cast.root } } : g);
  const sounds = g.sounds[cast?.sounds ?? 0] ?? g.sounds[0];
  for (const t of p.tracks) {
    if (t.kind === 'bass' || t.kind === 'chord' || t.kind === 'lead') t.preset = sounds[t.kind];
    else if (t.kind === 'bell') t.preset = 'bellx';
    // levels of the style that were set for other instruments
    if (t.kind === 'chord') t.vol = -8;
    if (t.kind === 'lead') t.vol = -12;
    if (t.kind === 'bass' || t.kind === 'chord' || t.kind === 'lead' || t.kind === 'bell') delete t.patch;
    t.vol += TRIM[`${t.kind} ${t.preset}`] ?? 0;
    t.params = macroDefaults(t);
    t.devices = [];
    delete t.lfos;
    t.duck = 0;
    t.sendA = 0;
    t.sendB = 0;
  }
  // the clap carries the backbeat alone in a third of the beats: as loud to the ear as the snare
  const clap = kitParts(p.tracks).clap;
  if (clap !== undefined) p.tracks[clap].vol = -9;
  return p;
}

const trackOf = (p: Project, role: Role) => roleTracks(p, role)[0];

function kitWrites(p: Project, kit: Kit) {
  const at = kitParts(p.tracks);
  return (Object.keys(kit) as KitPart[]).flatMap((k) => (at[k] !== undefined && kit[k].length ? [{ track: at[k]!, hits: kit[k] }] : []));
}

/** Writes the parts of the roles named into scene 0. */
function writeParts(store: Store, c: Chain, roles: Role[]) {
  for (const role of roles) {
    const part = c.parts[role];
    if (part) store.setPhrase(0, c.bars, role === 'beat' && c.kit ? kitWrites(store.get(), c.kit) : takeWrites(store.get(), role, part));
  }
}

/** The next beat: another look every time, and of a few ways to play it the one the critic likes. */
function nextBeat(c: Chain, seed: number): Chain {
  const g = styleOf(c.style);
  const store = new Store(chainBase(c.style, c.cast));
  writeParts(store, c, ROLES.filter((r) => r !== 'beat'));
  const p = store.get();
  const ctx = sceneContext(p, 0, c.bars, roleTracks(p, 'beat'));
  const turn = c.turn === undefined ? firstTurn(seed) : c.turn + 1;
  const look = lookAt(c.style, turn);
  const ways = Array.from({ length: 10 }, (_, i) => {
    const kit = playLook(look, c.bars, seed + i * 7919, Math.max(0, MOOD_DEFS[g.mood].feel));
    const part = voices(kit);
    return { kit, part, scored: scorePart({ role: 'beat', ctx, key: p.key, mood: g.mood, bars: c.bars, density: g.density }, partFeatures('beat', part, ctx, p.key, c.bars)) };
  });
  const best = ways.reduce((a, b) => (b.scored.score > a.scored.score ? b : a));
  return follow({ ...c, turn, kit: best.kit, parts: { ...c.parts, beat: best.part }, why: { ...c.why, beat: best.scored.good } }, c, seed);
}

/** The bass goes with the new kick: its own notes in the rhythm the critic likes best (refit.ts). */
function follow(c: Chain, before: Chain, seed: number): Chain {
  const bass = c.parts.bass as GenHit[] | undefined;
  if (!bass?.length) return c;
  const g = styleOf(c.style);
  // a line of its own goes between the kicks of any beat: another beat brings another of them
  if (g.lines) return { ...c, idea: before.idea ?? { bass, kick: [] }, parts: { ...c.parts, bass: layLine((before.idea?.bass ?? bass), g.lines[(c.turn ?? 0) % g.lines.length], c.bars) } };
  const idea = before.idea ?? { bass, kick: kickStepsOf((before.parts.beat as DrumHits).kick) };
  const now = kickStepsOf((c.parts.beat as DrumHits).kick);
  if (now.join() === idea.kick.join()) return { ...c, idea, parts: { ...c.parts, bass: idea.bass } };
  const store = new Store(chainBase(c.style, c.cast));
  writeParts(store, c, ROLES.filter((r) => r !== 'bass'));
  const p = store.get();
  const ctx = sceneContext(p, 0, c.bars, roleTracks(p, 'bass'));
  const ways = WAYS(seed).map((way) => {
    const part = refit(idea.bass, idea.kick, now, c.bars, way);
    return { part, off: astray(onKick(part, now)), scored: scorePart({ role: 'bass', ctx, key: p.key, mood: g.mood, bars: c.bars, density: g.density }, partFeatures('bass', part, ctx, p.key, c.bars)) };
  });
  // first that it is neither loose from the kick nor a copy of it, then what the critic says
  const best = ways.reduce((a, b) => (b.scored.score - 2 * b.off > a.scored.score - 2 * a.off ? b : a));
  return { ...c, idea, parts: { ...c.parts, bass: best.part }, why: { ...c.why, bass: best.scored.good } };
}

/** A take of `role` fitted to the parts before and after it, and not like the one that is there. */
function take(c: Chain, role: Role, seed: number): { part: Part; why: string[] } | null {
  const g = styleOf(c.style);
  const store = new Store(chainBase(c.style, c.cast));
  writeParts(store, c, ROLES.filter((r) => r !== role));
  const style = { beat: g.styles.drums, bass: g.styles.bass, chords: g.styles.chords, lead: g.melodies[(c.cast ? seed : 0) % g.melodies.length], bells: undefined }[role];
  const best = takesFor(store.get(), role, 0, { mood: g.mood, bars: c.bars, density: g.density, style: style ?? 'auto', seed }, null, 1, c.parts[role] ? [c.parts[role]!] : []).items[0];
  return best ? { part: best.part, why: best.scored.good } : null;
}

/** Three ways on for the melody that is there. */
function variantsOf(c: Chain, seed: number): Developed[] {
  const store = new Store(chainBase(c.style, c.cast));
  writeParts(store, c, ROLES);
  const p = store.get();
  const t = trackOf(p, 'lead');
  const pt = p.patterns[0];
  if (!pt.has[t]) return [];
  return develop({ row: pt.steps[t], n: c.bars * 16, kind: 'lead', key: tonalKey(p.key), ctx: sceneContext(p, 0, c.bars, [t]), distance: 'develop', count: 3, seed });
}

const withPart = (c: Chain, role: Role, seed: number): Chain => {
  if (role === 'beat') return nextBeat(c, seed);
  const got = take(c, role, seed);
  if (!got) return c;
  const next: Chain = { ...c, parts: { ...c.parts, [role]: got.part }, why: { ...c.why, [role]: got.why } };
  if (role === 'bass') {
    delete next.idea;
    const lines = styleOf(c.style).lines;
    if (lines) {
      // the notes are kept as they were written: the next beat lays them in another rhythm
      next.idea = { bass: got.part as GenHit[], kick: [] };
      next.parts.bass = layLine(got.part as GenHit[], lines[(seed >>> 3) % lines.length], c.bars);
    }
  }
  // the variations are of the melody that was: make them again
  return role === 'lead' && c.depth > LINKS.indexOf('develop') ? { ...next, variants: variantsOf(next, seed), pick: 0 } : next;
};

/** The next link. */
export function advance(c: Chain, seed = newSeed()): Chain {
  const link = LINKS[c.depth];
  if (!link) return c;
  let next = c;
  if (isRoleLink(link)) next = withPart(c, link, seed);
  else if (link === 'develop') next = { ...c, variants: variantsOf(c, seed), pick: 0 };
  // a generator that found nothing must not leave a link marked done
  if (link !== 'song' && next === c) return c;
  return { ...next, depth: c.depth + 1 };
}

/** Another take of one link that is done. */
export function reroll(c: Chain, link: LinkId, seed = newSeed()): Chain {
  if (LINKS.indexOf(link) >= c.depth) return c;
  if (isRoleLink(link)) return withPart(c, link, seed);
  if (link === 'develop') return { ...c, variants: variantsOf(c, seed), pick: 0 };
  return c;
}

/** The same chain in another style: every link that was done is made again, at a tempo and in a key of its own. */
export function restyle(c: Chain, style: string, seed = newSeed()): Chain {
  let out = freshChain(style, seed);
  while (out.depth < c.depth) {
    const next = advance(out, seed + out.depth * 101);
    if (next === out) break;
    out = next;
  }
  return { ...out, tools: c.tools };
}

export const toggleTool = (c: Chain, id: ToolId): Chain => ({ ...c, tools: c.tools.includes(id) ? c.tools.filter((t) => t !== id) : [...c.tools, id] });

export interface Built {
  project: Project;
  /** the scene that loops while the chain is being made */
  loop: number;
}

/** `label`: the section names in the person's language; they become the project's own text. */
export function buildChain(c: Chain, label: (en: string) => string = (s) => s): Built {
  const store = new Store(chainBase(c.style, c.cast));
  writeParts(store, c, ROLES.filter((r) => LINKS.indexOf(r) < c.depth));
  const lead = trackOf(store.get(), 'lead');
  const drums = store.get().tracks.flatMap((t, i) => (t.kind === 'kick' || t.kind === 'snare' || t.kind === 'hat' ? [i] : []));
  for (const id of c.tools) {
    const op = TRANSFORM[id];
    if (op) store.transformClip(lead, 0, op);
    else if (id === 'kickbass') store.kickBass(0, trackOf(store.get(), 'beat'), trackOf(store.get(), 'bass'), 'duck');
    else if (id === 'linear') store.linearDrums(0, drums, false);
  }
  const chosen = c.depth > LINKS.indexOf('develop') ? c.variants[c.pick] : undefined;
  if (!chosen) return { project: store.get(), loop: 0 };

  // the variation as a scene of its own, the tools applied to it as well
  const p = structuredClone(store.get());
  const pt = emptyPattern(p.patterns[1].name, p.tracks.length, p.patterns[0].length);
  pt.steps = structuredClone(p.patterns[0].steps);
  pt.has = [...p.patterns[0].has];
  pt.trackLen = [...p.patterns[0].trackLen];
  const row: Step[] = structuredClone(chosen.row);
  pt.steps[lead] = Array.from({ length: pt.length }, (_, i) => row[i % (c.bars * 16)] ?? pt.steps[lead][i]);
  pt.trackLen[lead] = c.bars * 16;
  pt.has[lead] = true;
  p.patterns[1] = pt;
  const two = new Store(p);
  for (const id of c.tools) {
    const op = TRANSFORM[id];
    if (op) two.transformClip(lead, 1, op);
  }
  if (c.depth <= LINKS.indexOf('song')) return { project: two.get(), loop: 1 };

  // hats and a chord alone are close to silence with the page's sounds: the kick carries the way in
  const kicks = new Map(two.get().tracks.flatMap((t, i) => (t.kind === 'kick' ? [[i, ['Intro', 'Drop']] as const] : [])));
  const plan = planSong(two.get(), 0, 'short', 1, 1, kicks);
  if (!plan) return { project: two.get(), loop: 1 };
  // the later sections play the variation that was picked, not random changes
  const src = two.get().patterns[1];
  const rows = plan.rows.map((r) => ({ track: r.track, n: src.trackLen[r.track], row: src.steps[r.track] }));
  two.arrSong({ ...plan, rows, marks: plan.marks.map((m) => ({ ...m, label: label(m.label) })) });
  return { project: two.get(), loop: 1 };
}

/** The first bar where the variation that is picked differs from the melody: the bars before it say nothing new. */
export function firstNewBar(c: Chain): number {
  const row = c.variants[c.pick]?.row;
  const { project: p } = buildChain({ ...c, depth: Math.min(c.depth, LINKS.indexOf('develop')), tools: [] });
  const was = p.patterns[0].steps[trackOf(p, 'lead')];
  const at = row ? was.slice(0, c.bars * 16).findIndex((s, i) => s.on !== row[i].on || (s.on && s.notes.join() !== row[i].notes.join())) : -1;
  return Math.max(0, at) >> 4;
}

/** A state read back from storage, or null. */
export function readChain(x: unknown): Chain | null {
  const c = x as Chain | null;
  if (!c || c.v !== 1 || !STYLE_IDS.includes(c.style) || !Number.isInteger(c.depth) || c.depth < 0 || c.depth > LINKS.length) return null;
  if (!c.parts || !c.why || !Array.isArray(c.variants) || !Array.isArray(c.tools)) return null;
  if (c.cast && ![c.cast.bpm, c.cast.root, c.cast.sounds].every(Number.isInteger)) return null;
  const out = { ...c, tools: c.tools.filter((t) => TOOLS.includes(t)) };
  return out.bars ? out : longer(out);
}

/** A track kept from when the page made two bars: the same music, going round to the length of now. */
function longer(c: Chain): Chain {
  const was = 2;
  const round = (part: Part): Part => (Array.isArray(part) ? repeatHits(part, was, BARS)
    : { kick: repeatHits(part.kick, was, BARS), snare: repeatHits(part.snare, was, BARS), hat: repeatHits(part.hat, was, BARS) });
  return {
    ...c, bars: BARS,
    parts: Object.fromEntries(Object.entries(c.parts).map(([r, part]) => [r, round(part)])),
    variants: c.variants.map((v) => ({ ...v, row: Array.from({ length: BARS * 16 }, (_, i) => structuredClone(v.row[i % (was * 16)])) })),
  };
}
