import { describe, expect, it } from 'vitest';
import { defaultProject, track } from '../src/model';
import { clipLen, clipTap, columnOf, columns, fitRows, followPage, hasClip, nextZoom, padNotes, rollRows, stepWidth, thumb, usedScenes, frameRows } from '../src/simple';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

describe('simple interface: columns', () => {
  it('gives every track a column of its own, the drums too', () => {
    const p = plainProject();
    const cols = columns(p);
    expect(cols.map((c) => c.kind)).toEqual(['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    expect(cols.map((c) => c.tracks)).toEqual(p.tracks.map((_, i) => [i]));
    expect(columnOf(cols, 2)?.id).toBe('t2');
  });

  it('a drum track added later is one more column', () => {
    const p = plainProject();
    p.tracks.push(track('Hat 2', 'hat', -18));
    expect(columns(p)[8]).toMatchObject({ kind: 'hat', tracks: [8], name: 'Hat 2' });
  });

  it('a drum has a clip when it holds one itself, whatever the other drums do', () => {
    const p = plainProject();
    const [kick, , hat] = columns(p);
    expect(hasClip(p, kick, 0)).toBe(true);
    p.patterns[1].has[2] = true;
    expect(hasClip(p, hat, 1)).toBe(true);
    expect(hasClip(p, kick, 1)).toBe(false);
  });
});

describe('simple interface: roll and thumbnails', () => {
  it('a drum opens with the whole kit, itself on top', () => {
    const p = plainProject();
    expect(rollRows(p, columns(p)[0], 0, true).map((r) => r.label)).toEqual(['Kick', 'Snare', 'Hat']);
    expect(rollRows(p, columns(p)[2], 0, true).map((r) => r.label)).toEqual(['Hat', 'Kick', 'Snare']);
  });

  it('melodic rows run high to low and include the clip notes', () => {
    const p = plainProject();
    const bass = columns(p)[3];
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
    expect(columns(p).slice(0, 3).map((c) => thumb(p, c, 0).length)).toEqual([4, 2, 8]);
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
  it('creates, duplicates and deletes the clips of a group as one undo step each', () => {
    const s = new Store(plainProject());
    const beat = { ...columns(s.get())[0], tracks: [0, 1, 2] };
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
    const bass = columns(s.get())[3];
    s.setClipLen(bass.tracks, 0, 32);
    expect(s.get().patterns[0].length).toBe(32);
    expect(clipLen(s.get(), bass, 0)).toBe(32);
    expect(s.get().patterns[0].trackLen[0]).toBe(16);
    s.setClipLen(bass.tracks, 0, 16);
    expect(s.get().patterns[0].length).toBe(16);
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
