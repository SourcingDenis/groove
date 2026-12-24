import { describe, expect, it, vi } from 'vitest';
import { heardBeside, moments, whatChanged } from '../src/history';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const last = (s: Store) => { const { list, now } = s.versions(); return whatChanged(list[now - 1].project, list[now].project); };
const momentsOf = (s: Store) => { const v = s.versions(); return moments(v.list, v.now); };

describe('what a version changed', () => {
  it('names the kind of edit and the tracks', () => {
    const s = new Store(plainProject());
    s.toggleStep(3, 1);
    expect(last(s)).toEqual({ kind: 'notes', tracks: [3] });
    s.setBpm(140);
    expect(last(s)).toEqual({ kind: 'tempo', tracks: [] });
    s.setKey({ root: 5, scale: 'minor' });
    expect(last(s).kind).toBe('key');
    s.addTrack('lead');
    expect(last(s).kind).toBe('tracks');
    s.arrFromScenes([0]);
    expect(last(s).kind).toBe('song');
  });
  it('does not take a mute for an edit of the mix', () => {
    const s = new Store(plainProject());
    s.toggleMute(2);
    s.toggleStep(0, 1);
    expect(last(s)).toEqual({ kind: 'notes', tracks: [0] });
  });
});

describe('moments', () => {
  it('joins edits of one kind on one track, unless there was a pause', () => {
    vi.useFakeTimers();
    try {
      const s = new Store(plainProject());
      for (const step of [1, 2, 3]) { s.toggleStep(3, step); vi.advanceTimersByTime(2000); }
      s.toggleStep(0, 1);
      vi.advanceTimersByTime(60_000);
      s.toggleStep(0, 2);
      const m = momentsOf(s);
      expect(m.map((x) => x.change?.tracks[0] ?? null)).toEqual([0, 0, 3, null]);
      expect(m.map((x) => x.now)).toEqual([true, false, false, false]);
      expect(m[2].project.patterns[0].steps[3].slice(1, 4).every((x) => x.on)).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it('keeps the version on screen apart, with what was undone after it', () => {
    const s = new Store(plainProject());
    s.toggleStep(3, 1);
    s.toggleStep(3, 2);
    s.undo();
    const m = momentsOf(s);
    expect(m.map((x) => x.now)).toEqual([false, true, false]);
    expect(m[1].project).toBe(s.get());
  });
});

describe('going back', () => {
  it('is an edit of its own that undo takes back', () => {
    const s = new Store(plainProject());
    const bpm = s.get().bpm;
    const first = s.get();
    s.setBpm(150);
    s.toggleStep(3, 1);
    s.selectPattern(2);
    const before = s.get();
    s.restore(first);
    expect(s.get().bpm).toBe(bpm);
    expect(s.get().current).toBe(2);
    s.undo();
    expect(s.get()).toBe(before);
  });
  it('has nothing to list in a project just opened', () => {
    const s = new Store(plainProject());
    s.setBpm(150);
    s.replace(plainProject());
    expect(momentsOf(s)).toMatchObject([{ now: true, change: null, at: 0 }]);
  });
});

describe('an earlier version beside the beat', () => {
  it('keeps the scene and the mutes of now', () => {
    const s = new Store(plainProject());
    const past = s.get();
    s.setBpm(150);
    s.toggleMute(1);
    s.selectPattern(3);
    const h = heardBeside(past, s.get())!;
    expect([h.bpm, h.current, h.tracks[1].muted]).toEqual([past.bpm, 3, true]);
  });
  it('has the tracks added since, silent, so that the sound need not be rebuilt', () => {
    const s = new Store(plainProject());
    const past = s.get();
    s.addTrack('lead');
    const n = past.tracks.length;
    const h = heardBeside(past, s.get())!;
    expect(h.tracks.map((t) => t.kind)).toEqual(s.get().tracks.map((t) => t.kind));
    expect(h.tracks[n].muted).toBe(true);
    for (const pt of h.patterns) expect([pt.steps.length, pt.trackLen.length, pt.has.length, pt.has[n]]).toEqual([n + 1, n + 1, n + 1, false]);
  });
  it('cannot be heard when a track was removed or moved', () => {
    const s = new Store(plainProject());
    const past = s.get();
    s.moveTrack(0, 3);
    expect(heardBeside(past, s.get())).toBeNull();
    s.undo();
    s.removeTrack(0);
    expect(heardBeside(past, s.get())).toBeNull();
  });
});
