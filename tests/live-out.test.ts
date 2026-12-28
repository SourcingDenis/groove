import { describe, expect, it, vi } from 'vitest';
import { channelRows, channelsOf, drumKey, keysOf, LiveOut, type OutDeps } from '../src/live/out';
import { addTrack } from '../src/tracks';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

// plainProject: Kick, Snare, Hat, Bass, Lead, Chord, Bell, Sample
const [KICK, SNARE, BASS, CHORD] = [0, 1, 3, 5];

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
}

function setup(storage = memory()) {
  const store = new Store(plainProject());
  const engine = { sink: null as unknown, setSilent: vi.fn(), audioToPerf: (t: number) => t * 1000 };
  const link = { status: 'on' as 'on' | 'off', midi: 'port' as string | null, shift: 0, play: vi.fn(), release: vi.fn(), quiet: vi.fn() };
  const out = new LiveOut({ store, engine: engine as unknown as OutDeps['engine'], link, storage, now: () => 500 });
  return { store, engine, link, out, storage };
}

describe('channels', () => {
  const tracks = plainProject().tracks;

  it('gives every track a channel of its own, or puts the drums together on 10', () => {
    expect(channelsOf(tracks, false)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(channelsOf(tracks, true)).toEqual([10, 10, 10, 1, 2, 3, 4, 5]);
    expect(channelRows(tracks, true).map((r) => `${r.ch} ${r.names.join(' ')}`)).toEqual(['1 Bass', '2 Lead', '3 Chord', '4 Bell', '5 Sample', '10 Kick Snare Hat']);
  });

  it('skips 10 for the others when the drums have it, and starts over past 16', () => {
    const many = Array.from({ length: 17 }, () => ({ kind: 'lead' as const }));
    expect(channelsOf(many, false).slice(14)).toEqual([15, 16, 1]);
    expect(channelsOf(many, true).slice(8)).toEqual([9, 11, 12, 13, 14, 15, 16, 1, 2]);
  });
});

describe('keys', () => {
  it('puts each drum of a kit on its General MIDI key, and slices up from C1', () => {
    const p = plainProject();
    const added = (what: Parameters<typeof addTrack>[1]) => { addTrack(p, what); return p.tracks.at(-1)!; };
    expect([p.tracks[KICK], p.tracks[SNARE], p.tracks[2]].map((t) => drumKey(t, 0))).toEqual([36, 38, 42]);
    expect((['clap', 'rim', 'tom', 'conga'] as const).map((w) => drumKey(added(w), 0))).toEqual([39, 37, 45, 63]);
    expect((['open', 'ride', 'crash', 'cowbell', 'shaker'] as const).map((w) => drumKey(added(w), 0))).toEqual([46, 51, 49, 56, 70]);
    const sampler = { ...added('sampler'), slices: 8 };
    expect([drumKey(sampler, 3), drumKey(sampler, 20)]).toEqual([39, 43]);
  });

  it('sounds a bass one note at a time, a chord all at once, tuned as here', () => {
    const p = plainProject();
    expect(keysOf(p.tracks[BASS], [36, 40], 12)).toEqual([48]);
    expect(keysOf(p.tracks[CHORD], [60, 64, 67])).toEqual([60, 64, 67]);
  });
});

describe('Groove plays into Live', () => {
  it('is off until asked, and needs a Groove Link that can play', () => {
    const t = setup();
    t.out.sync();
    expect(t.out.active).toBe(false);
    expect(t.engine.sink).toBeNull();
    t.out.set({ on: true });
    expect(t.out.active).toBe(true);
    expect(t.engine.sink).toBe(t.out);
    t.link.midi = null;
    t.out.sync();
    expect(t.engine.sink).toBeNull();
  });

  it('silences Groove while the notes go out, says so once, and brings it back when the link drops', () => {
    const t = setup();
    const said = vi.fn();
    t.out.onSilent = said;
    t.out.set({ on: true });
    t.out.sync();
    expect(t.engine.setSilent).toHaveBeenLastCalledWith(true);
    expect(said).toHaveBeenCalledTimes(1);
    t.link.status = 'off';
    t.out.sync();
    expect(t.engine.setSilent).toHaveBeenLastCalledWith(false);
    expect(t.link.quiet).toHaveBeenCalled();
    t.link.status = 'on';
    t.out.set({ silent: false });
    expect(t.engine.setSilent).toHaveBeenLastCalledWith(false);
    expect(said).toHaveBeenCalledTimes(1);
  });

  it('sends each note when it is heard here, less the shift and what is sent early', () => {
    const t = setup();
    t.out.set({ on: true });
    t.out.note({ track: KICK, notes: [], vel: 1, time: 2, len: 0.125 });
    expect(t.link.play).toHaveBeenLastCalledWith(0, 36, 127, 2000, 125);
    t.link.shift = 10;
    t.out.set({ early: 20, drums: true });
    t.out.note({ track: SNARE, notes: [], vel: 0.5, time: 2, len: 0.125 });
    expect(t.link.play).toHaveBeenLastCalledWith(9, 38, 64, 1970, 125);
  });

  it('steadies the audio clock’s blocks, and starts afresh after a jump', () => {
    const t = setup();
    let late = 8;
    t.engine.audioToPerf = (time: number) => time * 1000 + late;
    t.out.set({ on: true });
    const at = (time: number) => { t.out.note({ track: KICK, notes: [], vel: 1, time, len: 0.1 }); return t.link.play.mock.calls.at(-1)![3] as number; };
    expect(at(1)).toBe(1008);
    late = 2;
    expect(at(2)).toBe(2002);
    late = 9;
    expect(at(3)).toBe(3002);
    late = 500;
    expect(at(4)).toBe(4500);
  });

  it('plays a held note at once and lets it go when asked', () => {
    const t = setup();
    t.out.set({ on: true });
    const end = t.out.note({ track: CHORD, notes: [60, 64], vel: 1, time: null, len: null })!;
    expect(t.link.play.mock.calls).toEqual([[5, 60, 127, 500, null], [5, 64, 127, 500, null]]);
    end();
    expect(t.link.release.mock.calls).toEqual([[5, 60, 500], [5, 64, 500]]);
  });

  it('keeps the settings in this browser, and refuses nonsense in them', () => {
    const t = setup();
    t.out.set({ on: true, drums: true, early: 500 });
    expect(setup(t.storage).out.settings).toEqual({ on: true, silent: true, drums: true, early: 100 });
    t.storage.setItem('groove.tolive', '{nonsense');
    expect(setup(t.storage).out.settings).toEqual({ on: false, silent: true, drums: false, early: 0 });
  });
});
