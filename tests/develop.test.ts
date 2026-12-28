import { describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';
import { guessKey, inScale } from '../src/notes';
import { plainProject } from './fixtures';

const ons = (r: { on: boolean }[], n = r.length) => r.slice(0, n).flatMap((s, i) => (s.on ? [i] : []));

describe('store: developing material', () => {
  it('transforms a clip in one undo step; augment grows the scene', () => {
    const s = new Store(plainProject());
    s.transformClip(3, 0, 'augment');
    const pt = s.get().patterns[0];
    expect(pt.length).toBe(32);
    expect(pt.trackLen[3]).toBe(32);
    expect(ons(pt.steps[3], 32)).toEqual([0, 12, 20]);
    expect(pt.steps.every((r) => r.length >= 32)).toBe(true);
    s.undo();
    expect(s.get().patterns[0].length).toBe(16);
    expect(ons(s.get().patterns[0].steps[3])).toEqual([0, 6, 10]);
  });

  it('does nothing on an empty slot', () => {
    const s = new Store(plainProject());
    s.transformClip(4, 0, 'invert');
    expect(s.canUndo).toBe(false);
  });

  it('writes variations into the empty scenes below, one undo step', () => {
    const s = new Store(plainProject());
    const to = s.variationsBelow(3, 0, 'clones', 4, 42).map((x) => x.scene);
    expect(to).toEqual([1, 2, 3, 4]);
    const p = s.get();
    for (const i of to) {
      expect(p.patterns[i].has[3]).toBe(true);
      expect(JSON.stringify(p.patterns[i].steps[3])).not.toBe(JSON.stringify(p.patterns[0].steps[3]));
      expect(p.patterns[i].has[0]).toBe(false);
    }
    // the same seed gives the same variations
    const t = new Store(plainProject());
    t.variationsBelow(3, 0, 'clones', 4, 42);
    expect(JSON.stringify(t.get().patterns[2].steps[3])).toBe(JSON.stringify(p.patterns[2].steps[3]));
    s.undo();
    expect(s.get().patterns[1].has[3]).toBe(false);
    // skips filled slots
    s.duplicateClip(3, 0);
    expect(s.variationsBelow(3, 0, 'chain', 2, 1).map((x) => x.scene)).toEqual([2, 3]);
  });

  it('variations keep to the key heard in the scene when none is set', () => {
    const p = plainProject();
    for (const i of [0, 6, 10]) p.patterns[0].steps[3][i].notes = [33]; // A under Am and F
    expect(p.key.scale).toBe('chromatic');
    expect(guessKey([33, 33, 57, 60, 64, 53, 57, 60], p.key)).toEqual({ root: 9, scale: 'minor' });
    for (const track of [3, 5]) for (let seed = 1; seed <= 30; seed++) {
      const s = new Store(structuredClone(p));
      for (const { scene: to } of s.variationsBelow(track, 0, 'clones', 4, seed)) {
        for (const st of s.get().patterns[to].steps[track]) if (st.on) for (const m of st.notes) expect(inScale(m, { root: 9, scale: 'minor' })).toBe(true);
      }
    }
  });

  it('kick + bass, linear drums and split line are one step each', () => {
    const s = new Store(plainProject());
    s.kickBass(0, 0, 3, 'duck');
    expect(ons(s.get().patterns[0].steps[3])).toEqual([6, 10]);
    s.linearDrums(0, [0, 1, 2], false);
    const pt = s.get().patterns[0];
    for (let i = 0; i < 16; i++) expect([0, 1, 2].filter((t) => pt.steps[t][i].on).length).toBeLessThanOrEqual(1);
    s.splitLine(0, 5, 6, 'alternate');
    expect(ons(s.get().patterns[0].steps[5])).toEqual([0]);
    expect(ons(s.get().patterns[0].steps[6])).toEqual([8]);
    expect(s.get().patterns[0].has[6]).toBe(true);
    s.undo(); s.undo(); s.undo();
    expect(ons(s.get().patterns[0].steps[3])).toEqual([0, 6, 10]);
  });
});

describe('store: finishing', () => {
  const withArr = () => {
    const s = new Store(plainProject());
    s.arrFillAll(0, 8);
    return s;
  };
  it('loop ending copies the last bar into an empty scene and repeats it', () => {
    const s = withArr();
    expect(s.arrEnding('loop', 4)).toBe(8);
    const p = s.get();
    const scene = p.arr.find((b) => b.start === 8)!.scene;
    expect(scene).toBe(1);
    expect(p.patterns[1].name).toBe('Ending');
    expect(p.arr.filter((b) => b.start === 8).map((b) => b.track)).toEqual([0, 1, 2, 3, 5]);
    expect(p.arr.every((b) => b.start !== 8 || b.bars === 4)).toBe(true);
    expect(ons(p.patterns[1].steps[3])).toEqual([0, 6, 10]);
    s.undo();
    expect(s.get().arr.length).toBe(5);
  });
  it('strip-down: the top line leaves first, the kick last', () => {
    const s = withArr();
    s.arrEnding('strip');
    const end = s.get().arr.filter((b) => b.start === 8);
    const by = Object.fromEntries(end.map((b) => [b.track, b.bars]));
    expect(by[0]).toBe(5); // kick plays longest
    expect(by[5]).toBe(1); // chord leaves first
  });
  it('stop ending is one bar with one downbeat hit per track', () => {
    const s = withArr();
    s.arrEnding('stop');
    const p = s.get();
    expect(p.arr.filter((b) => b.start === 8).every((b) => b.bars === 1)).toBe(true);
    expect(ons(p.patterns[1].steps[3])).toEqual([0]);
    expect(p.patterns[1].steps[3][0].len).toBe(16);
    expect(ons(p.patterns[1].steps[1])).toEqual([0]); // the snare's first hit (step 4) moved to the downbeat
  });
  it('endings need an arrangement', () => {
    expect(new Store(plainProject()).arrEnding('loop')).toBe('empty');
  });
  it('one-off events touch one bar only', () => {
    const s = withArr();
    expect(s.arrOneOff(3, 'drums')).toBe(true);
    const p = s.get();
    for (const t of [0, 1, 2]) expect(p.arr.some((b) => b.track === t && b.start <= 3 && b.start + b.bars > 3)).toBe(false);
    expect(p.arr.some((b) => b.track === 3 && b.start <= 3 && b.start + b.bars > 3)).toBe(true);
    s.arrOneOff(5, 'vary', 3);
    const q = s.get();
    expect(q.arr.filter((b) => b.start === 5 && b.bars === 1).length).toBe(5);
    expect(q.patterns[1].has.filter(Boolean).length).toBe(5);
    expect(s.arrOneOff(20, 'silence')).toBe(false);
  });
  it('a sketch session refuses deletes and says so; edits still work', () => {
    const s = new Store(plainProject());
    let told = 0;
    s.onBlocked = () => told++;
    s.sketchUntil = Date.now() + 60_000;
    s.deleteClip(0, 0);
    s.clearPattern();
    s.removeTrack(7);
    expect(s.get().patterns[0].has[0]).toBe(true);
    expect(s.get().tracks.length).toBe(8);
    expect(told).toBe(3);
    expect(s.blockedOn?.stamp).toBe(s.undoStamp); // an "X deleted · Undo" notice stays away
    s.toggleStep(0, 1);
    expect(s.blockedOn).toBe(null);
    expect(s.canUndo).toBe(true);
    s.sketchUntil = Date.now() - 1;
    s.deleteClip(0, 0);
    expect(s.get().patterns[0].has[0]).toBe(false);
  });
  it('freezeClip adds a sampler track playing one slice per bar and mutes the source', () => {
    const s = new Store(plainProject());
    s.setClipLen([3], 0, 32);
    const t = s.freezeClip(3, 0, 'abc', 'Bass audio', 2);
    const p = s.get();
    expect(t).toBe(8);
    expect(p.tracks[8]).toMatchObject({ kind: 'sampler', sample: 'abc', slices: 2, name: 'Bass audio', vol: 0 });
    expect(p.tracks[3].muted).toBe(true);
    expect(ons(p.patterns[0].steps[8])).toEqual([0, 16]);
    expect(p.patterns[0].steps[8][16].notes).toEqual([1]);
    s.undo();
    expect(s.get().tracks.length).toBe(8);
    expect(s.get().tracks[3].muted).toBe(false);
  });
});
