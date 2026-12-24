import { describe, expect, it } from 'vitest';
import { foldAt, foldDrive, synthSpec, TABLE_IDS, travelOf, type SynthCfg } from '../src/engine/synth';
import { clampPatch, GENES, LAB_KINDS, mulberry32 } from '../src/lab/genome';
import { UK } from '../src/lang/uk';
import { getPreset, PRESETS, type VoiceConfig } from '../src/presets';
import { Store } from '../src/store/store';
import { bag, filterDb, machineOf, MACHINES, reading, sayValue, sections, surprise, turned, waveFrames, withMachine, withValue } from '../src/synthpanel';
import { plainProject } from './fixtures';

const all = LAB_KINDS.flatMap((k) => PRESETS[k].map((p) => p.config));

describe('the front panel', () => {
  it('has only knobs that exist, for every machine of every preset, all translated', () => {
    for (const c of all) for (const m of MACHINES[c.kind as keyof typeof MACHINES] ?? [{ id: machineOf(c) }]) {
      const patch = m.id === 'drum' ? c : withMachine(c, m.id);
      expect(machineOf(patch)).toBe(m.id);
      const parts = sections(patch);
      expect(parts.length).toBeGreaterThan(0);
      for (const s of parts) {
        for (const l of [s.label, ...s.knobs.map((k) => k.label), ...(s.choice?.options.map((o) => o.label) ?? [])]) expect(l in UK, l).toBe(true);
        for (const key of [...s.knobs.map((k) => k.key), ...(s.choice ? [s.choice.key] : [])]) expect(GENES[c.kind as keyof typeof GENES].some((g) => g.key === key), `${c.kind} ${key}`).toBe(true);
      }
    }
  });

  it('a knob stands where it was turned, and what it makes is a valid patch', () => {
    for (const c of all) for (const s of sections(c)) for (const k of s.knobs) for (const at of [0, 0.5, 1]) {
      const next = turned(c, k.key, at);
      const r = reading(next, k.key);
      expect(Math.abs(r.at - at), `${c.kind} ${k.key}`).toBeLessThan(0.09);
      expect(sayValue(r.value, k.show)).not.toMatch(/NaN|undefined/);
      expect(clampPatch(next, c.kind)).toEqual(next);
    }
  });

  it('turning a knob of a plain synth moves the sound to the modelled one', () => {
    const c = turned(getPreset('bass', 'reese').config, 'fold', 0.5);
    expect(bag(c)).toMatchObject({ model: 1, osc: 'sawtooth', unison: 3, fold: 0.5 });
    expect(bag(withValue(getPreset('bell', 'bell').config, 'modulation', 'sine')).model).toBeUndefined();
  });

  it('a surprise is a valid, different patch on the same machine', () => {
    for (const c of all) for (let i = 0; i < 5; i++) {
      const s = surprise(c, mulberry32(i + 1));
      expect(s).not.toEqual(c);
      expect(machineOf(s)).toBe(machineOf(c));
      expect(clampPatch(s, c.kind)).toEqual(s);
    }
  });

  it('one drag is one undo step, two knobs are two', () => {
    const s = new Store(plainProject());
    const t = 3;
    const c = getPreset('bass', 'sawx').config;
    let patch: VoiceConfig = c;
    for (const at of [0.2, 0.4, 0.6]) s.turnPatch(t, (patch = turned(patch, 'fold', at)), 'fold');
    s.turnPatch(t, turned(patch, 'fm', 0.5), 'fm');
    s.undo();
    expect(bag(s.get().tracks[t].patch!).fold).toBe(0.6);
    s.undo();
    expect(s.get().tracks[t].patch).toBeUndefined();
    expect(s.canUndo).toBe(false);
  });
});

describe('the new ingredients', () => {
  const spec = (o: object) => synthSpec({ ...getPreset('bass', 'sawx').config, ...o } as SynthCfg);
  it('are all off in a patch that does not name them', () => {
    expect(spec({})).toMatchObject({ scan: 0, pwm: 0, fold: 0, fm: 0, ftype: 'lowpass', age: 0, chorus: 0, attack: 0.003, table: 'growl' });
  });
  it('the table knob names every table, and the two old values mean what they did', () => {
    expect(TABLE_IDS.map((_, table) => spec({ table }).table)).toEqual([...TABLE_IDS]);
    expect([spec({ table: 0 }).table, spec({ table: 1 }).table]).toEqual(['growl', 'vowel']);
  });
  it('the travel between waves stays between them', () => {
    for (const morph of [0, 0.5, 1]) for (const scan of [0, 0.5, 1]) for (const vel of [0, 1]) {
      const w = travelOf({ morph, scan }, vel);
      expect(w.to - w.swing).toBeGreaterThanOrEqual(0);
      expect(w.to + w.swing).toBeLessThanOrEqual(1);
    }
  });
  it('the folder follows a quiet wave and folds a loud one, within bounds', () => {
    const f = (fold: number, x: number) => foldAt(x * foldDrive(fold));
    expect(f(0, 0.3)).toBeGreaterThan(0);
    const up = Array.from({ length: 200 }, (_, i) => f(1, i / 200));
    expect(Math.max(...up.map(Math.abs))).toBeLessThanOrEqual(0.8);
    expect(up.some((v, i) => i > 0 && v < up[i - 1])).toBe(true);
  });
  it('the pictures are finite whatever the knobs', () => {
    for (const o of [{}, { fold: 1, fm: 1, ratio: 8, pwm: 1, scan: 1, morph: 1, table: 4 }]) {
      const fr = waveFrames(spec(o));
      expect(fr).toHaveLength(9);
      expect(fr.flat().every((v) => Number.isFinite(v) && Math.abs(v) < 3)).toBe(true);
    }
    expect(filterDb('lowpass', 1000, 1, 100)).toBeGreaterThan(filterDb('lowpass', 1000, 1, 8000));
    expect(filterDb('highpass', 1000, 1, 100)).toBeLessThan(filterDb('highpass', 1000, 1, 8000));
    expect(filterDb('bandpass', 1000, 3, 1000)).toBeGreaterThan(filterDb('bandpass', 1000, 3, 100));
    expect(filterDb('lowpass', 1000, 10, 1000)).toBeGreaterThan(filterDb('lowpass', 1000, 1, 1000));
  });
});
