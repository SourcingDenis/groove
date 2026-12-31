import { describe, expect, it } from 'vitest';
import { buildPart, sceneContext, type Role, type SceneContext } from '../src/lab/build';
import {
  emptyTaste, emptyTastes, FEATURES, judge, learn, likeness, loadLedger, loadTastes, partFeatures, rankPart, record, saveLedger, saveTastes,
  CLOSE, scorePart, settle, SETTLE_MS, signature, TERM_LABELS, tasteProbability, vecOf, type Part, type Source,
} from '../src/lab/critic';
import { earScore } from '../src/lab/ear';
import type { DrumHits, GenHit, MoodId } from '../src/lab/generate';
import { UK } from '../src/lang/uk';
import { type Key } from '../src/model';
import { plainProject } from './fixtures';
import { Store } from '../src/store/store';

const key: Key = { root: 9, scale: 'minor' };
const mood: MoodId = 'nostalgic';
const n = (step: number, notes: number[], len = 1, vel = 0.8): GenHit => ({ step, notes, vel, len });
const ROLES: Role[] = ['beat', 'bass', 'chords', 'lead', 'bells'];
const full: SceneContext = {
  kick: [0, 6, 10],
  bassRoots: [9, 5],
  bass: [n(0, [33], 8), n(16, [29], 8)],
  chords: [[57, 60, 64], [53, 57, 60]],
  lead: [0, 4, 8, 12, 16, 20, 24, 28].map((s) => n(s, [69], 2)),
  from: ['beat', 'bass', 'chords', 'lead'],
};
const score = (role: Role, part: Part, ctx: SceneContext = full) =>
  scorePart({ role, ctx, key, mood, bars: 2, density: 0.6 }, partFeatures(role, part, ctx, key, 2)).score;
const opts = (seed: number) => ({ key, mood, bars: 2, density: 0.6, seed, style: 'auto' });
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('critic: features', () => {
  it('measures every part on its own features, in a sane range', () => {
    for (const role of ROLES) {
      for (const seed of [1, 2, 3]) {
        const f = partFeatures(role, buildPart(role, opts(seed), full), full, key, 2);
        expect(Object.keys(f).sort()).toEqual([...FEATURES[role]].sort());
        for (const [k, v] of Object.entries(f)) {
          expect(Number.isFinite(v), `${role}.${k}`).toBe(true);
          expect(v, `${role}.${k}`).toBeGreaterThanOrEqual(0);
          expect(v, `${role}.${k}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('critic: the prior hears what usually works', () => {
  it('a bass on the kick and on the one beats one that avoids both', () => {
    const on = [n(0, [33], 2), n(6, [33], 2), n(10, [33], 2), n(16, [29], 2), n(22, [29], 2), n(26, [29], 2)];
    const off = [n(3, [33], 2), n(7, [34], 2), n(13, [35], 2), n(19, [29], 2), n(23, [30], 2), n(29, [31], 2)];
    expect(score('bass', on)).toBeGreaterThan(score('bass', off));
  });

  it('chords on the bass roots beat chords against them', () => {
    const fit = [n(0, [57, 60, 64], 16), n(16, [57, 60, 65], 16)];
    const against = [n(0, [59, 62, 66], 16), n(16, [55, 59, 62], 16)];
    expect(score('chords', fit)).toBeGreaterThan(score('chords', against));
  });

  it('chords voiced low in the bass are muddier than the same chords up an octave', () => {
    const low = [n(0, [33, 36, 40], 16), n(16, [29, 33, 36], 16)];
    const up = [n(0, [57, 60, 64], 16), n(16, [53, 57, 60], 16)];
    expect(score('chords', up)).toBeGreaterThan(score('chords', low));
  });

  it('a lead on the chord tones beats one off them', () => {
    const steps = [0, 3, 6, 8, 12, 16, 19, 22, 24, 28];
    const on = steps.map((s, i) => n(s, [s < 16 ? [69, 72, 76][i % 3] : [65, 69, 72][i % 3]], 2));
    const off = steps.map((s, i) => n(s, [[70, 73, 75][i % 3]], 2));
    expect(score('lead', on)).toBeGreaterThan(score('lead', off));
  });

  it('bells in the lead’s gaps beat bells on top of it', () => {
    const gaps = [2, 6, 14, 18, 26].map((s) => n(s, [81]));
    const clash = [0, 4, 12, 16, 24].map((s) => n(s, [81]));
    expect(score('bells', gaps)).toBeGreaterThan(score('bells', clash));
  });

  it('under a melody: chords that hold its notes, a bass that sits with it', () => {
    const melody = [0, 4, 8, 12, 16, 20, 24, 28].map((s, i) => n(s, [s < 16 ? [69, 72, 76, 81][i % 4] : [65, 69, 72, 77][i % 4]], 4));
    const ctx: SceneContext = { melody, lead: melody, from: ['lead'] };
    expect(score('chords', [n(0, [57, 60, 64], 16), n(16, [53, 57, 60], 16)], ctx)).toBeGreaterThan(score('chords', [n(0, [55, 59, 62], 16), n(16, [56, 59, 63], 16)], ctx));
    expect(score('bass', [n(0, [33], 8), n(8, [33], 8), n(16, [29], 8), n(24, [29], 8)], ctx)).toBeGreaterThan(score('bass', [n(0, [34], 8), n(8, [34], 8), n(16, [30], 8), n(24, [30], 8)], ctx));
  });

  it('a wrong note is heard; one that passes, comes back or belongs to the chord is not one', () => {
    const line = (at: number, note: number, len = 2): GenHit[] => [69, 72, 76, 74, 72, 71, 69, 72].map((x, i) => n(i * 4, [i === at ? note : x], len));
    const tuned = (h: GenHit[], ctx: SceneContext = { from: [] }) => partFeatures('lead', h, ctx, key, 2)['ear.tuned'];
    expect(tuned(line(-1, 0))).toBe(1);
    // C sharp on the way nowhere, and a last note that misses
    expect(tuned(line(2, 73 + 5))).toBeLessThan(0.5);
    expect(tuned(line(7, 73))).toBeLessThan(0.5);
    // D sharp off the beat into E
    expect(tuned([n(0, [69], 2), n(4, [72], 2), n(7, [75], 1), n(8, [76], 4)])).toBeGreaterThan(0.85);
    // the same note twice is a colour; the chord under it may bring it
    expect(tuned([...line(2, 78).slice(0, 5), n(20, [78], 2), n(24, [69], 2)])).toBe(1);
    expect(tuned(line(2, 78), { chords: [[62, 66, 69]], from: ['chords'] })).toBe(1);
    // the five notes of a pentatonic key do not make the rest of minor wrong
    expect(partFeatures('lead', line(-1, 0), { from: [] }, { root: 9, scale: 'pentaMinor' }, 2)['ear.tuned']).toBe(1);
  });

  it('minds a note from outside the key less in the dark moods', () => {
    const good = [69, 72, 76, 74, 72, 71, 69, 72].map((x, i) => n(i * 4, [x], 2));
    const bad = good.map((h, i) => (i === 2 ? n(8, [78], 2) : h));
    const cost = (m: MoodId) => { const s = (h: GenHit[]) => scorePart({ role: 'lead', ctx: { from: [] }, key, mood: m, bars: 2, density: 0.6 }, { ...partFeatures('lead', good, { from: [] }, key, 2), 'ear.tuned': partFeatures('lead', h, { from: [] }, key, 2)['ear.tuned'] }).score; return s(good) - s(bad); };
    expect(cost('nostalgic')).toBeGreaterThan(0);
    expect(cost('anxious')).toBeLessThan(cost('nostalgic') / 2);
  });

  it('an idea that comes back at another height is a motif, one bar copied over and over is not', () => {
    const cell = [[0, 0], [3, 3], [6, 7], [10, 5]] as const;
    const line = (up: number[]) => up.flatMap((u, b) => cell.map(([s, i]) => n(b * 16 + s, [69 + u + i], 2)));
    const motif = (h: GenHit[], m: MoodId = 'nostalgic') => {
      // what the term gives, seen by what the critic names: worst terms first
      const s = scorePart({ role: 'lead', ctx: { from: [] }, key, mood: m, bars: 4, density: 0.6 }, partFeatures('lead', h, { from: [] }, key, 4));
      return s.bad.includes('motif') ? 'bad' : 'fine';
    };
    expect(motif(line([0, -4, 3, 0]))).toBe('fine');
    expect(motif(line([0, 0, 0, 0]))).toBe('bad');
    expect(motif(line([0, 0, 0, 0]), 'hypnotic')).toBe('fine');
  });

  it('a beat with a backbeat beats one without', () => {
    const kick = [0, 8, 16, 24].map((s) => n(s, []));
    const hat = Array.from({ length: 16 }, (_, i) => n(i * 2, [], 1, 0.5));
    const back = { kick, snare: [4, 12, 20, 28].map((s) => n(s, [])), hat };
    const none = { kick, snare: [7, 23].map((s) => n(s, [])), hat };
    expect(score('beat', back)).toBeGreaterThan(score('beat', none));
  });

  it('says why, in words that are translated', () => {
    const s = scorePart({ role: 'bass', ctx: full, key, mood, bars: 2, density: 0.6 }, partFeatures('bass', buildPart('bass', opts(5), full), full, key, 2));
    for (const k of [...s.good, ...s.bad]) expect(TERM_LABELS[k]).toBeTruthy();
    for (const label of Object.values(TERM_LABELS)) expect(UK[label], label).toBeTruthy();
  });
});

describe('critic: ranking', () => {
  it('hands out takes close to the best, better than a typical one, none alike, the same for the same seed', () => {
    for (const role of ROLES) {
      const r = rankPart(role, opts(77), full, null, 80, 4);
      expect(r.length).toBeGreaterThan(0);
      const best = Math.max(...rankPart(role, opts(77), full, null, 80, 24).map((x) => x.scored.score));
      expect(best - r[0].scored.score, role).toBeLessThanOrEqual(CLOSE);
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) expect(likeness(r[i].part, r[j].part)).toBeLessThan(role === 'beat' ? 0.85 : 0.6);
      const typical = Array.from({ length: 40 }, (_, i) => score(role, buildPart(role, opts(5000 + i), full))).sort((a, b) => a - b)[20];
      expect(r[0].scored.score, role).toBeGreaterThanOrEqual(typical);
      expect(rankPart(role, opts(77), full, null, 80, 4).map((x) => x.seed)).toEqual(r.map((x) => x.seed));
    }
  });

  const around: [Role, SceneContext][] = [['beat', { from: [] }], ['bass', { kick: [0, 6, 10], from: ['beat'] }], ['lead', { ...full, lead: undefined }]];
  it.each(around)('other seeds put another %s first, in every mood', (role, ctx) => {
    // the best alone was one and the same bass for 40 seeds in a melancholy scene
    const SEEDS = 20;
    for (const m of ['nostalgic', 'hypnotic', 'melancholy', 'anxious', 'obscure'] as MoodId[]) {
      const times = new Map<string, number>();
      for (let i = 0; i < SEEDS; i++) {
        const k = signature(rankPart(role, { ...opts((i * 104729 + 13) % 1_000_000), mood: m }, ctx, null, 120, 1)[0].part).join();
        times.set(k, (times.get(k) ?? 0) + 1);
      }
      expect(times.size, `${m}: different`).toBeGreaterThanOrEqual(6);
      expect(Math.max(...times.values()), `${m}: the commonest`).toBeLessThanOrEqual(SEEDS / 2);
    }
  }, 20_000);

  it('a take shown lately does not come first again while there are others', () => {
    for (const role of ROLES) {
      const shown: Part[] = [];
      for (let i = 0; i < 4; i++) {
        const [r] = rankPart(role, opts(77), full, null, 80, 1, shown);
        for (const x of shown) expect(likeness(x, r.part), role).toBeLessThan(role === 'beat' ? 0.85 : 0.6);
        shown.push(r.part);
      }
    }
  });

  it('every source has its share of six, the library no more than the rest leaves it', () => {
    const { lead: _, ...noLead } = full;
    const least: [Role, SceneContext, Partial<Record<Source, number>>][] = [
      ['beat', { from: [] }, { made: 2, library: 2 }],
      ['chords', { kick: [0, 6, 10], bassRoots: [9, 5], from: ['bass'] }, { made: 2, library: 2 }],
      ['lead', noLead, { made: 2, library: 2, walked: 2 }],
      ['bells', full, { made: 2, library: 2, walked: 2 }],
      ['bass', { kick: [0, 6, 10], from: ['beat'] }, { made: 2, library: 2, walked: 2 }],
    ];
    for (const [role, ctx, want] of least) for (const seed of [13, 5000, 77777]) {
      const r = rankPart(role, opts(seed), ctx, null, 120, 6);
      expect(r, role).toHaveLength(6);
      for (const [s, n] of Object.entries(want)) expect(r.filter((x) => x.source === s).length, `${role} ${seed} ${s}`).toBeGreaterThanOrEqual(n);
      expect(Math.min(...r.map((x) => x.scored.score)), role).toBeGreaterThan(Math.max(...r.map((x) => x.scored.score)) - 0.2);
    }
  });

  it('the generator’s own bass sounds like a phrase, near the library’s', () => {
    // when every bar was made anew the ear gave it 0.45 on average, and the library's basses 0.7
    const ears = (['nostalgic', 'hypnotic', 'melancholy', 'anxious', 'obscure'] as MoodId[]).flatMap((m) =>
      Array.from({ length: 40 }, (_, i) => { const o = { ...opts(i * 7919 + 13), mood: m }; return earScore('bass', partFeatures('bass', buildPart('bass', o, full), full, key, 2))!; }));
    expect(ears.reduce((a, b) => a + b, 0) / ears.length).toBeGreaterThan(0.58);
  });

  it('works in an empty scene too', () => {
    for (const role of ROLES) expect(rankPart(role, opts(3), { from: [] }, null, 30, 2).length).toBeGreaterThan(0);
  });
});

describe('critic: taste', () => {
  it('learns what the user keeps and moves the score toward it', () => {
    const busy = buildPart('lead', { ...opts(1), density: 1 }, full);
    const sparse = buildPart('lead', { ...opts(2), density: 0.1 }, full);
    const fb = partFeatures('lead', busy, full, key, 2), fs = partFeatures('lead', sparse, full, key, 2);
    let t = emptyTaste('lead');
    for (let i = 0; i < 12; i++) { t = learn(t, vecOf('lead', fs), true); t = learn(t, vecOf('lead', fb), false); }
    expect(tasteProbability(t, vecOf('lead', fs))).toBeGreaterThan(tasteProbability(t, vecOf('lead', fb)));
    const c = { role: 'lead' as const, ctx: full, key, mood, bars: 2, density: 0.6 };
    const before = scorePart(c, fs).score - scorePart(c, fb).score;
    const after = scorePart(c, fs, t).score - scorePart(c, fb, t).score;
    expect(after).toBeGreaterThan(before);
  });

  it('is saved and loaded; a broken or foreign entry starts over', () => {
    const st = memory();
    const t = emptyTastes();
    t.bass = learn(t.bass, vecOf('bass', partFeatures('bass', buildPart('bass', opts(1), full), full, key, 2)), true);
    saveTastes(t, st);
    expect(loadTastes(st).bass.n).toBe(1);
    st.setItem('groove.critic.tastes.v1', JSON.stringify({ bass: { v: 1, n: 3, b: 0, w: [1, 2], ex: [] } }));
    expect(loadTastes(st).bass.n).toBe(0);
    st.setItem('groove.critic.tastes.v1', '{nope');
    expect(loadTastes(st).lead.n).toBe(0);
  });
});

describe('critic: verdicts from what happens to a written part', () => {
  function written(role: Role, track: number, tracks = [track]) {
    const s = new Store(plainProject());
    const part = buildPart(role, opts(9), { from: [] });
    const writes = role === 'beat'
      ? (['kick', 'snare', 'hat'] as const).map((k, i) => ({ track: tracks[i], hits: (part as DrumHits)[k] }))
      : [{ track, hits: part as GenHit[] }];
    s.setPhrase(1, 2, writes);
    const f = partFeatures(role, part, { from: [] }, key, 2);
    const ledger = record([], 'mine', role, 1, tracks, part, f, 1000);
    return { s, ledger, f };
  }

  it('untouched: pending, then kept', () => {
    const { s, ledger } = written('lead', 4);
    expect(judge(ledger[0], s.get(), 1000 + 1000)).toBe('pending');
    expect(judge(ledger[0], s.get(), 1000 + SETTLE_MS)).toBe('kept');
  });

  it('a drum set is judged across its three tracks', () => {
    const { s, ledger } = written('beat', 0, [0, 1, 2]);
    expect(judge(ledger[0], s.get(), 1000 + SETTLE_MS)).toBe('kept');
    s.deleteClips([0, 1, 2], 1);
    expect(judge(ledger[0], s.get(), 1000 + SETTLE_MS)).toBe('removed');
  });

  it('a note moved: edited; written over: replaced; cleared: removed', () => {
    const { s, ledger } = written('bass', 3);
    s.selectPattern(1);
    const pt = s.get().patterns[1];
    const on = pt.steps[3].filter((x) => x.on).length;
    expect(on).toBeGreaterThanOrEqual(3);
    const first = pt.steps[3].findIndex((x) => x.on);
    s.setStep(3, first, { notes: [pt.steps[3][first].notes[0] + 1] });
    expect(judge(ledger[0], s.get(), 2000)).toBe((on - 1) / on >= 0.6 ? 'edited' : 'replaced');
    s.setPhrase(1, 2, [{ track: 3, hits: [n(5, [40]), n(11, [41])] }]);
    expect(judge(ledger[0], s.get(), 2000)).toBe('replaced');
    s.deleteClips([3], 1);
    expect(judge(ledger[0], s.get(), 2000)).toBe('removed');
  });

  it('settling teaches the part’s taste and keeps the undecided', () => {
    const { s, ledger } = written('chords', 5);
    const pending = settle(emptyTastes(), ledger, 'mine', s.get(), 1500);
    expect(pending.ledger.length).toBe(1);
    expect(pending.tastes.chords.n).toBe(0);
    s.deleteClips([5], 1);
    const done = settle(emptyTastes(), ledger, 'mine', s.get(), 1500);
    expect(done.ledger.length).toBe(0);
    expect(done.decided).toBe(1);
    expect(done.tastes.chords.n).toBe(1);
    expect(done.tastes.bass.n).toBe(0);
  });

  it('while another project is open the verdict waits, and nothing is learnt', () => {
    const { s, ledger } = written('lead', 4);
    const other = new Store(plainProject()).get();
    // the same clip in the other project is empty: without the id it read as removed
    expect(judge(ledger[0], other, 1500)).toBe('removed');
    const away = settle(emptyTastes(), ledger, 'other', other, 1000 + SETTLE_MS * 2);
    expect(away).toEqual({ tastes: emptyTastes(), ledger, decided: 0 });
    const back = settle(away.tastes, away.ledger, 'mine', s.get(), 1000 + SETTLE_MS * 2);
    expect(back.decided).toBe(1);
    expect(back.tastes.lead.ex[0].y).toBe(1);
  });

  it('the ledger survives a reload', () => {
    const st = memory();
    const { ledger } = written('lead', 4);
    saveLedger(ledger, st);
    expect(loadLedger(st)).toEqual(ledger);
    const { project: _, ...old } = ledger[0];
    st.setItem('groove.critic.ledger.v1', JSON.stringify([old]));
    expect(loadLedger(st), 'saved before entries named their project').toEqual([]);
    st.setItem('groove.critic.ledger.v1', '[{"id":1}]');
    expect(loadLedger(st)).toEqual([]);
  });

  it('reads the context of a real scene', () => {
    const { s } = written('bass', 3);
    const ctx = sceneContext(s.get(), 1, 2, [4]);
    expect(ctx.bass?.length).toBeGreaterThan(0);
  });
});
