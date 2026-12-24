import type { TrackKind } from '../model';
import type { VoiceConfig } from '../presets';
import { isDrawn } from '../engine/drawn';

/** A sound is a small numeric vector: these are the knobs of each instrument kind. */
export type Rng = () => number;

/** `def`: the value of a patch saved before this gene existed (the middle of the range would change its sound) */
export type NumGene = { key: string; min: number; max: number; log?: boolean; digits?: number; def?: number; /** picks the machine, not its sound: evolving never changes it */ fixed?: boolean; /** a built-in sound may go this far beyond `max` */ limit?: number; /** a special ingredient: most bred sounds do without it */ rare?: boolean; /** breeding stays on these values; a hand may choose any */ snap?: number[] };
type OptGene = { key: string; options: readonly string[] };
export type Gene = NumGene | OptGene;

export type LabKind = Exclude<TrackKind, 'sampler'>;
export const LAB_KINDS: LabKind[] = ['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell'];
export const canEvolve = (kind: TrackKind): kind is LabKind => kind !== 'sampler';

const noise = ['white', 'pink', 'brown'] as const;

/** The knobs all modelled synths share (SynthExtras in presets.ts). */
const EXTRAS: Gene[] = [
  { key: 'scan', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'pwm', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'fold', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'fm', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'ratio', min: 0.5, max: 8, digits: 1, def: 2, rare: true },
  { key: 'ftype', min: 0, max: 2, digits: 0, def: 0, rare: true },
  { key: 'age', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'chorus', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'osc2', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'wave2', min: 0, max: 9, digits: 0, def: 0, rare: true },
  { key: 'semi', min: -24, max: 24, digits: 0, def: 0, rare: true, snap: [-24, -12, -5, 0, 7, 12, 19, 24] },
  { key: 'ring', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'layer', min: 0, max: 7, digits: 0, def: 0, rare: true },
  { key: 'lmix', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'fdecay', min: 0.03, max: 2, log: true, digits: 2, def: 0.3, rare: true },
  { key: 'lfo', min: 0.1, max: 16, log: true, digits: 2, def: 4, rare: true },
  { key: 'lshape', min: 0, max: 3, digits: 0, def: 0, rare: true },
  { key: 'lpitch', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'lcut', min: 0, max: 1, digits: 2, def: 0, rare: true },
  { key: 'lamp', min: 0, max: 1, digits: 2, def: 0, rare: true },
];

/** Ranges are chosen so that no corner of the space is silent, deafening or broken. */
export const GENES: Record<LabKind, Gene[]> = {
  kick: [
    { key: 'base', min: 22, max: 40, digits: 1 },
    { key: 'pitchDecay', min: 0.01, max: 0.12, log: true, digits: 3 },
    { key: 'octaves', min: 1, max: 8, digits: 1 },
    { key: 'decay', min: 0.12, max: 1, log: true, digits: 2 },
    { key: 'wave', options: ['sine', 'triangle'] },
    { key: 'click', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'drive', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'gain', min: 0.5, max: 1.5, digits: 2, def: 1 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
  ],
  snare: [
    { key: 'noise', options: noise },
    { key: 'decay', min: 0.03, max: 0.4, log: true, digits: 3 },
    { key: 'hp', min: 200, max: 2500, log: true, digits: 0 },
    { key: 'body', min: 0, max: 450, digits: 0, def: 0 },
    { key: 'bursts', min: 0, max: 5, digits: 0, def: 0 },
    { key: 'gain', min: 0.3, max: 2.5, digits: 2, def: 1 },
    { key: 'wires', min: 0, max: 1, digits: 2, def: 0.5 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'type', min: 0, max: 1, digits: 0, def: 0, fixed: true },
  ],
  hat: [
    { key: 'noise', options: noise },
    { key: 'decay', min: 0.02, max: 0.4, log: true, digits: 3, limit: 2.5 },
    { key: 'hp', min: 3000, max: 10000, log: true, digits: 0 },
    { key: 'metal', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'gain', min: 0.3, max: 2.5, digits: 2, def: 1 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'type', min: 0, max: 3, digits: 0, def: 0, fixed: true },
  ],
  bass: [
    { key: 'osc', options: ['sine', 'sawtooth', 'square', 'fatsawtooth'] },
    { key: 'Q', min: 0.5, max: 14, log: true, digits: 1 },
    { key: 'base', min: 80, max: 600, log: true, digits: 0 },
    { key: 'octaves', min: 0.5, max: 5, digits: 1 },
    { key: 'decay', min: 0.08, max: 0.5, log: true, digits: 2 },
    { key: 'sustain', min: 0, max: 0.9, digits: 2 },
    { key: 'release', min: 0.05, max: 0.4, log: true, digits: 2 },
    { key: 'unison', min: 1, max: 7, digits: 0, def: 1 },
    { key: 'detune', min: 3, max: 35, log: true, digits: 0, def: 12 },
    { key: 'width', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'drive', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'sub', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'morph', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'table', min: 0, max: 5, digits: 0, def: 0 },
    { key: 'attack', min: 0.002, max: 0.3, log: true, digits: 3, def: 0.003, rare: true },
    ...EXTRAS,
    { key: 'acid', min: 0, max: 1, digits: 0, def: 0, fixed: true },
    { key: 'string', min: 0, max: 1, digits: 0, def: 0, fixed: true },
  ],
  lead: [
    { key: 'osc', options: ['square', 'sawtooth', 'triangle'] },
    { key: 'Q', min: 0.5, max: 8, log: true, digits: 1 },
    { key: 'base', min: 300, max: 2500, log: true, digits: 0 },
    { key: 'octaves', min: 1, max: 4, digits: 1 },
    { key: 'sustain', min: 0.2, max: 0.9, digits: 2 },
    { key: 'release', min: 0.1, max: 0.6, log: true, digits: 2 },
    { key: 'portamento', min: 0, max: 0.15, digits: 3 },
    { key: 'unison', min: 1, max: 7, digits: 0, def: 1 },
    { key: 'detune', min: 3, max: 35, log: true, digits: 0, def: 12 },
    { key: 'width', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'drive', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'vibrato', min: 0, max: 40, digits: 0, def: 0 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'morph', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'table', min: 0, max: 5, digits: 0, def: 0 },
    { key: 'attack', min: 0.002, max: 0.3, log: true, digits: 3, def: 0.006, rare: true },
    { key: 'decay', min: 0.05, max: 1, log: true, digits: 2, def: 0.2, rare: true },
    ...EXTRAS,
    { key: 'string', min: 0, max: 1, digits: 0, def: 0, fixed: true },
  ],
  chord: [
    { key: 'osc', options: ['sawtooth', 'triangle', 'square', 'fatsawtooth'] },
    { key: 'attack', min: 0.003, max: 0.3, log: true, digits: 3 },
    { key: 'decay', min: 0.05, max: 0.6, log: true, digits: 2 },
    { key: 'sustain', min: 0, max: 0.9, digits: 2 },
    { key: 'release', min: 0.1, max: 1.2, log: true, digits: 2 },
    { key: 'level', min: -14, max: -3, digits: 1 },
    { key: 'unison', min: 1, max: 7, digits: 0, def: 1 },
    { key: 'detune', min: 3, max: 35, log: true, digits: 0, def: 12 },
    { key: 'width', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'drive', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'base', min: 250, max: 3000, log: true, digits: 0, def: 900 },
    { key: 'octaves', min: 0.5, max: 4, digits: 1, def: 2 },
    { key: 'Q', min: 0.5, max: 6, log: true, digits: 1, def: 0.8 },
    { key: 'drift', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'tine', min: 0, max: 1, digits: 2, def: 0 },
    { key: 'morph', min: 0, max: 1, digits: 2, def: 0, rare: true },
    { key: 'table', min: 0, max: 5, digits: 0, def: 0, rare: true },
    ...EXTRAS,
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
    { key: 'string', min: 0, max: 1, digits: 0, def: 0, fixed: true },
  ],
  bell: [
    { key: 'harmonicity', min: 0.5, max: 8, log: true, digits: 2 },
    { key: 'modulationIndex', min: 1, max: 20, log: true, digits: 1 },
    { key: 'decay', min: 0.2, max: 2, log: true, digits: 2 },
    { key: 'release', min: 0.3, max: 2.5, log: true, digits: 2 },
    { key: 'modulation', options: ['square', 'sine'] },
    { key: 'material', min: 0, max: 3, digits: 0, def: 0 },
    { key: 'bright', min: 0, max: 1, digits: 2, def: 0.5 },
    { key: 'strike', min: 0, max: 1, digits: 2, def: 0.3 },
    { key: 'shimmer', min: 0, max: 1, digits: 2, def: 0.4 },
    { key: 'model', min: 0, max: 1, digits: 0, def: 0 },
  ],
};

export const isNum = (g: Gene): g is NumGene => 'min' in g;
type Bag = Record<string, unknown>;

/** Deterministic generator, so a seed reproduces a generation. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (rng: Rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export const toUnit = (g: NumGene, v: number) =>
  g.log ? (Math.log(v) - Math.log(g.min)) / (Math.log(g.max) - Math.log(g.min)) : (v - g.min) / (g.max - g.min);
export const fromUnit = (g: NumGene, u: number) => {
  const c = Math.min(1, Math.max(0, u));
  const v = g.log ? Math.exp(Math.log(g.min) + c * (Math.log(g.max) - Math.log(g.min))) : g.min + c * (g.max - g.min);
  const f = Math.pow(10, g.digits ?? 2);
  return Math.min(g.max, Math.max(g.min, Math.round(v * f) / f));
};

/** What breeding makes of a value. */
const settled = (g: NumGene, v: number) => (g.snap ? g.snap.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : v);

export function randomPatch(kind: LabKind, rng: Rng): VoiceConfig {
  const out: Bag = { kind };
  for (const g of GENES[kind]) {
    if (isNum(g) && g.rare && rng() < 0.75) continue; // absent: the voice reads its default
    out[g.key] = isNum(g) && g.fixed ? g.def : isNum(g) ? settled(g, fromUnit(g, rng())) : g.options[Math.floor(rng() * g.options.length) % g.options.length];
  }
  return out as unknown as VoiceConfig;
}

/**
 * Nudge a patch. `amount` 0..1 is how far numbers wander (in a normalised, log-aware space)
 * and how often a discrete choice flips.
 */
export function mutate(cfg: VoiceConfig, amount: number, rng: Rng): VoiceConfig {
  if (!canEvolve(cfg.kind)) return cfg;
  const out: Bag = { ...(cfg as unknown as Bag) };
  const a = Math.min(1, Math.max(0, amount));
  for (const g of GENES[cfg.kind]) {
    if (isNum(g)) {
      const cur = Number(out[g.key] ?? g.def);
      // stays as it is, absent ones too
      if (g.fixed || cur > g.max) continue;
      if (g.rare && out[g.key] === undefined && rng() > a * 0.3) continue;
      const u = toUnit(g, Number.isFinite(cur) ? Math.min(g.max, Math.max(g.min, cur)) : g.min);
      const v = settled(g, fromUnit(g, u + gauss(rng) * a * 0.35));
      if (out[g.key] !== undefined || v !== g.def) out[g.key] = v;
    } else if (rng() < a * 0.2) {
      out[g.key] = g.options[Math.floor(rng() * g.options.length) % g.options.length];
    }
  }
  return out as unknown as VoiceConfig;
}

/** Each gene comes from one parent or the other. */
export function crossover(a: VoiceConfig, b: VoiceConfig, rng: Rng): VoiceConfig {
  if (a.kind !== b.kind || !canEvolve(a.kind)) return a;
  const out: Bag = { kind: a.kind };
  for (const g of GENES[a.kind]) {
    const v = (isNum(g) && g.fixed ? a : rng() < 0.5 ? a : b)[g.key as keyof VoiceConfig];
    if (v !== undefined || !isNum(g) || !g.rare) out[g.key] = v;
  }
  const [mine, theirs] = [a, b].map((p) => (p as unknown as Bag).drawn);
  if (mine || theirs) {
    const drawn = rng() < 0.5 ? mine : theirs;
    if (drawn) out.drawn = drawn;
  }
  return out as unknown as VoiceConfig;
}

/**
 * The next generation: the first `keep` parents carry over untouched, the rest are children
 * of random parent pairs, then mutated.
 */
export function nextGeneration(parents: VoiceConfig[], n: number, amount: number, rng: Rng, keep = parents.length): VoiceConfig[] {
  if (!parents.length) return [];
  const out: VoiceConfig[] = parents.slice(0, Math.min(keep, n));
  while (out.length < n) {
    const a = parents[Math.floor(rng() * parents.length)];
    const b = parents[Math.floor(rng() * parents.length)];
    out.push(mutate(crossover(a, b, rng), amount, rng));
  }
  return out;
}

/** Bring an untrusted patch (a saved file) back inside the safe ranges; null if it doesn't fit the track. */
export function clampPatch(cfg: unknown, kind: TrackKind): VoiceConfig | null {
  const c = cfg as Bag | null;
  if (!c || typeof c !== 'object' || c.kind !== kind || !canEvolve(kind)) return null;
  const out: Bag = { kind };
  for (const g of GENES[kind]) {
    const v = c[g.key];
    if (isNum(g)) {
      // a gene added after the patch was saved stays absent: the voice reads its own default
      if (v === undefined && g.def !== undefined) continue;
      const n = typeof v === 'number' && Number.isFinite(v) ? v : (g.min + g.max) / 2;
      out[g.key] = Math.min(g.limit ?? g.max, Math.max(g.min, n));
    } else {
      out[g.key] = typeof v === 'string' && g.options.includes(v) ? v : g.options[0];
    }
  }
  // a wave drawn by hand is not a gene: it is kept whole or not at all
  if ((kind === 'bass' || kind === 'lead' || kind === 'chord') && isDrawn(c.drawn)) out.drawn = c.drawn;
  return out as unknown as VoiceConfig;
}

/** Short human label for a tile: the choice genes of a patch, e.g. "saw · Q 4". */
export function describe(cfg: VoiceConfig): string {
  const c = cfg as unknown as Bag;
  if (c.drawn) return 'drawn';
  if ('osc' in c) return String(c.osc).replace('sawtooth', 'saw').replace('fat', 'fat ');
  if ('noise' in c) return String(c.noise);
  if ('wave' in c) return `${c.wave}`;
  if ('modulation' in c) return `FM ${Number(c.harmonicity).toFixed(1)}`;
  return String(cfg.kind);
}
