import { describe, expect, it } from 'vitest';
import { defaultProject } from '../src/model';
import { routeMidi } from '../src/live/input';
import { columns } from '../src/simple';
import { Store } from '../src/store/store';
import { addBeat, kitTracks, NEW_TRACKS, MAX_TRACKS } from '../src/tracks';
import { plainProject } from './fixtures';

const clapOf = (s: Store) => s.get().tracks.findIndex((t) => t.name === 'Clap');

describe('the clap', () => {
  it('ships in a new beat after the snare, and doubles its backbeat there', () => {
    const p = defaultProject();
    expect(p.tracks.map((t) => t.name)).toEqual(['Kick', 'Closed hat', 'Open hat', 'Snare', 'Clap', 'Tom', 'Bass', 'Lead', 'Chord', 'Bell', 'Sample']);
    expect(p.tracks[4]).toMatchObject({ kind: 'snare', preset: 'clapx' });
    expect(p.patterns.every((pt) => pt.steps.length === 11 && pt.has.length === 11 && pt.trackLen.length === 11)).toBe(true);
    expect(p.patterns[0].has).toEqual([true, true, true, true, true, true, true, false, true, false, false]);
    // every clip that is there holds notes and the empty ones hold none
    p.patterns[0].steps.forEach((row, t) => expect(row.some((s) => s.on), p.tracks[t].name).toBe(p.patterns[0].has[t]));
    expect(p.patterns[0].steps[6][0].notes).toEqual([33]);
  });

  it('keeps its sound when the kit changes; the first snare always follows the kit', () => {
    const s = new Store();
    s.applyKit('808');
    expect(s.get().tracks.slice(0, 6).map((t) => t.preset)).toEqual(['808', '808', 'openx', '808', 'clapx', 'tomx']);
    s.setPreset(3, 'rim');
    s.applyKit('tech');
    expect(s.get().tracks.slice(0, 6).map((t) => t.preset)).toEqual(['tech', 'tech', 'openx', 'tech', 'clapx', 'tomx']);
  });

  it('a second drum on a kit sound follows the kit', () => {
    const s = new Store(plainProject());
    s.addTrack('hat');
    expect(kitTracks(s.get().tracks)).toEqual([0, 1, 2, 8]);
    s.setPreset(8, 'open');
    expect(kitTracks(s.get().tracks)).toEqual([0, 1, 2]);
  });

  it('can be added to an old project, and comes with a new kit in one undo step', () => {
    expect(NEW_TRACKS.map((k) => k.id)).toEqual(['kick', 'hat', 'open', 'snare', 'clap', 'tom', 'rim', 'conga', 'ride', 'crash', 'shaker', 'cowbell', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    const s = new Store(plainProject());
    s.addTrack('clap');
    expect(s.get().tracks[8]).toMatchObject({ name: 'Clap', kind: 'snare', preset: 'clapx' });
    expect(columns(s.get())[8]).toMatchObject({ name: 'Clap', tracks: [8] });
    s.addBeat();
    expect(s.get().tracks.slice(9).map((t) => t.name)).toEqual(['Kick 2', 'Closed hat', 'Open hat', 'Snare 2', 'Clap 2', 'Tom']);
    s.undo();
    expect(s.get().tracks.length).toBe(9);
    const full = plainProject();
    while (full.tracks.length + 6 <= MAX_TRACKS) expect(addBeat(full)).toBe(true);
    const n = full.tracks.length;
    expect(MAX_TRACKS - n).toBeGreaterThan(0);
    expect(addBeat(full)).toBe(false); // no room for all six: nothing is added
    expect(full.tracks.length).toBe(n);
  });

  it('answers the hand clap note of a MIDI drum kit, or the snare does when there is no clap', () => {
    const clap = { type: 'note' as const, on: true, note: 39, vel: 1, channel: 10 };
    const s = new Store();
    expect(routeMidi(s.get(), 0, clap)?.track).toBe(clapOf(s));
    expect(routeMidi(s.get(), 0, { ...clap, note: 38 })?.track).toBe(3);
    expect(routeMidi(plainProject(), 0, clap)?.track).toBe(1);
    // a beat made with the older clap sound
    s.setPreset(clapOf(s), 'clap');
    expect(routeMidi(s.get(), 0, clap)?.track).toBe(clapOf(s));
  });
});
