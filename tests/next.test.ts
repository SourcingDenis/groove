import { describe, expect, it } from 'vitest';
import { arrBars, blocksAt } from '../src/arrangement';
import { defaultProject, emptyStep, hit, type Project, type TrackKind } from '../src/model';
import { mainScene, makeSong, nextOn, nextStep, pastSteps, setNextOn, setPastSteps, type StepId } from '../src/next';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const at = (p: Project, kind: TrackKind) => p.tracks.findIndex((t) => t.kind === kind);
/** The project with only these instruments playing, all in the first scene. */
function having(...kinds: TrackKind[]): Project {
  const p = plainProject();
  p.patterns.forEach((pt, s) => p.tracks.forEach((t, i) => {
    pt.has[i] = s === 0 && kinds.includes(t.kind);
    pt.steps[i] = pt.steps[i].map((_, k) => (pt.has[i] && k % 4 === 0 ? hit([48]) : emptyStep()));
  }));
  return p;
}
const FULL: TrackKind[] = ['kick', 'snare', 'hat', 'bass', 'chord', 'lead'];
const box = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('what next', () => {
  it('goes through the parts, one at a time', () => {
    expect(nextStep(having())?.id).toBe('beat');
    expect(nextStep(having('kick'))?.id).toBe('bass');
    expect(nextStep(having('kick', 'bass'))?.id).toBe('chords');
    expect(nextStep(having('kick', 'bass', 'chord'))?.id).toBe('melody');
    expect(nextStep(having('kick', 'bass', 'chord', 'bell'))?.id).toBe('song');
    expect(nextStep(defaultProject())?.id).toBe('melody');
  });

  it('takes a recording for the tune', () => {
    expect(nextStep(having('kick', 'bass', 'sampler'))?.id).toBe('song');
  });

  it('counts a part that plays in any scene, and writes in the fullest one', () => {
    const p = having('kick', 'bass');
    p.patterns[2].steps[at(p, 'chord')][0] = hit([60]);
    p.patterns[2].has[at(p, 'chord')] = true;
    p.current = 2;
    expect(mainScene(p)).toBe(0);
    expect(nextStep(p)).toEqual({ id: 'melody', role: 'lead', scene: 0 });
  });

  it('asks for an instrument the project does not have', () => {
    const s = new Store(having('kick'));
    s.removeTrack(at(s.get(), 'bass'));
    expect(nextStep(s.get())?.id).toBe('bass');
  });

  it('leaves out what was turned down, and ends', () => {
    const p = having('kick');
    const past: StepId[] = [];
    for (let s = nextStep(p, past); s; s = nextStep(p, past)) past.push(s.id);
    expect(past).toEqual(['bass', 'chords', 'melody', 'song', 'mix', 'share']);
    // with no notes at all there is nothing to lay out, mix or send
    expect(nextStep(having(), ['beat', 'bass', 'chords', 'melody'])).toBeNull();
  });

  it('makes a song of one loop, with a copy to change to, in one undo step', () => {
    for (const bpm of [80, 125]) {
      const s = new Store({ ...having(...FULL), bpm });
      expect(makeSong(s, 1, (l) => `~${l}`)).toBe(true);
      expect(new Set(s.get().arr.map((b) => b.scene)).size).toBe(2);
      expect(s.get().marks!.every((m) => m.label.startsWith('~'))).toBe(true);
      expect(s.get().mode).toBe('arrangement');
      expect(nextStep(s.get())?.id).toBe('mix');
      s.undo();
      expect(s.get().arr).toEqual([]);
      expect(nextStep(s.get())?.id).toBe('song');
    }
  });

  it('makes a song of the clips there are, and leaves them alone', () => {
    const p = having(...FULL);
    p.patterns[1] = structuredClone(p.patterns[0]);
    const before = JSON.stringify(p.patterns);
    const s = new Store(p);
    expect(makeSong(s, 1)).toBe(true);
    expect(JSON.stringify(s.get().patterns)).toBe(before);
    expect(new Set(s.get().arr.map((b) => b.scene))).toEqual(new Set([0, 1]));
    expect(makeSong(new Store(having()), 1)).toBe(false);
  });

  it('hears a song that is short, and one that never changes', () => {
    const p = having(...FULL);
    const lay = (bars: number) => p.tracks.flatMap((_, track) => (p.patterns[0].has[track] ? [{ track, scene: 0, start: 0, bars }] : []));
    p.arr = lay(8);
    expect(nextStep(p)?.id).toBe('longer');
    p.arr = lay(32);
    const step = nextStep(p);
    expect(step).toEqual({ id: 'break', bar: 15 });
    const s = new Store(p);
    expect(s.arrOneOff(15, 'drums')).toBe(true);
    expect(blocksAt(s.get().arr, 15).length).toBeGreaterThan(0);
    expect(arrBars(s.get().arr)).toBe(32);
    expect(nextStep(s.get())?.id).toBe('mix');
  });

  it('does not offer a break that would be silence, or of no drums', () => {
    for (const kinds of [['kick'], ['bass', 'lead']] as TrackKind[][]) {
      const p = having(...kinds);
      p.arr = p.tracks.flatMap((_, track) => (p.patterns[0].has[track] ? [{ track, scene: 0, start: 0, bars: 64 }] : []));
      expect(nextStep(p, ['beat', 'bass', 'chords', 'melody'])?.id).toBe('mix');
    }
  });
});

describe('what the bar remembers', () => {
  it('keeps the answers by project, and whether it was closed', () => {
    const b = box();
    expect(nextOn(b)).toBe(true);
    setPastSteps(b, 'a', ['bass']);
    setNextOn(b, false);
    expect(pastSteps(b, 'a')).toEqual(['bass']);
    expect(pastSteps(b, 'b')).toEqual([]);
    expect(nextOn(b)).toBe(false);
    for (let i = 0; i < 60; i++) setPastSteps(b, `p${i}`, ['mix']);
    expect(pastSteps(b, 'a')).toEqual([]);
    expect(pastSteps(b, 'p59')).toEqual(['mix']);
  });
  it('lives without storage, or with a broken one', () => {
    expect(nextOn(null)).toBe(true);
    expect(pastSteps({ getItem: () => '{"past":[1,null]}', setItem: () => {} }, 'a')).toEqual([]);
    expect(pastSteps({ getItem: () => { throw new Error('no'); }, setItem: () => {} }, 'a')).toEqual([]);
  });
});
