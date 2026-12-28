import { describe, expect, it } from 'vitest';
import { addPage, childrenOf, emptyData, explore, findLeaf, growInto, MAX_EXPLORATIONS, pageOf, pathTo, restore, type Leaf } from '../src/lab/explore';

const leaf = (id: string, note = 60): Leaf => ({ id, kind: 'lead', bars: 1, track: 7, move: id, hits: [{ step: 0, notes: [note], vel: 1, len: 1 }] });

describe('explorations', () => {
  it('keeps what was grown after going back, as a fork', () => {
    const d = emptyData(1);
    const x = explore(d, leaf('a'), 1);
    growInto(x, leaf('b', 61), 2);
    growInto(x, leaf('c', 62), 3);
    x.current = 'a';
    growInto(x, leaf('d', 63), 4);
    expect(pathTo(x, 'c').map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(pathTo(x, x.current).map((n) => n.id)).toEqual(['a', 'd']);
    expect(childrenOf(x, 'a').map((n) => n.id)).toEqual(['b', 'd']);
  });

  it('goes to a phrase grown before instead of making it twice', () => {
    const d = emptyData(1);
    const x = explore(d, leaf('a'), 1);
    growInto(x, leaf('b', 61), 2);
    x.current = 'a';
    growInto(x, leaf('same notes', 61), 3);
    expect(x.current).toBe('b');
    expect(x.nodes.length).toBe(2);
  });

  it('keeps every set of variations and finds where a phrase came from', () => {
    const d = emptyData(1);
    const x = explore(d, leaf('a'), 1);
    addPage(x.nodes[0], 'near', [leaf('one', 61)]);
    addPage(x.nodes[0], 'near', [leaf('two', 62)]);
    expect(pageOf(x.nodes[0], 'near')![0].id).toBe('two');
    x.nodes[0].at.near = 0;
    expect(pageOf(x.nodes[0], 'near')![0].id).toBe('one');
    explore(d, leaf('z'), 2);
    expect(findLeaf(d, 'two')).toEqual({ x, node: 'a' });
    expect(findLeaf(d, 'nowhere')).toBeNull();
  });

  it('drops the oldest exploration past the limit, not what was kept', () => {
    const d = emptyData(1);
    d.kept = [leaf('heart')];
    for (let i = 0; i <= MAX_EXPLORATIONS; i++) explore(d, leaf(`p${i}`), i);
    expect(d.explorations.length).toBe(MAX_EXPLORATIONS);
    expect(d.explorations.some((x) => x.current === 'p0')).toBe(false);
    expect(d.kept.length).toBe(1);
  });

  it('comes back from storage as it was, leaving out what is broken', () => {
    const d = emptyData(1);
    const x = explore(d, leaf('a'), 1);
    addPage(x.nodes[0], 'far', [leaf('b', 61)]);
    d.distance = 'far';
    d.kept = [leaf('k')];
    expect(restore(JSON.parse(JSON.stringify(d)), 9)).toEqual(d);
    const broken = restore({ explorations: [{ id: 'x', nodes: 'no' }], kept: [null], open: 'x', distance: 'sideways' }, 9);
    expect(broken).toEqual(emptyData(9));
    expect(restore(undefined, 9)).toEqual(emptyData(9));
  });
});
