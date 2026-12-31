import { describe, expect, it } from 'vitest';
import { CLIP_COLORS, defaultProject, hit } from '../src/model';
import { columns, timeline } from '../src/simple';
import { addTrack, freeColor } from '../src/tracks';

describe('the colour of a new track', () => {
  it('is one that no track has, while there are any', () => {
    const p = defaultProject();
    while (p.tracks.length < CLIP_COLORS) addTrack(p, 'lead');
    expect(new Set(p.tracks.map((t) => t.color)).size).toBe(CLIP_COLORS);
  });
  it('is the rarest one after that', () => {
    const p = defaultProject();
    p.tracks = Array.from({ length: CLIP_COLORS + 1 }, (_, i) => ({ ...p.tracks[0], color: i % CLIP_COLORS }));
    expect(freeColor(p)).toBe(1);
  });
});

describe('a clip on the timeline', () => {
  it('draws a drum as one line along the whole loop', () => {
    const p = defaultProject();
    const kick = columns(p)[0];
    const pt = p.patterns[1];
    pt.length = 32;
    pt.trackLen[0] = 32;
    pt.steps[0] = Array.from({ length: 32 }, (_, i) => (i === 0 || i === 16 ? hit() : { ...hit(), on: false }));
    expect(timeline(p, kick, 1)).toEqual([{ x: 0, y: 0.5, w: 1 / 32 }, { x: 0.5, y: 0.5, w: 1 / 32 }]);
  });
});
