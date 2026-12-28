import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESET, defaultProject, type TrackKind } from '../src/model';
import type { SynthCfg } from '../src/engine/synth';
import { clampPatch } from '../src/lab/genome';
import { getPreset, KITS, PRESETS, presetParams, ringSeconds, type UserPreset } from '../src/presets';
import { deleteUserPreset, listUserPresets, saveUserPreset } from '../src/store/persist';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const KINDS = Object.keys(PRESETS) as TrackKind[];

describe('preset catalogue', () => {
  it('has presets for every kind, with unique ids and a config of the matching kind', () => {
    for (const kind of KINDS) {
      expect(PRESETS[kind].length).toBeGreaterThan(0);
      expect(new Set(PRESETS[kind].map((p) => p.id)).size).toBe(PRESETS[kind].length);
      for (const p of PRESETS[kind]) expect(p.config.kind).toBe(kind);
    }
  });

  it('the 106 presets are one oscillator made wide by the chorus, and the lab can breed them unchanged', () => {
    const all = (['bass', 'lead', 'chord'] as const).flatMap((kind) => PRESETS[kind].filter((p) => p.id.startsWith('poly106')).map((p) => ({ kind, p })));
    expect(all).toHaveLength(10);
    for (const { kind, p } of all) {
      const c = p.config as SynthCfg;
      expect(c.unison, p.id).toBe(1);
      if (p.id !== 'poly106bass') expect(c.chorus, p.id).toBeGreaterThan(0.5);
      // every knob lies within its range, so turning one does not move another
      expect(clampPatch(c, kind), p.id).toEqual(c);
    }
  });

  it('every default preset exists, and a new project uses them', () => {
    for (const kind of KINDS) expect(PRESETS[kind].some((p) => p.id === DEFAULT_PRESET[kind])).toBe(true);
    for (const t of plainProject().tracks) expect(t.preset).toBe(DEFAULT_PRESET[t.kind]);
  });

  it('every kit id exists for kick, snare and hat', () => {
    for (const kit of KITS) for (const kind of ['kick', 'snare', 'hat'] as const) {
      expect(PRESETS[kind].some((p) => p.id === kit.id)).toBe(true);
    }
  });

  it('falls back to the first preset for an unknown id', () => {
    expect(getPreset('bass', 'nope')).toBe(PRESETS.bass[0]);
  });

  it('applies a preset’s macro overrides on top of the defaults', () => {
    expect(presetParams(getPreset('kick', 'lofi'))).toEqual({ tune: 0, decay: 0.5, tone: 0.6 });
    expect(presetParams(getPreset('kick', '909'))).toEqual({ tune: 0, decay: 0.5, tone: 1 });
  });
});

describe('techno drum sounds', () => {
  it('the Techno kit has a kick, snare and hat, and the extras exist', () => {
    expect(KITS.map((k) => k.id)).toContain('tech');
    for (const [kind, id] of [['kick', 'hard'], ['kick', 'sub'], ['snare', 'clap'], ['snare', 'rim'], ['hat', 'open'], ['bass', 'offbeat'], ['bass', 'ebm'], ['chord', 'stab']] as const) {
      expect(PRESETS[kind].some((p) => p.id === id), `${kind}/${id}`).toBe(true);
    }
  });

  it('the new knobs stay in a safe range', () => {
    for (const p of PRESETS.kick) {
      const c = p.config as { click?: number; drive?: number };
      expect(c.click ?? 0).toBeGreaterThanOrEqual(0); expect(c.click ?? 0).toBeLessThanOrEqual(1);
      expect(c.drive ?? 0).toBeGreaterThanOrEqual(0); expect(c.drive ?? 0).toBeLessThanOrEqual(1);
    }
    expect((getPreset('snare', 'clap').config as { bursts?: number }).bursts).toBeGreaterThanOrEqual(2);
    expect((getPreset('hat', 'open').config as { decay: number }).decay).toBeGreaterThan((getPreset('hat', 'tech').config as { decay: number }).decay * 4);
  });
});

describe('Store presets', () => {
  it('switches a track preset and resets its macros', () => {
    const s = new Store(plainProject());
    s.setParam(3, 'tone', 0.2);
    s.setPreset(3, 'acid');
    expect(s.get().tracks[3]).toMatchObject({ preset: 'acid', params: { tune: 0, decay: 0.5, tone: 1 } });
    s.undo();
    expect(s.get().tracks[3].preset).toBe(DEFAULT_PRESET.bass);
  });

  it('applies a kit to kick, snare and hat only, in one undo step', () => {
    const s = new Store(plainProject());
    s.applyKit('lofi');
    const t = s.get().tracks;
    expect(t.filter((x) => x.preset === 'lofi').map((x) => x.kind)).toEqual(['kick', 'snare', 'hat']);
    expect(t[0].params.tone).toBe(0.6);
    expect(t[3].preset).toBe(DEFAULT_PRESET.bass); // bass untouched
    s.undo();
    expect(s.get().tracks[0].preset).toBe(DEFAULT_PRESET.kick);
  });

  it('ignores an unknown kit', () => {
    const s = new Store(plainProject());
    s.applyKit('nope');
    expect(s.canUndo).toBe(false);
  });

  it('applies a saved sound only to a track of the same kind', () => {
    const s = new Store(plainProject());
    const sound = { kind: 'bass' as const, preset: 'reese', params: { tune: -5, decay: 0.7, tone: 0.4 }, arp: 'off' };
    s.applySound(0, sound); // kick: refused
    expect(s.get().tracks[0].preset).toBe(DEFAULT_PRESET.kick);
    s.applySound(3, sound);
    expect(s.get().tracks[3]).toMatchObject({ preset: 'reese', params: { tune: -5, decay: 0.7, tone: 0.4 } });
  });

  it('restores the arp mode from a saved chord sound', () => {
    const s = new Store(plainProject());
    s.applySound(5, { kind: 'chord', preset: 'keys', params: { tune: 0, decay: 0.5, tone: 1 }, arp: 'updown' });
    expect(s.get().tracks[5]).toMatchObject({ preset: 'keys', arp: 'updown' });
  });
});

describe('user presets in IndexedDB', () => {
  const mk = (id: string, name: string): UserPreset => ({ id, kind: 'bass', name, preset: 'sub', params: { tune: 0, decay: 0.5, tone: 1 }, arp: 'off' });

  it('saves, lists alphabetically and deletes', async () => {
    await saveUserPreset(mk('b', 'Wobble'));
    await saveUserPreset(mk('a', 'Deep'));
    expect((await listUserPresets()).map((p) => p.name)).toEqual(['Deep', 'Wobble']);
    await deleteUserPreset('a');
    expect((await listUserPresets()).map((p) => p.name)).toEqual(['Wobble']);
  });

  it('overwrites a preset saved under the same id', async () => {
    await saveUserPreset(mk('b', 'Renamed'));
    const list = await listUserPresets();
    expect(list.filter((p) => p.id === 'b')).toHaveLength(1);
    expect(list.find((p) => p.id === 'b')!.name).toBe('Renamed');
  });
});

describe('how long a voice rings', () => {
  it('every sounding preset rings for some time, and the slowest ones outlast the old fixed 1.5 s disposal', () => {
    for (const kind of KINDS) for (const p of PRESETS[kind]) {
      if (kind === 'sampler') expect(ringSeconds(p.config)).toBe(0);
      else expect(ringSeconds(p.config), `${kind}/${p.id}`).toBeGreaterThan(0.1);
    }
    // these used to be freed while still audible
    expect(ringSeconds(getPreset('bell', 'glass').config)).toBeGreaterThan(1.5);
    expect(ringSeconds(getPreset('bell', 'bell').config)).toBeGreaterThan(1.5);
    expect(ringSeconds(getPreset('kick', '808').config)).toBeGreaterThan(1.5);
  });

  it('a slower decay in the patch means a longer ring', () => {
    const glass = getPreset('bell', 'glass').config;
    const marimba = getPreset('bell', 'marimba').config;
    expect(ringSeconds(glass)).toBeGreaterThan(ringSeconds(marimba));
  });
});
