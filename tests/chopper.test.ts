import { describe, expect, it } from 'vitest';
import { bankOf, carryBank, CHOP_FX, chopSet, clampChop, MAX_CROP, MIN_CROP, PADS, renderChop, weave } from '../src/lab/chopper';
import { defaultProject } from '../src/model';
import { sliceAt } from '../src/slices';
import { Store } from '../src/store/store';
import { wordSong } from '../src/lab/wordtrack';
import { UK } from '../src/lang/uk';

const SR = 44100;
/** a voice-like second: a hum that glides, with silence on both sides */
const voice = Float32Array.from({ length: SR }, (_, i) => {
  const t = i / SR;
  if (t < 0.2 || t > 0.8) return 0;
  let v = 0;
  for (let h = 1; h < 12; h++) v += Math.sin(2 * Math.PI * h * (130 - 20 * t) * t) / h;
  return v * 0.25 * Math.min(1, (t - 0.2) / 0.01, (0.8 - t) / 0.05);
});
const SPAN: [number, number] = [0.2, 0.8];
const loudest = (x: Float32Array) => {
  let best = 0;
  const w = Math.round(0.03 * SR);
  for (let a = 0; a < x.length; a += w >> 1) { let s = 0; for (let i = a; i < Math.min(x.length, a + w); i++) s += x[i] * x[i]; best = Math.max(best, s / w); }
  return Math.sqrt(best);
};
const crossings = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i] * x[i - 1] < 0) n++; return n / (x.length / SR); };

describe('sixteen chops', () => {
  it('come from the part that sounds, and are repeatable', () => {
    const a = chopSet(voice, SR, SPAN, 5);
    expect(a).toHaveLength(PADS);
    for (const c of a) {
      expect(c.from).toBeGreaterThanOrEqual(0.2 - 1e-6);
      expect(c.to).toBeLessThanOrEqual(0.8 + 1e-6);
      expect(c.to - c.from).toBeGreaterThanOrEqual(MIN_CROP - 1e-6);
    }
    expect(chopSet(voice, SR, SPAN, 5)).toEqual(a);
    expect(chopSet(voice, SR, SPAN, 6)).not.toEqual(a);
    expect(new Set(a.map((c) => c.fx)).size).toBe(CHOP_FX.length);
  });
  it('leaves the kept ones alone', () => {
    const a = chopSet(voice, SR, SPAN, 5);
    const b = chopSet(voice, SR, SPAN, 9, a.map((c, i) => (i === 3 ? c : null)));
    expect(b[3]).toBe(a[3]);
    expect(b[4]).not.toEqual(a[4]);
  });
  it('sound: none is silent, broken, too loud or much quieter than the rest, whatever is chopped', () => {
    const click = new Float32Array(4000); click[100] = 0.9; click[101] = -0.5;
    for (const [x, span] of [[voice, SPAN], [click, [0, 1]]] as [Float32Array, [number, number]][])
      for (const fx of CHOP_FX) for (const pitch of [-12, 0, 12]) {
        const s = renderChop(x, SR, { from: span[0] + 0.02, to: span[0] + 0.2, fx: fx.id, pitch });
        const top = s.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
        expect(s.every(Number.isFinite), fx.id).toBe(true);
        expect(top, fx.id).toBeLessThanOrEqual(1);
        expect(s.length / SR, fx.id).toBeLessThan(2);
        if (x === voice) expect(loudest(s), `${fx.id} ${pitch}`).toBeGreaterThan(0.12);
      }
  });
  it('differ: a tick is brighter than a fall, higher is higher', () => {
    const c = { from: 0.3, to: 0.42, pitch: 0 };
    expect(crossings(renderChop(voice, SR, { ...c, fx: 'tick' }))).toBeGreaterThan(3 * crossings(renderChop(voice, SR, { ...c, fx: 'drop' })));
    expect(crossings(renderChop(voice, SR, { ...c, fx: 'plain', pitch: 12 }))).toBeGreaterThan(1.5 * crossings(renderChop(voice, SR, { ...c, fx: 'plain' })));
  });
  it('are clamped to what can be played', () => {
    const c = clampChop({ from: 0.99, to: 0.2, fx: 'plain', pitch: 99 }, 10);
    expect(c.to).toBeGreaterThan(c.from);
    expect(c.pitch).toBe(24);
    expect((clampChop({ from: 0, to: 1, fx: 'plain', pitch: 0 }, 10).to) * 10).toBeCloseTo(MAX_CROP);
  });
  it('lie in one sample, each in its own slice', () => {
    const sounds = chopSet(voice, SR, SPAN, 5).map((c) => renderChop(voice, SR, c));
    const { x, cuts } = bankOf(sounds, SR);
    expect(cuts).toHaveLength(PADS - 1);
    sounds.forEach((s, i) => {
      const [a, b] = sliceAt({ slices: PADS, cuts }, i);
      expect(Array.from(x.subarray(Math.round(a * x.length), Math.round(a * x.length) + 50))).toEqual(Array.from(s.subarray(0, 50)));
      expect((b - a) * x.length).toBeGreaterThanOrEqual(s.length - 1);
    });
  });
});

describe('rhythms', () => {
  it('use only free steps, in clips of any length', () => {
    for (const length of [8, 16, 32, 64, 128]) for (let seed = 0; seed < 40; seed++) {
      const taken = Array.from({ length }, (_, i) => (i * 7 + seed) % 3 === 0);
      for (const s of [0.05, 0.2, 0.5]) {
        const hits = weave(s, length, taken, seed);
        expect(new Set(hits.map((h) => h.step)).size).toBe(hits.length);
        for (const h of hits) { expect(taken[h.step]).toBe(false); expect(h.step).toBeLessThan(length); }
      }
    }
  });
  it('give a short sound more hits than a long one, and always something while there is room', () => {
    const none = Array(32).fill(false);
    for (let seed = 0; seed < 20; seed++) {
      expect(weave(0.05, 32, none, seed).length).toBeGreaterThan(weave(0.5, 32, none, seed).length);
      expect(weave(0.5, 32, none.map((_, i) => i !== 9), seed).map((h) => h.step)).toEqual([9]);
    }
    expect(weave(0.05, 32, Array(32).fill(true), 1)).toEqual([]);
  });
});

describe('in the project', () => {
  const cuts = Array.from({ length: 15 }, (_, i) => (i + 1) / 16);
  const withBank = () => {
    const store = new Store(defaultProject());
    const t = store.setBank(-1, { id: 'one', name: 'groove' }, cuts, { name: 'Chops', vol: -10, scene: 0 });
    return { store, t };
  };
  it('one track holds all of them; new sounds keep the rhythm; undo brings the old ones back', () => {
    const { store, t } = withBank();
    expect(store.get().tracks[t]).toMatchObject({ kind: 'sampler', name: 'Chops', sample: 'one', slices: 16 });
    store.setSliceHits(0, t, [{ slice: 3, hits: [{ step: 2, vel: 0.8 }, { step: 6, vel: 0.6, ratchet: 2 }] }]);
    store.setSliceHits(0, t, [{ slice: 5, hits: [{ step: 2, vel: 1 }, { step: 7, vel: 1 }] }]);
    const on = () => store.get().patterns[0].steps[t].flatMap((s, i) => (s.on ? [[i, s.notes[0]]] : []));
    expect(on()).toEqual([[2, 3], [6, 3], [7, 5]]);
    expect(store.setBank(t, { id: 'two', name: 'groove' }, cuts, { name: 'Chops', vol: 0, scene: 0 })).toBe(t);
    expect(on()).toEqual([[2, 3], [6, 3], [7, 5]]);
    expect(store.get().tracks[t].vol).toBe(-10);
    store.setSliceHits(0, t, [{ slice: 3, hits: [] }]);
    expect(on()).toEqual([[7, 5]]);
    store.undo();
    store.undo();
    expect(store.get().tracks[t].sample).toBe('one');
  });
  it('goes under another beat with its rhythm, repeated', () => {
    const { store, t } = withBank();
    store.setSliceHits(0, t, [{ slice: 3, hits: [{ step: 2, vel: 0.8 }] }]);
    const from = structuredClone(store.get());
    from.patterns[0].trackLen[t] = 32;
    const to = defaultProject();
    to.patterns[0].length = 64;
    const p = carryBank(from, t, to);
    const at = p.tracks.length - 1;
    expect(p.tracks[at].sample).toBe('one');
    expect(p.patterns[0].steps[at].flatMap((s, i) => (s.on ? [i] : []))).toEqual([2, 34]);
  });
  it('is heard in the song wherever the hats are', () => {
    const { store, t } = withBank();
    store.setPhrase(0, 1, [{ track: 0, hits: [{ step: 0, notes: [], vel: 1 }] }, { track: 2, hits: [{ step: 2, notes: [], vel: 1 }] }]);
    store.setSliceHits(0, t, [{ slice: 3, hits: [{ step: 3, vel: 0.8 }] }]);
    const bars = (perc: number) => wordSong(store.get(), 'hiphop', 1, new Map(), perc)!.arr.filter((b) => b.track === t).reduce((n, b) => n + b.bars, 0);
    expect(bars(t)).toBeGreaterThan(bars(-1));
  });
});

it('every treatment has a Ukrainian name', () => {
  for (const f of CHOP_FX) expect(UK[f.label], f.label).toBeTruthy();
});
