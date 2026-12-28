import { describe, expect, it } from 'vitest';
import { liveSet } from '../src/export/als/als';
import { migrate, type ArrBlock } from '../src/model';
import { duplicatePart, removePart, resizePart } from '../src/parts';
import { autoRisers, cleanRisers, riserAt, riserSamples, riserStart } from '../src/risers';
import { Store } from '../src/store/store';
import { trackIdeas } from '../src/trackideas';
import { plainProject } from './fixtures';

const b = (track: number, start: number, bars: number): ArrBlock => ({ track, scene: 0, start, bars });

describe('risers', () => {
  it('stay inside the timeline and never overlap', () => {
    expect(cleanRisers([{ bar: 3, bars: 4 }, { bar: 1, bars: 4 }, { bar: -1, bars: 1 }, { bar: 4, bars: 0 }])).toEqual([{ bar: 1, bars: 2 }, { bar: 3, bars: 2 }]);
    expect(riserStart({ bar: 7, bars: 4 })).toBe(4);
    expect(riserAt([{ bar: 7, bars: 2 }], 6)).toEqual({ bar: 7, bars: 2 });
    expect(riserAt([{ bar: 7, bars: 2 }], 8)).toBeUndefined();
  });

  it('go to the end of a break and before a big entry', () => {
    const p = plainProject();
    // kick (0) drops out for bars 8..15; two more instruments arrive at bar 24
    const arr = [b(0, 0, 8), b(1, 0, 32), b(0, 16, 16), b(2, 24, 8), b(3, 24, 8)];
    expect(autoRisers({ arr, tracks: p.tracks })).toEqual([{ bar: 15, bars: 4 }, { bar: 23, bars: 2 }]);
  });

  it('come with every ready-made track', () => {
    for (const idea of trackIdeas(plainProject())) expect(idea.risers.length, idea.id).toBeGreaterThan(0);
  });

  it('have a pit to rise out of, also without a single melodic instrument', () => {
    const p = plainProject();
    p.patterns.forEach((pt) => pt.steps.forEach((row, t) => {
      if (!['kick', 'snare', 'hat', 'bass'].includes(p.tracks[t].kind)) row.forEach((s) => (s.on = false));
    }));
    for (const seed of [0, 1, 2]) {
      const idea = trackIdeas(p, seed).find((i) => i.id === 'drop')!;
      const start = idea.marks.find((m) => m.label === 'Break')!.bar;
      const end = idea.marks.find((m) => m.bar > start)!.bar;
      expect(idea.arr.some((x) => p.tracks[x.track].kind === 'kick' && x.start < end && x.start + x.bars > start), `seed ${seed}`).toBe(false);
      expect(idea.risers.some((r) => r.bar === end - 1), `seed ${seed}`).toBe(true);
    }
  });

  it('swell to the end, stop on silence and sound the same every time', () => {
    const a = riserSamples(2, 44100);
    const peak = (from: number, to: number) => a.slice(from, to).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(a.length).toBe(88200);
    expect(peak(70000, 88000)).toBeGreaterThan(5 * peak(0, 10000));
    expect(peak(0, a.length)).toBeLessThan(1);
    expect(a[a.length - 1]).toBe(0);
    expect(riserSamples(2, 44100)).toEqual(a);
  });

  it('are saved, undone and cleared with the timeline', () => {
    const s = new Store(plainProject());
    s.arrAppendScene(0);
    s.arrSetRisers([{ bar: 0, bars: 1 }]);
    expect(migrate(JSON.parse(JSON.stringify(s.get())))!.risers).toEqual([{ bar: 0, bars: 1 }]);
    s.undo();
    expect(s.get().risers).toBeUndefined();
    s.redo();
    s.arrClear();
    expect(s.get().risers).toBeUndefined();
  });

  it('move with the parts of the phone', () => {
    const p = { ...plainProject(), arr: [b(0, 0, 8), b(1, 8, 8)], risers: [{ bar: 7, bars: 2 }, { bar: 15, bars: 1 }] };
    const edit = (r: ReturnType<typeof removePart>) => (typeof r === 'string' ? r : r.risers);
    expect(edit(removePart(p, 0))).toEqual([{ bar: 7, bars: 1 }]);
    expect(edit(duplicatePart(p, 0))).toEqual([{ bar: 7, bars: 2 }, { bar: 15, bars: 2 }, { bar: 23, bars: 1 }]);
    expect(edit(resizePart(p, 0, 12))).toEqual([{ bar: 11, bars: 2 }, { bar: 19, bars: 1 }]);
    expect(edit(resizePart(p, 0, 4))).toEqual([{ bar: 3, bars: 2 }, { bar: 11, bars: 1 }]);
  });

  it('have a track of their own in the Live set', () => {
    const p = plainProject();
    const sample = { file: 'Risers.wav', size: 100, crc: 1, frames: 44100, rate: 44100, beats: 16 };
    const xml = liveSet(p, { song: new Map(), loops: new Map(), risers: sample }, 'x Project');
    expect(xml).toContain('Risers.wav');
    expect(liveSet(p, { song: new Map(), loops: new Map() }, 'x Project')).not.toContain('Risers');
  });
});
