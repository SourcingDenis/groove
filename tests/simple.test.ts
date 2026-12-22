import { describe, expect, it } from 'vitest';
import { defaultProject, track } from '../src/model';
import { clipLen, clipTap, columnOf, columns, fitRows, followPage, hasClip, nextZoom, padNotes, rollRows, stepWidth, thumb, usedScenes, frameRows } from '../src/simple';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

describe('simple interface: columns', () => {
  it('folds the drum tracks into one Beat column and keeps the rest in order', () => {
    const p = plainProject();
    const cols = columns(p);
    expect(cols.map((c) => c.kind)).toEqual(['beat', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    expect(cols[0].tracks).toEqual([0, 1, 2]);
    expect(columnOf(cols, 2)?.id).toBe('beat');
    expect(columnOf(cols, 3)?.tracks).toEqual([3]);
  });

  it('a drum track added later joins the Beat column', () => {
    const p = plainProject();
    p.tracks.push(track('Hat 2', 'hat', -18));
    expect(columns(p)[0].tracks).toEqual([0, 1, 2, 8]);
  });

  it('a project with no drums has no Beat column', () => {
    const p = plainProject();
    p.tracks = p.tracks.filter((t) => !['kick', 'snare', 'hat'].includes(t.kind));
    expect(columns(p).some((c) => c.kind === 'beat')).toBe(false);
  });

  it('Beat has a clip when any drum does', () => {
    const p = plainProject();
    const beat = columns(p)[0];
    expect(hasClip(p, beat, 0)).toBe(true);
    expect(hasClip(p, beat, 1)).toBe(false);
    p.patterns[1].has[2] = true;
    expect(hasClip(p, beat, 1)).toBe(true);
  });
});

describe('simple interface: roll and thumbnails', () => {
  it('Beat rows are the drums, hat on top', () => {
    const p = plainProject();
    expect(rollRows(p, columns(p)[0], 0, true).map((r) => r.label)).toEqual(['Hat', 'Snare', 'Kick']);
  });

  it('melodic rows run high to low and include the clip notes', () => {
    const p = plainProject();
    const bass = columns(p)[1];
    const rows = rollRows(p, bass, 0, true);
    expect(rows[0].note!).toBeGreaterThan(rows[rows.length - 1].note!);
    const fit = fitRows(p, rows, 0);
    expect(fit.length).toBe(1);
    expect(fit[0].note).toBe(p.patterns[0].steps[3][0].notes[0]);
  });

  it('thumbnails sit inside the cell', () => {
    const p = plainProject();
    for (const c of columns(p)) for (const b of thumb(p, c, 0)) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(1);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(1);
    }
    expect(thumb(p, columns(p)[0], 0).length).toBe(4 + 2 + 8);
  });

  it('pads play notes on melodic tracks and nothing on drums', () => {
    const p = plainProject();
    expect(padNotes(p, 0, 0)).toEqual([]);
    expect(padNotes(p, 3, 0).length).toBe(1);
    expect(padNotes(p, 5, 0).length).toBe(3);
    expect(padNotes(p, 3, 1)[0]).toBeGreaterThan(padNotes(p, 3, 0)[0]);
  });
});

describe('simple interface: store groups', () => {
  it('creates, duplicates and deletes the Beat clip as one undo step each', () => {
    const s = new Store(plainProject());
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
    const s = new Store(plainProject());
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
    const p = plainProject();
    expect(columnVol(p, columns(p)[0])).toBe(-4);
    expect(shiftVols([-4, -8, -18], -4, -1)).toEqual([-1, -5, -15]);
    expect(shiftVols([-4, -8], -4, 10)).toEqual([6, 6]);
    expect(shiftVols([-4, -8], -4, -60)).toEqual([-60, -60]);
    // up from silence: the tracks come back together
    expect(shiftVols([-60, -60], -60, -20)).toEqual([-20, -20]);
  });
});

describe('simple interface: the rows of a song', () => {
  it('lists the scenes that hold a clip, in order', () => {
    const s = new Store(plainProject());
    expect(usedScenes(s.get())).toEqual([0]); // the default project has one beat
    s.selectPattern(2);
    s.toggleStep(3, 0);
    s.selectPattern(5);
    s.toggleStep(0, 4);
    expect(usedScenes(s.get())).toEqual([0, 2, 5]);
  });

  it('is empty for a project with no clips', () => {
    const p = plainProject();
    p.patterns.forEach((pt) => pt.has.fill(false));
    expect(usedScenes(p)).toEqual([]);
  });
});

describe('simple interface: taps on the grid', () => {
  it('a clip opens on the second tap, whoever started it', () => {
    expect(clipTap({ has: true, chosen: false, on: false })).toBe('launch');
    expect(clipTap({ has: true, chosen: false, on: true })).toBe('pick');
    expect(clipTap({ has: true, chosen: true, on: true })).toBe('open');
  });
  it('an empty slot opens at once', () => {
    expect(clipTap({ has: false, chosen: false, on: false })).toBe('open');
  });
});

describe('simple interface: zoom and following the playhead', () => {
  it('goes from a bar to half a bar to the whole clip and back', () => {
    expect(nextZoom('bar')).toBe('half');
    expect(nextZoom('half')).toBe('fit');
    expect(nextZoom('fit')).toBe('bar');
  });
  it('steps are wide enough for a thumb at half a bar', () => {
    expect(stepWidth('bar', 346, 64)).toBe(21);
    expect(stepWidth('half', 346, 64)).toBe(43);
    expect(stepWidth('fit', 346, 32)).toBe(10);
    expect(stepWidth('bar', 276, 16)).toBe(20);
  });
  it('turns whole bars, or half bars when a bar does not fit', () => {
    expect(followPage(15, 16.4)).toBe(0);
    expect(followPage(16, 16.4)).toBe(16);
    expect(followPage(13, 8.2)).toBe(8);
  });
});

describe('framing a take on the roll', () => {
  it('stays when the take is in view, centres one that fits, and prefers the crowd to a stray note', () => {
    expect(frameRows([2, 3], 44, 220, 44)).toBe(44);
    expect(frameRows([10, 11], 44, 220, 0)).toBe(374);
    expect(frameRows([1, 20, 21, 22, 22], 44, 220, 0)).toBe(880);
    expect(frameRows([], 44, 220, 7)).toBe(7);
  });
});
