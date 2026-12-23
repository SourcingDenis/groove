import { describe, expect, it } from 'vitest';
import { routeMidi } from '../src/live/input';
import { getPreset } from '../src/presets';
import { columns, rollRows } from '../src/simple';
import { Store } from '../src/store/store';
import { beatTracks, NEW_DRUMS } from '../src/tracks';
import { plainProject } from './fixtures';

describe('drums as channels of their own', () => {
  it('every drum can be added, starts on its own sound, and has a column of its own', () => {
    for (const d of NEW_DRUMS) {
      const s = new Store(plainProject());
      s.addTrack(d.id);
      const t = s.get().tracks[8];
      expect(getPreset(t.kind, t.preset).id, d.id).toBe(t.preset);
      expect(['kick', 'snare', 'hat']).toContain(t.kind);
      // only a real kick may trigger the sidechain
      if (d.id !== 'kick') expect(t.kind).not.toBe('kick');
      expect(columns(s.get())[8].tracks).toEqual([8]);
    }
  });

  it('a kit change leaves them alone', () => {
    const s = new Store(plainProject());
    s.addTrack('tom');
    s.addTrack('crash');
    s.applyKit('808x');
    expect(s.get().tracks.slice(8).map((t) => t.preset)).toEqual(['tomx', 'crashx']);
  });

  it('a drum opens with the rest of the kit under it', () => {
    const s = new Store(plainProject());
    s.addTrack('tom');
    const at = (c: number) => rollRows(s.get(), columns(s.get())[c], 0, true).map((r) => r.track);
    expect(at(0)).toEqual([0, 1, 2, 8]);
    expect(at(8)).toEqual([8, 0, 1, 2]);
    // a synth keeps to itself
    expect(new Set(at(3))).toEqual(new Set([3]));
  });

  it('a written beat goes to one of each drum of the kit, not to the crash', () => {
    const s = new Store(plainProject());
    (['clap', 'open', 'crash', 'hat'] as const).forEach((d) => s.addTrack(d));
    expect(beatTracks(s.get().tracks)).toEqual([0, 1, 2, 8, 9]);
  });

  it('a MIDI kit plays the drum that has a channel, else its nearest relative', () => {
    const s = new Store(plainProject());
    const at = (note: number) => routeMidi(s.get(), 0, { on: true, note, vel: 1, channel: 10 })?.track;
    expect(at(46)).toBe(2);
    expect(at(45)).toBeUndefined();
    s.addTrack('open');
    s.addTrack('tom');
    expect(at(46)).toBe(8);
    expect(at(42)).toBe(2);
    expect(at(45)).toBe(9);
  });
});
