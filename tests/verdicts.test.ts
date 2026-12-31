import { describe, expect, it } from 'vitest';
import { acidFeatures, emptyTaste, generateAcid } from '../src/lab/acid';
import { judge, lesson, loadLedger, record, saveLedger, settle, SETTLE_MS } from '../src/lab/verdicts';
import { defaultProject } from '../src/model';
import { Store } from '../src/store/store';

const setup = () => {
  const store = new Store(defaultProject());
  const bass = store.get().tracks.findIndex((t) => t.kind === 'bass');
  const line = generateAcid({ key: { root: 9, scale: 'minor' }, seed: 5, bars: 1, loop: 16, density: 0.7 });
  const features = acidFeatures(line);
  const write = () => store.setPhrase(0, 1, [{ track: bass, hits: line.hits }]);
  return { store, bass, line, features, write };
};

describe('verdicts without buttons', () => {
  it('a fresh line is pending, then kept once it has stayed', () => {
    const { store, bass, line, features, write } = setup();
    write();
    const l = record([], 'mine', 0, bass, line, features, 1000);
    expect(judge(l[0], store.get(), 1000 + 5000)).toBe('pending');
    expect(judge(l[0], store.get(), 1000 + SETTLE_MS)).toBe('kept');
    const s = settle(emptyTaste(), l, 'mine', store.get(), 1000 + SETTLE_MS);
    expect(s.counts.kept).toBe(1);
    expect(s.ledger).toEqual([]);
    expect(s.taste.ex).toHaveLength(1);
    expect(s.taste.ex[0].y).toBe(1);
  });

  it('an undo of the write is a removal', () => {
    const { store, bass, line, features, write } = setup();
    store.setPhrase(0, 1, [{ track: bass, hits: [] }]);
    write();
    const l = record([], 'mine', 0, bass, line, features, 0);
    store.undo();
    const s = settle(emptyTaste(), l, 'mine', store.get(), 10);
    expect(s.counts.removed + s.counts.replaced).toBe(1);
    expect(s.taste.ex[0].y).toBe(0);
  });

  it('a cleared clip is removed, a clip written over is replaced, small edits are kept with changes', () => {
    const a = setup();
    a.write();
    const l = record([], 'mine', 0, a.bass, a.line, a.features, 0);
    // one step moved: still recognisably the line
    const first = a.line.hits.find((h) => h.step > 0)!;
    a.store.setPhrase(0, 1, [{ track: a.bass, hits: a.line.hits.map((h) => (h === first ? { ...h, notes: [h.notes[0] + 12] } : h)) }]);
    expect(judge(l[0], a.store.get(), 5)).toBe('edited');
    a.store.setPhrase(0, 1, [{ track: a.bass, hits: [{ step: 3, notes: [60], vel: 1, len: 1 }, { step: 5, notes: [61], vel: 1, len: 1 }, { step: 9, notes: [62], vel: 1, len: 1 }] }]);
    expect(judge(l[0], a.store.get(), 5)).toBe('replaced');
    const gone = setup();
    gone.write();
    const g = record([], 'mine', 0, gone.bass, gone.line, gone.features, 0);
    gone.store.setPhrase(0, 1, [{ track: gone.bass, hits: [] }]);
    expect(judge(g[0], gone.store.get(), 5)).toBe('removed');
    expect(judge(g[0], { ...gone.store.get(), patterns: [] }, 5)).toBe('removed');
  });

  it('teaches with the right strength, and a pending line teaches nothing', () => {
    expect(lesson('pending')).toBeNull();
    expect(lesson('kept')).toEqual({ kept: true, k: 1 });
    expect(lesson('edited')!.kept).toBe(true);
    expect(lesson('edited')!.k).toBeLessThan(1);
    expect(lesson('removed')).toEqual({ kept: false, k: 1 });
    const { store, bass, line, features, write } = setup();
    write();
    const l = record([], 'mine', 0, bass, line, features, 0);
    const s = settle(emptyTaste(), l, 'mine', store.get(), 1);
    expect(s.ledger).toHaveLength(1);
    expect(s.taste.n).toBe(0);
  });

  it('while another project is open the verdict waits, and nothing is learnt', () => {
    const { store, bass, line, features, write } = setup();
    write();
    const l = record([], 'mine', 0, bass, line, features, 0);
    const other = new Store(defaultProject());
    other.setPhrase(0, 1, [{ track: bass, hits: [] }]);
    const away = settle(emptyTaste(), l, 'other', other.get(), SETTLE_MS * 2);
    expect(away.ledger).toEqual(l);
    expect(away.taste.n).toBe(0);
    const back = settle(away.taste, away.ledger, 'mine', store.get(), SETTLE_MS * 2);
    expect(back.counts.kept).toBe(1);
    expect(back.taste.ex[0].y).toBe(1);
  });

  it('the ledger survives storage and drops what is not an entry', () => {
    const { bass, line, features } = setup();
    const l = record([], 'mine', 0, bass, line, features, 7);
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    saveLedger(l, st);
    expect(loadLedger(st)).toEqual(l);
    const { project: _, ...old } = l[0];
    mem.set([...mem.keys()][0], JSON.stringify([old]));
    expect(loadLedger(st), 'saved before entries named their project').toEqual([]);
    mem.set([...mem.keys()][0], '[1,{"id":"x"},null]');
    expect(loadLedger(st)).toEqual([]);
    mem.set([...mem.keys()][0], 'nope');
    expect(loadLedger(st)).toEqual([]);
  });
});
