import { describe, expect, it } from 'vitest';
import { answerOf, clear, DOUBTED, firstOf, hear, HEARINGS, leans, level, loadSaved, question, ROUND, save, sideAt, tally, TRUSTED, turned, type Answer, type Question } from '../src/lab/compare';
import { roleTracks } from '../src/lab/guide';
import type { GenHit } from '../src/lab/generate';

const SEED = 4242;
const round: Question[] = [];
const at = (n: number) => (round[n] ??= question(SEED, n));

describe('a round of blind questions', () => {
  it('asks what it is for: doubted shapes, the critic, the sources, and four questions again', () => {
    const all = Array.from({ length: ROUND }, (_, n) => at(n));
    const fresh = all.filter((q) => q.again === undefined);
    expect(all.length).toBe(22);
    expect(['shape', 'critic', 'source'].map((k) => fresh.filter((q) => q.kind === k).length)).toEqual([8, 6, 4]);
    for (const q of fresh) {
      expect(q.a.hits.length && q.b.hits.length).toBeTruthy();
      expect(q.a.hits, `${q.kind} ${q.n}`).not.toEqual(q.b.hits);
      if (q.kind === 'shape') expect([q.a.by, q.b.by].filter((s) => DOUBTED.includes(s)).length).toBe(1);
      if (q.kind === 'critic') { expect(q.a.by).toBe(q.b.by); expect(Math.abs(q.a.score - q.b.score)).toBeGreaterThan(0.03); }
      if (q.kind === 'source') expect(q.a.by).not.toBe(q.b.by);
    }
    for (const s of DOUBTED) expect(fresh.filter((q) => q.a.by === s || q.b.by === s).length).toBe(2);
    expect(TRUSTED).not.toContain('auto');
  }, 20_000);

  it('brings a question back with the sides changed', () => {
    const back = Array.from({ length: ROUND }, (_, n) => at(n)).filter((q) => q.again !== undefined);
    expect(back.length).toBe(4);
    for (const q of back) {
      expect(q.again!).toBeLessThan(q.n);
      expect(q.a).toEqual(at(q.again!).b);
      expect(q.b).toEqual(at(q.again!).a);
    }
  }, 20_000);

  it('is the same from the same seed, so a reload goes on where it was', () => {
    expect(question(SEED, 5)).toEqual(at(5));
  });

  it('the side tells nothing: the two change places in half of the questions, wherever they stand', () => {
    const fresh = Array.from({ length: ROUND }, (_, n) => n).filter((n) => at(n).again === undefined);
    let all = 0;
    for (const n of fresh) {
      const share = Array.from({ length: 400 }, (_, seed) => turned(seed, n)).filter(Boolean).length / 400;
      expect(share, `question ${n}`).toBeGreaterThan(0.4);
      expect(share, `question ${n}`).toBeLessThan(0.6);
      all += share / fresh.length;
    }
    expect(Math.abs(all - 0.5)).toBeLessThan(0.05);
    // and that is what decides: a doubted shape comes first unless they changed places
    for (const n of fresh.filter((n) => at(n).kind === 'shape')) expect(DOUBTED.includes(at(n).a.by)).toBe(!turned(SEED, n));
  }, 20_000);

  it('A begins in exactly half of a round, and a question that comes back begins with the other melody', () => {
    for (let seed = 0; seed < 50; seed++) {
      const first = Array.from({ length: ROUND }, (_, n) => firstOf(seed, n));
      expect(first.filter((s) => s === 'a').length).toBe(ROUND / 2);
    }
    for (const q of Array.from({ length: ROUND }, (_, n) => at(n))) {
      expect(q.first).toBe(firstOf(SEED, q.n));
      if (q.again !== undefined) expect(q[q.first].hits).not.toEqual(at(q.again)[at(q.again).first].hits);
    }
  });

  it('each is heard twice, by turns', () => {
    const laps = (first: 'a' | 'b') => Array.from({ length: HEARINGS }, (_, k) => sideAt(first, k)).join('');
    expect(laps('a')).toBe('abab');
    expect(laps('b')).toBe('baba');
  });

  it('nothing in what is heard is left to chance or to every other pass', () => {
    for (let n = 0; n < 6; n++) for (const side of ['a', 'b'] as const) {
      const steps = hear(at(n), side).patterns[0].steps.flat();
      expect(steps.some((s) => s.on)).toBe(true);
      expect(steps.filter((s) => s.prob !== 1 || s.every)).toEqual([]);
    }
  });

  it('only the melody differs between the sides, and it is as loud', () => {
    const q = at(0);
    const [a, b] = [hear(q, 'a'), hear(q, 'b')];
    const lead = roleTracks(a, 'lead')[0];
    expect(a.bpm).toBe(b.bpm);
    a.tracks.forEach((_, t) => {
      if (t === lead) expect(a.patterns[0].steps[t]).not.toEqual(b.patterns[0].steps[t]);
      else expect(a.patterns[0].steps[t]).toEqual(b.patterns[0].steps[t]);
    });
    expect(a.patterns[0].trackLen).toEqual(b.patterns[0].trackLen);
    const mean = (h: GenHit[]) => h.reduce((s, x) => s + x.vel, 0) / h.length;
    expect(mean(level(q.a.hits))).toBeCloseTo(mean(level(q.b.hits)), 1);
  });
});

describe('answers', () => {
  const ans = (o: Partial<Answer> & { sa?: number; sb?: number; ba?: string; bb?: string }): Answer => ({
    round: 1, n: 0, kind: 'shape', style: 'house', first: 'a', choice: 'a', chords: [], roots: [],
    a: { by: o.ba ?? 'arp', score: o.sa ?? 0.5, line: [] }, b: { by: o.bb ?? 'motif', score: o.sb ?? 0.8, line: [] }, ...o,
  });

  it('counts the critic, the shapes and the sources', () => {
    const t = tally([
      ans({ choice: 'a' }), // the ear likes the shape the critic marks down
      ans({ n: 1, choice: 'b' }),
      ans({ n: 2, choice: 'same' }),
      ans({ n: 3, kind: 'source', ba: 'made', bb: 'library', sa: 0.8, sb: 0.79, choice: 'b' }), // no opinion of the critic's
    ]);
    expect(t.critic).toEqual({ won: 1, lost: 1, same: 1 });
    expect(t.shapes.arp).toEqual({ won: 1, lost: 1, same: 1 });
    expect(t.sources.library).toEqual({ won: 1, lost: 0, same: 0 });
    expect(t.sources.made).toEqual({ won: 0, lost: 1, same: 0 });
  });

  it('a question that came back says how steady the ear is, and is not counted twice', () => {
    const first = ans({ n: 2, choice: 'a' });
    const t = tally([first, ans({ n: 13, again: 2, choice: 'b' }), ans({ n: 19, again: 2, choice: 'a' }), ans({ round: 9, n: 13, again: 2 })]);
    expect(t.steady).toEqual({ same: 1, of: 2 });
    expect(t.critic.won + t.critic.lost).toBe(1);
  });

  it('says when the answers lean to a letter or to what was heard last', () => {
    const many = (n: number, o: Partial<Answer>) => Array.from({ length: n }, (_, i) => ans({ n: i, ...o }));
    // the first round anyone did: always A first, B chosen 14 times of 17
    expect(leans(tally([...many(14, { choice: 'b' }), ...many(3, { choice: 'a' })]))).toBe(true);
    // the letters are even, but the second heard wins
    expect(leans(tally([...many(7, { first: 'a', choice: 'b' }), ...many(7, { first: 'b', choice: 'a' }), ...many(1, { choice: 'a' })]))).toBe(true);
    expect(leans(tally([...many(5, { first: 'a', choice: 'b' }), ...many(4, { first: 'b', choice: 'b' }), ...many(4, { first: 'a' }), ...many(4, { first: 'b' })]))).toBe(false);
    expect(leans(tally([]))).toBe(false);
  });

  it('calls nothing clear that chance would give', () => {
    expect(clear({ won: 0, lost: 0 })).toBe(false);
    expect(clear({ won: 5, lost: 0 })).toBe(false);
    expect(clear({ won: 6, lost: 0 })).toBe(true);
    expect(clear({ won: 9, lost: 5 })).toBe(false);
    expect(clear({ won: 15, lost: 4 })).toBe(true);
    expect(clear({ won: 4, lost: 15 })).toBe(true);
  });

  it('keeps the notes and lengths, survives a reload, and drops what it cannot read', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    expect(loadSaved(store)).toBeNull();
    const a = answerOf(SEED, at(0), 'same');
    expect(a.a.line[0]).toBe(`${at(0).a.hits[0].step}:${at(0).a.hits[0].notes[0]}:${at(0).a.hits[0].len}`);
    expect(a.a.line.length).toBe(at(0).a.hits.length);
    save({ v: 1, seed: SEED, at: 1, answers: [a, { choice: 'maybe' } as unknown as Answer] }, store);
    expect(loadSaved(store)).toEqual({ v: 1, seed: SEED, at: 1, answers: [a] });
    box.set('groove.compare.v2', '{"v":1,"seed":1,"at":99,"answers":[]}');
    expect(loadSaved(store)).toBeNull();
    box.set('groove.compare.v2', 'not json');
    expect(loadSaved(store)).toBeNull();
  });
});
