import { describe, expect, it } from 'vitest';
import { defaultProject } from '../src/model';
import { routeMidi } from '../src/live/input';
import { columns } from '../src/simple';
import { Store } from '../src/store/store';
import { addBeat, kitTracks, NEW_TRACKS } from '../src/tracks';
import { plainProject } from './fixtures';

const clapOf = (s: Store) => s.get().tracks.findIndex((t) => t.name === 'Clap');

describe('the clap', () => {
  it('ships in a new beat between the snare and the hat, with its clip empty', () => {
    const p = defaultProject();
    expect(p.tracks.map((t) => t.name)).toEqual(['Kick', 'Snare', 'Clap', 'Hat', 'Bass', 'Lead', 'Chord', 'Bell', 'Sample']);
    expect(p.tracks[2]).toMatchObject({ kind: 'snare', preset: 'clapx' });
    expect(p.patterns.every((pt) => pt.steps.length === 9 && pt.has.length === 9 && pt.trackLen.length === 9)).toBe(true);
    expect(p.patterns[0].has).toEqual([true, true, false, true, true, false, true, false, false]);
    // every clip that is there holds notes and the empty ones hold none
    p.patterns[0].steps.forEach((row, t) => expect(row.some((s) => s.on), p.tracks[t].name).toBe(p.patterns[0].has[t]));
    expect(p.patterns[0].steps[4][0].notes).toEqual([33]);
  });

  it('keeps its sound when the kit changes; the first snare always follows the kit', () => {
    const s = new Store();
    s.applyKit('808');
    expect(s.get().tracks.slice(0, 4).map((t) => t.preset)).toEqual(['808', '808', 'clapx', '808']);
    s.setPreset(1, 'rim');
    s.applyKit('tech');
    expect(s.get().tracks.slice(0, 4).map((t) => t.preset)).toEqual(['tech', 'tech', 'clapx', 'tech']);
  });

  it('a second drum on a kit sound follows the kit', () => {
    const s = new Store(plainProject());
    s.addTrack('hat');
    expect(kitTracks(s.get().tracks)).toEqual([0, 1, 2, 8]);
    s.setPreset(8, 'open');
    expect(kitTracks(s.get().tracks)).toEqual([0, 1, 2]);
  });

  it('can be added to an old project, and comes with a new Beat in one undo step', () => {
    expect(NEW_TRACKS.map((k) => k.id)).toEqual(['kick', 'snare', 'hat', 'clap', 'rim', 'tom', 'conga', 'open', 'ride', 'crash', 'shaker', 'cowbell', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    const s = new Store(plainProject());
    s.addTrack('clap');
    expect(s.get().tracks[8]).toMatchObject({ name: 'Clap', kind: 'snare', preset: 'clapx' });
    expect(columns(s.get())[0].tracks).toEqual([0, 1, 2, 8]);
    s.addBeat();
    expect(s.get().tracks.slice(9).map((t) => t.name)).toEqual(['Kick 2', 'Snare 2', 'Clap 2', 'Hat 2']);
    s.undo();
    expect(s.get().tracks.length).toBe(9);
    const full = defaultProject();
    expect(addBeat(full)).toBe(true); // 13
    expect(addBeat(full)).toBe(false); // no room for all four: nothing is added
    expect(full.tracks.length).toBe(13);
  });

  it('answers the hand clap note of a MIDI drum kit, or the snare does when there is no clap', () => {
    const clap = { type: 'note' as const, on: true, note: 39, vel: 1, channel: 10 };
    const s = new Store();
    expect(routeMidi(s.get(), 0, clap)?.track).toBe(clapOf(s));
    expect(routeMidi(s.get(), 0, { ...clap, note: 38 })?.track).toBe(1);
    expect(routeMidi(plainProject(), 0, clap)?.track).toBe(1);
    // a beat made with the older clap sound
    s.setPreset(clapOf(s), 'clap');
    expect(routeMidi(s.get(), 0, clap)?.track).toBe(clapOf(s));
  });
});
