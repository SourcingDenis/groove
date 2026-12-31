import { describe, expect, it } from 'vitest';
import { defaultProject, track } from '../src/model';
import { atLevel, balanceOf, canFold, clipLen, columnMuted, columnSolo, columnVol, columns, hasClip, rollRows, thumb } from '../src/simple';
import { Store } from '../src/store/store';
import { KIT_KEY, readAcross, readFolded, writeAcross, writeFolded } from '../src/ui/kitView';
import { plainProject } from './fixtures';

const beatOf = (p: ReturnType<typeof defaultProject>) => columns(p, true).find((c) => c.kind === 'beat')!;

describe('the drums folded into one column', () => {
  it('stand where the first drum does, and leave the project as it was', () => {
    const p = defaultProject();
    const before = JSON.stringify(p);
    expect(columns(p, true).map((c) => c.name)).toEqual(['Drums', 'Bass', 'Lead', 'Chord', 'Bell', 'Sample']);
    expect(beatOf(p).tracks).toEqual([0, 1, 2, 3, 4, 5]);
    expect(columns(p)).toHaveLength(11);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('gather drums that stand among other tracks', () => {
    const p = plainProject();
    p.tracks.unshift(p.tracks.splice(3, 1)[0]); // the bass first
    p.tracks.push(track('Clap', 'snare', -13));
    const cols = columns(p, true);
    expect(cols.map((c) => c.id)).toEqual(['t0', 'beat', 't4', 't5', 't6', 't7']);
    expect(cols[1].tracks).toEqual([1, 2, 3, 8]);
  });

  it('need two of them', () => {
    const p = plainProject();
    p.tracks = p.tracks.filter((t) => t.kind !== 'snare' && t.kind !== 'hat');
    expect(canFold(p)).toBe(false);
    expect(columns(p, true)).toEqual(columns(p));
    p.tracks = p.tracks.filter((t) => t.kind !== 'kick');
    expect(columns(p, true)).toEqual(columns(p));
  });

  it('are written on a row each, in the order of the tracks', () => {
    const p = defaultProject();
    expect(rollRows(p, beatOf(p), 0, true).map((r) => r.track)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('have a clip when any drum has one, as long as the longest of those', () => {
    const p = plainProject();
    const c = beatOf(p);
    const pt = p.patterns[0];
    pt.length = 64;
    pt.has[1] = false;
    pt.trackLen = pt.trackLen.map((_, t) => (t === 1 ? 64 : t === 2 ? 32 : 16));
    expect(hasClip(p, c, 0)).toBe(true);
    expect(clipLen(p, c, 0)).toBe(32);
    expect(hasClip(p, c, 5)).toBe(false);
  });

  it('draw a line per drum in the cell', () => {
    const p = plainProject();
    const bars = thumb(p, beatOf(p), 0);
    expect(new Set(bars.map((b) => b.y)).size).toBe(3);
    for (const b of bars) {
      expect(b.x + b.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(b.y).toBeLessThan(1);
    }
  });
});

describe('one fader over the folded drums', () => {
  it('moves them together and keeps the balance', () => {
    const b = balanceOf([-6, -18, -12]);
    expect(atLevel(b, -10)).toEqual([-10, -22, -16]);
    expect(atLevel(b, 9)).toEqual([6, -6, 0]);
  });
  it('goes to silence and back', () => {
    const b = balanceOf([-6, -18, -12]);
    expect(atLevel(b, -60)).toEqual([-60, -60, -60]);
    expect(atLevel(b, -6)).toEqual([-6, -18, -12]);
  });
  it('leaves a silent drum silent, unless all of them are', () => {
    expect(atLevel(balanceOf([-6, -60]), 0)).toEqual([0, -60]);
    expect(atLevel(balanceOf([-60, -60]), -3)).toEqual([-3, -3]);
  });
  it('shows the loudest, and M or S only when they are all on', () => {
    const p = plainProject();
    const c = beatOf(p);
    c.tracks.forEach((t, i) => { p.tracks[t].vol = -10 - i; p.tracks[t].muted = i > 0; p.tracks[t].solo = true; });
    expect(columnVol(p, c)).toBe(-10);
    expect(columnMuted(p, c)).toBe(false);
    expect(columnSolo(p, c)).toBe(true);
  });
});

describe('edits of the folded clip', () => {
  it('colour, copy and delete are one undo step each', () => {
    const s = new Store(plainProject());
    const { tracks } = beatOf(s.get());
    const start = JSON.stringify(s.get());
    s.setTrackColors(tracks, 7);
    expect(tracks.map((t) => s.get().tracks[t].color)).toEqual([7, 7, 7]);
    s.undo();
    expect(JSON.stringify(s.get())).toBe(start);
    const to = s.duplicateClips(tracks, 0);
    expect(tracks.every((t) => s.get().patterns[to].has[t])).toBe(true);
    s.undo();
    s.deleteClips(tracks, 0);
    expect(tracks.some((t) => s.get().patterns[0].has[t])).toBe(false);
    s.undo();
    expect(JSON.stringify(s.get())).toBe(start);
  });
  it('a copy takes the follow actions along', () => {
    const s = new Store(plainProject());
    s.setFollow(1, 0, { action: 'next', bars: 4, chance: 1 });
    const to = s.duplicateClips([0, 1, 2], 0);
    expect(s.get().patterns[to].follow?.[1]?.action).toBe('next');
    expect(s.get().patterns[to].follow?.[0] ?? null).toBe(null);
  });
});

describe('the choice', () => {
  it('is spread until folded, and kept on the device', () => {
    const box = new Map<string, string>();
    const st = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    expect(readFolded(st)).toBe(false);
    writeFolded(st, true);
    expect(box.get(KIT_KEY)).toBe('folded');
    expect(readFolded(st)).toBe(true);
    writeFolded(st, false);
    expect(readFolded(st)).toBe(false);
  });
  it('starts the way the screen asks for, until someone chooses', () => {
    const box = new Map<string, string>();
    const st = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    expect(readFolded(st, true)).toBe(true);
    writeFolded(st, false);
    expect(readFolded(st, true)).toBe(false);
  });
  it('survives blocked storage', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(readFolded(bad)).toBe(false);
    expect(readFolded(bad, true)).toBe(true);
    expect(readFolded(null)).toBe(false);
    expect(() => writeFolded(bad, true)).not.toThrow();
  });
});

describe('which way the grid of a computer lies', () => {
  it('has the tracks on the left until someone turns it, and remembers that', () => {
    const box = new Map<string, string>();
    const st = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    expect(readAcross(st)).toBe(true);
    writeAcross(st, false);
    expect(readAcross(st)).toBe(false);
    writeAcross(st, true);
    expect(readAcross(st)).toBe(true);
    expect(readAcross(null)).toBe(true);
  });
});
