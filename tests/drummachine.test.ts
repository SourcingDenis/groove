import { describe, expect, it } from 'vitest';
import { BAR_IDS, beatOf, DRUM_MACHINE_STYLES, LANES, lanesOf, lockLane, newMachine, rollAll, rollBar, rollLane, scenesFor, tapStep, writesOf, type Machine } from '../src/lab/drummachine';
import { defaultProject, emptyPattern } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const seq = (n: number) => () => (n = (n * 7919 + 13) % 1_000_000);
const machines = (over: Partial<Machine> = {}) => DRUM_MACHINE_STYLES.flatMap((s) => [1, 2, 3, 4, 5].map((k) => ({ ...newMachine(s.id, seq(k)), ...over })));
const steps = (h: { step: number }[]) => h.map((x) => x.step);

describe('drum machine: bars', () => {
  it('every style has 16 steps on each lane', () => {
    for (const s of DRUM_MACHINE_STYLES) for (const l of LANES) expect(s.lanes[l], `${s.id} ${l}`).toMatch(/^[.1-9]{16}$/);
  });
  it('hits are in the bar, in order, one per step, at sane levels', () => {
    for (const over of [{}, { density: 1, rolls: 1, vary: 1, accent: 1 }, { density: 0, vary: 0, accent: 0 }]) for (const m of machines(over)) for (const b of BAR_IDS) {
      const beat = beatOf(m, b);
      for (const l of LANES) {
        const at = steps(beat[l]);
        expect(new Set(at).size, `${m.style} ${b} ${l}`).toBe(at.length);
        expect([...at].sort((x, y) => x - y)).toEqual(at);
        for (const h of beat[l]) { expect(h.step).toBeGreaterThanOrEqual(0); expect(h.step).toBeLessThan(16); expect(h.vel).toBeGreaterThan(0.1); expect(h.vel).toBeLessThanOrEqual(1); expect(h.ratchet ?? 1).toBeLessThanOrEqual(4); }
      }
    }
  });
  it('is the same for the same seeds', () => {
    for (const m of machines()) for (const b of BAR_IDS) expect(beatOf(m, b)).toEqual(beatOf(m, b));
  });
  it('density only adds hits, and the frame of the style is always there', () => {
    for (const m of machines()) {
      let last: number[][] | null = null;
      for (const density of [0, 0.25, 0.5, 0.75, 1]) {
        const now = LANES.map((l) => steps(beatOf({ ...m, density }, 'A')[l]));
        last?.forEach((h, i) => h.forEach((s) => expect(now[i]).toContain(s)));
        last = now;
      }
      const frame = [...DRUM_MACHINE_STYLES.find((s) => s.id === m.style)!.lanes.kick].flatMap((c, i) => (c === '9' ? [i] : []));
      expect(steps(beatOf({ ...m, density: 0 }, 'A').kick)).toEqual(frame);
    }
  });
  it('accent moves loud and quiet apart', () => {
    const spread = (m: Machine) => { const v = beatOf(m, 'A').closed.map((h) => h.vel); return Math.max(...v) - Math.min(...v); };
    // (a lane with off-beat hats only has nothing quiet in it)
    for (const m of machines({ density: 1 }).filter((x) => x.style !== 'minimal')) expect(spread({ ...m, accent: 1 })).toBeGreaterThan(spread({ ...m, accent: 0 }));
  });
});

describe('drum machine: variations', () => {
  it('each differs from the groove where it should and nowhere else', () => {
    for (const m of machines()) {
      const [a, b, c, d, f] = BAR_IDS.map((x) => beatOf(m, x));
      expect(b.closed, m.style).not.toEqual(a.closed);
      expect(b.kick).toEqual(a.kick);
      expect(b.snare).toEqual(a.snare);
      expect(c.closed).toEqual(a.closed);
      expect([c.kick, c.snare]).not.toEqual([a.kick, a.snare]);
      expect(d.kick.length).toBeLessThan(a.kick.length);
      expect(steps(f.kick).filter((s) => s < 8)).toEqual(steps(a.kick).filter((s) => s < 8));
      expect([...f.snare, ...f.tom].filter((h) => h.step >= 8).length).toBeGreaterThan(1);
    }
  });
});

describe('drum machine: by hand', () => {
  const m = newMachine('house', seq(9));
  it('a tap goes loud, quiet, off, and fixes the lane', () => {
    const free = Array.from({ length: 16 }, (_, i) => i).find((i) => !beatOf(m, 'A').snare.some((h) => h.step === i))!;
    const vel = (x: Machine, bar: 'A' | 'B' = 'A') => beatOf(x, bar).snare.find((h) => h.step === free)?.vel;
    const one = tapStep(m, 'A', 'snare', free);
    expect(vel(one)).toBe(0.95);
    const two = tapStep(one, 'A', 'snare', free);
    expect(vel(two)).toBe(0.4);
    expect(vel(tapStep(two, 'A', 'snare', free))).toBeUndefined();
    // what is set in the groove is in its variations; what is set in a variation is only there
    expect(vel(one, 'B')).toBe(0.95);
    expect(vel(tapStep(m, 'B', 'snare', free))).toBeUndefined();
    expect(vel(tapStep(m, 'B', 'snare', free), 'B')).toBe(0.95);
  });
  it('a locked lane stays through a roll of everything, an open one changes', () => {
    const locked = lockLane(m, 'closed');
    const rolled = rollAll(locked, seq(77));
    expect(beatOf(rolled, 'A').closed).toEqual(beatOf(m, 'A').closed);
    expect(LANES.some((l) => l !== 'closed' && JSON.stringify(beatOf(rolled, 'A')[l]) !== JSON.stringify(beatOf(m, 'A')[l]))).toBe(true);
    expect(lockLane(locked, 'closed').fixed.closed).toBeUndefined();
  });
  it('one lane or one variation rolls alone', () => {
    const l = rollLane({ ...m, density: 0.8 }, 'closed', 4321);
    for (const x of LANES.filter((y) => y !== 'closed')) expect(beatOf(l, 'A')[x]).toEqual(beatOf({ ...m, density: 0.8 }, 'A')[x]);
    const v = rollBar(m, 'F', seq(5));
    expect(beatOf(v, 'A')).toEqual(beatOf(m, 'A'));
    expect(beatOf(v, 'F')).not.toEqual(beatOf(m, 'F'));
  });
  it('a drum turned to 0 is out of every bar', () => {
    for (const l of LANES) { const q = { ...m, amount: { ...m.amount, [l]: 0 } }; for (const b of BAR_IDS) expect(beatOf(q, b)[l], `${l} ${b}`).toEqual([]); }
  });
});

describe('drum machine: writing', () => {
  it('the chain lands on the kit of the project, bar after bar', () => {
    const p = defaultProject();
    const m = { ...newMachine('techno', seq(3)), chain: ['A', 'A', 'B', 'F'] as Machine['chain'] };
    const w = writesOf(p, m);
    const kick = w.find((x) => p.tracks[x.track].kind === 'kick')!;
    expect(steps(kick.hits).filter((s) => s < 16)).toEqual(steps(beatOf(m, 'A').kick));
    expect(steps(kick.hits).filter((s) => s >= 32 && s < 48).map((s) => s - 32)).toEqual(steps(beatOf(m, 'B').kick));
    expect(Math.max(...w.flatMap((x) => steps(x.hits)))).toBeLessThan(64);
    expect(new Set(w.map((x) => x.track)).size).toBe(w.length);
  });
  it('drums the project lacks are left out', () => {
    const p = plainProject();
    expect(lanesOf(p)).toEqual(['kick', 'snare', 'closed']);
    expect(writesOf(p, newMachine('jack', seq(1))).length).toBe(3);
  });
  it('variations go to free scenes as one undo step, never over notes', () => {
    const p = defaultProject();
    p.patterns = p.patterns.map((x) => emptyPattern(x.name, p.tracks.length));
    const s = new Store(p);
    const m = newMachine('techno', seq(3));
    s.setPhrase(1, 1, writesOf(p, m, ['A']));
    const tracks = writesOf(p, m).map((w) => w.track);
    const to = scenesFor(s.get(), tracks, 0, 3)!;
    expect(to).toEqual([0, 2, 3]);
    const before = s.get();
    s.setPhrases(to.map((scene, i) => ({ scene, bars: 1, writes: writesOf(p, m, [BAR_IDS[i]]) })));
    for (const t of tracks) expect(s.get().patterns[1].steps[t]).toEqual(before.patterns[1].steps[t]);
    expect(to.every((x) => s.get().patterns[x].has[tracks[0]])).toBe(true);
    s.undo();
    expect(s.get().patterns[0].has[tracks[0]]).toBe(false);
    expect(s.get().patterns[3].has[tracks[0]]).toBe(false);
    expect(scenesFor(s.get(), tracks, 0, 99)).toBeNull();
  });
});
