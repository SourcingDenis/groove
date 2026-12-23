import { describe, expect, it } from 'vitest';
import { roomImpulse } from '../src/engine/room';
import { applyGenre, GENRES, starterProject } from '../src/lab/starter';
import { CLIP_RANGE, tape, tapeCurve } from '../src/mixer';
import { defaultProject, migrate, type Project } from '../src/model';
import { decodeShare, encodeShare } from '../src/projects';
import { Store } from '../src/store/store';

const copy = (p: Project): Project => JSON.parse(JSON.stringify(p));

describe('the glue switch', () => {
  it('is on in a new beat, whichever way it starts', () => {
    expect(defaultProject().glue).toBe(true);
    for (const g of GENRES) expect(starterProject(g, 1).glue).toBe(true);
  });

  it('stays off in a project saved before it existed, also after a style is applied', () => {
    const old = copy(defaultProject());
    delete old.glue;
    const p = migrate(old)!;
    expect(p.glue).toBeUndefined();
    const s = new Store(p);
    applyGenre(s, GENRES[0]);
    expect(s.get().glue).toBeUndefined();
  });

  it('survives saving and a link, both on and off, and anything but true reads as off', async () => {
    const on = defaultProject();
    expect(migrate(copy(on))!.glue).toBe(true);
    expect((await decodeShare(await encodeShare(on)))!.glue).toBe(true);
    const off = copy(on);
    delete off.glue;
    expect((await decodeShare(await encodeShare(off)))!.glue).toBeUndefined();
    expect(migrate({ ...copy(on), glue: 'yes' })!.glue).toBeUndefined();
  });

  it('is one undo step', () => {
    const s = new Store();
    s.setGlue(false);
    expect(s.get().glue).toBeFalsy();
    s.undo();
    expect(s.get().glue).toBe(true);
  });
});

describe('tape', () => {
  it('leaves quiet sounds alone, always rises, and bends the sides differently', () => {
    expect(tape(0)).toBe(0);
    expect(tape(0.01) / 0.01).toBeCloseTo(1, 1);
    for (let x = -CLIP_RANGE; x < CLIP_RANGE; x += 0.05) expect(tape(x + 0.05)).toBeGreaterThan(tape(x));
    expect(Math.abs(tape(1))).toBeLessThan(1);
    expect(Math.abs(tape(-0.8))).not.toBeCloseTo(tape(0.8), 2);
  });
  it('silence stays silence', () => {
    const c = tapeCurve();
    expect(c[(c.length - 1) / 2]).toBeCloseTo(0, 9);
  });
});

describe('the room', () => {
  const [l, r] = roomImpulse(44100, 2);
  const energy = (x: Float32Array, from: number, to: number, f = (i: number) => x[i]) => {
    let e = 0;
    for (let i = Math.round(from * 44100) + 1; i < to * 44100; i++) e += f(i) ** 2;
    return e;
  };
  it('fades away, ends in silence and is the same every time', () => {
    expect(l.every(Number.isFinite)).toBe(true);
    expect(energy(l, 1.5, 2)).toBeLessThan(energy(l, 0, 0.5) / 1000);
    expect(Math.abs(l[l.length - 1])).toBeLessThan(1e-6);
    expect(roomImpulse(44100, 2)[0]).toEqual(l);
  });
  it('is wide', () => {
    let lr = 0;
    for (let i = 0; i < l.length; i++) lr += l[i] * r[i];
    expect(Math.abs(lr) / Math.sqrt(energy(l, 0, 2) * energy(r, 0, 2))).toBeLessThan(0.3);
  });
  it('loses its top first', () => {
    const bright = (a: number, b: number) => energy(l, a, b, (i) => l[i] - l[i - 1]) / energy(l, a, b);
    expect(bright(0.6, 0.9)).toBeLessThan(bright(0.08, 0.2) * 0.7);
  });
});
