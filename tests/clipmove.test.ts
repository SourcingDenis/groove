import { describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';
import { feel, forClips, readDraw, readFeel } from '../src/ui/feel.svelte';

/** Track 3 is the bass, 4 the lead, 0 the kick, 7 the sampler. */
function withBass() {
  const s = new Store(plainProject());
  for (const pt of s.get().patterns) s.deleteClips(s.get().tracks.map((_, i) => i), s.get().patterns.indexOf(pt));
  s.selectPattern(0);
  s.setStepNotes(3, 0, [40]);
  s.setTrackLen(3, 12);
  s.setFollow(3, 0, { action: 'next', bars: 2, chance: 1 });
  return s;
}

describe('moving and copying clips', () => {
  it('a move takes everything along, empties the slot and is one undo step', () => {
    const s = withBass();
    const before = s.get();
    expect(s.putClips([{ clip: s.takeClip(3, 0)!, track: 3, scene: 2 }], [{ track: 3, scene: 0 }])).toBe(true);
    const [a, , c] = s.get().patterns;
    expect(a.has[3]).toBe(false);
    expect(a.steps[3].some((x) => x.on)).toBe(false);
    expect(c.steps[3][0].notes).toEqual([40]);
    expect(c.trackLen[3]).toBe(12);
    expect(c.follow?.[3]?.bars).toBe(2);
    s.undo();
    expect(s.get()).toEqual(before);
  });

  it('a long clip makes the scene longer, and the others keep their length', () => {
    const s = withBass();
    s.setClipLen([3], 0, 64);
    s.createClips([0], 1);
    const kick = s.get().patterns[1].trackLen[0];
    s.putClips([{ clip: s.takeClip(3, 0)!, track: 3, scene: 1 }]);
    const pt = s.get().patterns[1];
    expect(pt.length).toBe(64);
    expect(pt.steps.every((r) => r.length >= 64)).toBe(true);
    expect(pt.trackLen[3]).toBe(64);
    expect(pt.trackLen[0]).toBe(kick);
  });

  it('notes go to another melodic track, not to a drum or a sampler', () => {
    const s = withBass();
    const clip = s.takeClip(3, 0)!;
    expect(s.putClips([{ clip, track: 4, scene: 0 }])).toBe(true);
    const now = s.get();
    expect(s.putClips([{ clip, track: 0, scene: 0 }])).toBe(false);
    expect(s.putClips([{ clip, track: 7, scene: 0 }])).toBe(false);
    expect(s.get()).toBe(now);
  });

  it('what plays becomes the next empty scene', () => {
    const s = withBass();
    s.createClips([0], 1);
    const none = s.get().tracks.map(() => null) as (number | null)[];
    expect(s.captureScene(none)).toBe(-1);
    const playing = none.map((_, t) => (t === 3 ? 0 : t === 0 ? 1 : null));
    expect(s.captureScene(playing)).toBe(2);
    expect(s.get().patterns[2].has.flatMap((h, i) => (h ? [i] : []))).toEqual([0, 3]);
  });

  it('a sketch session loses nothing: no move, no paste over a clip', () => {
    const s = withBass();
    const clip = s.takeClip(3, 0)!;
    s.sketchUntil = Date.now() + 60_000;
    expect(s.putClips([{ clip, track: 3, scene: 1 }], [{ track: 3, scene: 0 }])).toBe(false);
    expect(s.putClips([{ clip, track: 3, scene: 0 }])).toBe(false);
    expect(s.putClips([{ clip, track: 3, scene: 1 }])).toBe(true);
  });
});

describe('mouse and keys', () => {
  const store = (v: Record<string, string>) => ({ getItem: (k: string) => v[k] ?? null });
  it('starts as Groove, with a pencil; Live starts without one', () => {
    expect(readFeel(null)).toBeNull();
    expect(readDraw(store({}))).toBe(true);
    expect(readDraw(store({ 'groove.feel': 'live' }))).toBe(false);
    expect(readDraw(store({ 'groove.feel': 'live', 'groove.draw': 'on' }))).toBe(true);
  });
  it('the keys go to what was touched last, but copied notes can be pasted into the clip just clicked', () => {
    const k = (code: string, ctrlKey = false) => ({ code, ctrlKey, metaKey: false });
    feel.pane = 'editor';
    expect(forClips(k('Delete'))).toBe(false);
    feel.pane = 'clips';
    expect(forClips(k('Delete'))).toBe(true);
    expect(forClips(k('KeyA', true))).toBe(false);
    feel.copied = 'notes';
    expect(forClips(k('KeyV', true))).toBe(false);
    feel.copied = 'clips';
    expect(forClips(k('KeyV', true))).toBe(true);
    feel.pane = 'editor';
  });
});
