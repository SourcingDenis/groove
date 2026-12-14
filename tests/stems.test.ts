import { describe, expect, it } from 'vitest';
import { defaultProject } from '../src/model';
import { stemName, stemTracks } from '../src/export/stems';

describe('stems', () => {
  it('names files with a number and a safe track name', () => {
    expect(stemName(0, 'Kick')).toBe('01-Kick.wav');
    expect(stemName(11, 'a/b:c?')).toBe('12-a b c.wav');
    expect(stemName(2, '  ')).toBe('03-Track.wav');
  });

  it('picks audible tracks that hold a clip in the current scene', () => {
    const p = defaultProject();
    const pt = p.patterns[p.current];
    pt.has = pt.has.map((_, i) => i < 3);
    pt.steps.forEach((row, i) => row.forEach((s) => { s.on = i < 3 && s.on; }));
    expect(stemTracks(p)).toEqual([0, 1, 2]);
    p.tracks[1].muted = true;
    expect(stemTracks(p)).toEqual([0, 2]);
    p.tracks[2].solo = true;
    expect(stemTracks(p)).toEqual([2]);
  });

  it('uses the arrangement when there is one', () => {
    const p = defaultProject();
    const pt = p.patterns[0];
    pt.has = pt.has.map(() => true);
    p.arr = [{ track: 4, scene: 0, start: 0, bars: 1 }];
    expect(stemTracks(p)).toEqual([4]);
  });
});
