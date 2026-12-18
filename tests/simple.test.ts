import { describe, expect, it } from 'vitest';
import { defaultProject, track } from '../src/model';
import { clipLen, columnOf, columns, fitRows, hasClip, padNotes, rollRows, thumb } from '../src/simple';
import { Store } from '../src/store/store';

describe('simple interface: columns', () => {
  it('folds the drum tracks into one Beat column and keeps the rest in order', () => {
    const p = defaultProject();
    const cols = columns(p);
    expect(cols.map((c) => c.kind)).toEqual(['beat', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    expect(cols[0].tracks).toEqual([0, 1, 2]);
    expect(columnOf(cols, 2)?.id).toBe('beat');
    expect(columnOf(cols, 3)?.tracks).toEqual([3]);
  });

  it('a drum track added later joins the Beat column', () => {
    const p = defaultProject();
    p.tracks.push(track('Hat 2', 'hat', -18));
    expect(columns(p)[0].tracks).toEqual([0, 1, 2, 8]);
  });

  it('a project with no drums has no Beat column', () => {
    const p = defaultProject();
    p.tracks = p.tracks.filter((t) => !['kick', 'snare', 'hat'].includes(t.kind));
    expect(columns(p).some((c) => c.kind === 'beat')).toBe(false);
  });

  it('Beat has a clip when any drum does', () => {
    const p = defaultProject();
    const beat = columns(p)[0];
    expect(hasClip(p, beat, 0)).toBe(true);
    expect(hasClip(p, beat, 1)).toBe(false);
    p.patterns[1].has[2] = true;
    expect(hasClip(p, beat, 1)).toBe(true);
  });
});

describe('simple interface: roll and thumbnails', () => {
  it('Beat rows are the drums, hat on top', () => {
    const p = defaultProject();
    expect(rollRows(p, columns(p)[0], 0, true).map((r) => r.label)).toEqual(['Hat', 'Snare', 'Kick']);
  });

  it('melodic rows run high to low and include the clip notes', () => {
    const p = defaultProject();
    const bass = columns(p)[1];
    const rows = rollRows(p, bass, 0, true);
    expect(rows[0].note!).toBeGreaterThan(rows[rows.length - 1].note!);
    const fit = fitRows(p, rows, 0);
    expect(fit.length).toBe(1);
    expect(fit[0].note).toBe(p.patterns[0].steps[3][0].notes[0]);
  });

  it('thumbnails sit inside the cell', () => {
    const p = defaultProject();
    for (const c of columns(p)) for (const b of thumb(p, c, 0)) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(1);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(1);
    }
    expect(thumb(p, columns(p)[0], 0).length).toBe(4 + 2 + 8);
  });

  it('pads play notes on melodic tracks and nothing on drums', () => {
    const p = defaultProject();
    expect(padNotes(p, 0, 0)).toEqual([]);
    expect(padNotes(p, 3, 0).length).toBe(1);
    expect(padNotes(p, 5, 0).length).toBe(3);
    expect(padNotes(p, 3, 1)[0]).toBeGreaterThan(padNotes(p, 3, 0)[0]);
  });
});

describe('simple interface: store groups', () => {
  it('creates, duplicates and deletes the Beat clip as one undo step each', () => {
    const s = new Store(defaultProject());
    const beat = columns(s.get())[0];
    s.createClips(beat.tracks, 2);
    expect(beat.tracks.every((t) => s.get().patterns[2].has[t])).toBe(true);
    s.undo();
    expect(beat.tracks.some((t) => s.get().patterns[2].has[t])).toBe(false);

    const to = s.duplicateClips(beat.tracks, 0);
    expect(to).toBe(1);
    expect(s.get().patterns[1].steps[0][4].on).toBe(true);
    s.deleteClips(beat.tracks, 1);
    expect(hasClip(s.get(), beat, 1)).toBe(false);
  });

  it('a longer clip grows the scene, and the scene shrinks back', () => {
    const s = new Store(defaultProject());
    const bass = columns(s.get())[1];
    s.setClipLen(bass.tracks, 0, 32);
    expect(s.get().patterns[0].length).toBe(32);
    expect(clipLen(s.get(), bass, 0)).toBe(32);
    expect(s.get().patterns[0].trackLen[0]).toBe(16);
    s.setClipLen(bass.tracks, 0, 16);
    expect(s.get().patterns[0].length).toBe(16);
  });
});

describe('simple interface: mixer', () => {
  it('a column fader moves every drum by the same amount', async () => {
    const { shiftVols, columnVol } = await import('../src/simple');
    const p = defaultProject();
    expect(columnVol(p, columns(p)[0])).toBe(-4);
    expect(shiftVols([-4, -8, -18], -4, -1)).toEqual([-1, -5, -15]);
    expect(shiftVols([-4, -8], -4, 10)).toEqual([6, 6]);
    expect(shiftVols([-4, -8], -4, -60)).toEqual([-60, -60]);
    // up from silence: the tracks come back together
    expect(shiftVols([-60, -60], -60, -20)).toEqual([-20, -20]);
  });
});

import { anchorScroll, pinchZoom } from '../src/simple';

describe('pinch zoom', () => {
  it('follows the distance between the fingers, within the limits', () => {
    expect(pinchZoom(1, 100, 200, 0.5, 4)).toBe(2);
    expect(pinchZoom(1, 100, 50, 0.5, 4)).toBe(0.5);
    expect(pinchZoom(2, 100, 400, 0.5, 4)).toBe(4);
    expect(pinchZoom(1, 0, 80, 0.5, 4)).toBe(1);
  });
  it('keeps the step under the fingers in place', () => {
    // step 8 sat at x = 200 with 20 px cells and a 44 px label: scroll 8*20+44-200 = 4
    expect(anchorScroll(8, 20, 200, 44)).toBe(4);
    expect(anchorScroll(8, 40, 200, 44)).toBe(164);
    expect(anchorScroll(0, 20, 200, 44)).toBe(0);
  });
});
