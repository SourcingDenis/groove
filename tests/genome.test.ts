import { describe, expect, it } from 'vitest';
import { canEvolve, clampPatch, crossover, GENES, LAB_KINDS, mulberry32, mutate, nextGeneration, randomPatch } from '../src/lab/genome';
import { PRESETS, type VoiceConfig } from '../src/presets';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const inRange = (cfg: VoiceConfig) => {
  const c = cfg as unknown as Record<string, unknown>;
  for (const g of GENES[cfg.kind as keyof typeof GENES]) {
    const v = c[g.key];
    if ('min' in g) {
      // a gene with a default may be absent: patches from before it existed keep their old sound
      if (v === undefined && g.def !== undefined) continue;
      expect(typeof v).toBe('number');
      expect(v as number).toBeGreaterThanOrEqual(g.min);
      expect(v as number).toBeLessThanOrEqual(g.max);
    } else {
      expect(g.options).toContain(v);
    }
  }
};

describe('genome', () => {
  it('random and mutated patches stay inside the safe ranges', () => {
    const rng = mulberry32(1);
    for (const kind of LAB_KINDS) {
      for (let i = 0; i < 100; i++) {
        const p = randomPatch(kind, rng);
        expect(p.kind).toBe(kind);
        inRange(p);
        inRange(mutate(p, 1, rng));
      }
    }
  });

  it('is deterministic for a seed', () => {
    const a = randomPatch('bass', mulberry32(7));
    const b = randomPatch('bass', mulberry32(7));
    const c = randomPatch('bass', mulberry32(8));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('mutation changes numbers, and zero amount leaves them', () => {
    const base = PRESETS.bass[0].config;
    expect(mutate(base, 0.5, mulberry32(3))).not.toEqual(base);
    // genes the patch did not have yet are written out at their neutral defaults
    expect(mutate(base, 0, mulberry32(3))).toMatchObject(base);
    const full = PRESETS.bass.find((p) => p.id === 'sawx')!.config;
    expect(mutate(full, 0, mulberry32(3))).toEqual(full);
  });

  it('a patch saved before a gene existed stays as it was (the voice reads the default, not the middle of the range)', () => {
    const old = { kind: 'kick', base: 26, pitchDecay: 0.04, octaves: 4, decay: 0.3, wave: 'sine' };
    const clean = clampPatch(old, 'kick') as unknown as Record<string, unknown>;
    expect(clean.drive).toBeUndefined();
    expect(clean.click).toBeUndefined();
    // and evolving it starts the new genes from their default, not from 0.3 of a quiet hat
    const hat = { kind: 'hat', noise: 'white', decay: 0.05, hp: 8000 } as VoiceConfig;
    const kids = nextGeneration([hat], 12, 0.3, mulberry32(5), 0) as unknown as Record<string, number>[];
    expect(kids.every((k) => k.gain > 0.5)).toBe(true);
  });

  it('every built-in preset is inside the ranges (so evolving from it is safe)', () => {
    for (const kind of LAB_KINDS) for (const pr of PRESETS[kind]) inRange(clampPatch(pr.config, kind)!);
    for (const kind of LAB_KINDS) for (const pr of PRESETS[kind]) expect(clampPatch(pr.config, kind)).toEqual(pr.config);
  });

  it('crossover takes every gene from one of the parents', () => {
    const [a, b] = [PRESETS.chord[0].config, PRESETS.chord[2].config] as unknown as Record<string, unknown>[];
    const kid = crossover(a as unknown as VoiceConfig, b as unknown as VoiceConfig, mulberry32(5)) as unknown as Record<string, unknown>;
    for (const g of GENES.chord) expect([a[g.key], b[g.key]]).toContain(kid[g.key]);
  });

  it('keeps the elite untouched and fills the rest with children', () => {
    const rng = mulberry32(9);
    const parents = [randomPatch('lead', rng), randomPatch('lead', rng)];
    const gen = nextGeneration(parents, 8, 0.4, rng, 2);
    expect(gen).toHaveLength(8);
    expect(gen[0]).toEqual(parents[0]);
    expect(gen[1]).toEqual(parents[1]);
    gen.forEach(inRange);
    expect(nextGeneration(parents, 8, 0.4, rng, 0)).toHaveLength(8);
    expect(nextGeneration([], 8, 0.4, rng)).toEqual([]);
  });

  it('clampPatch repairs bad data and refuses another kind', () => {
    const fixed = clampPatch({ kind: 'bass', osc: 'nope', Q: 9999, base: -5 }, 'bass')!;
    inRange(fixed);
    expect(clampPatch({ kind: 'kick' }, 'bass')).toBeNull();
    expect(clampPatch(null, 'bass')).toBeNull();
    expect(canEvolve('sampler')).toBe(false);
  });
});

describe('Store patch', () => {
  it('setPatch is one undo step and a preset change drops it', () => {
    const s = new Store(plainProject());
    const cfg = randomPatch('bass', mulberry32(2));
    s.setPatch(3, cfg);
    expect(s.get().tracks[3].patch).toEqual(cfg);
    s.undo();
    expect(s.get().tracks[3].patch).toBeUndefined();
    s.redo();
    s.setPreset(3, 'sub');
    expect(s.get().tracks[3].patch).toBeUndefined();
  });

  it('refuses a patch of the wrong kind and clears with null', () => {
    const s = new Store(plainProject());
    s.setPatch(0, randomPatch('bass', mulberry32(2)));
    expect(s.get().tracks[0].patch).toBeUndefined();
    s.setPatch(3, randomPatch('bass', mulberry32(2)));
    s.setPatch(3, null);
    expect(s.get().tracks[3].patch).toBeUndefined();
  });

  it('a saved sound carries its patch', () => {
    const s = new Store(plainProject());
    const cfg = randomPatch('bass', mulberry32(4));
    s.applySound(3, { kind: 'bass', preset: 'saw', params: { tune: 0, decay: 0.5, tone: 1 }, arp: 'off', config: cfg });
    expect(s.get().tracks[3].patch).toEqual(cfg);
    s.applySound(3, { kind: 'bass', preset: 'sub', params: { tune: 0, decay: 0.5, tone: 1 }, arp: 'off' });
    expect(s.get().tracks[3].patch).toBeUndefined();
  });
});
