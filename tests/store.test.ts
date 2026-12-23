import { describe, expect, it } from 'vitest';
import { holdsNotes, newClipScene } from '../src/engine/sequencer';
import { genTracks } from '../src/lab/build';
import { Store } from '../src/store/store';

describe('Store', () => {
  it('toggles a step and undoes/redoes it', () => {
    const s = new Store(plainProject());
    const before = s.get().patterns[0].steps[2][1].on;
    s.toggleStep(2, 1);
    expect(s.get().patterns[0].steps[2][1].on).toBe(!before);
    s.undo();
    expect(s.get().patterns[0].steps[2][1].on).toBe(before);
    s.redo();
    expect(s.get().patterns[0].steps[2][1].on).toBe(!before);
  });

  it('gives bass steps a default note', () => {
    const s = new Store(plainProject());
    s.toggleStep(3, 1);
    expect(s.get().patterns[0].steps[3][1].notes.length).toBe(1);
  });

  it('does not record bpm / mute in undo history', () => {
    const s = new Store(plainProject());
    s.setBpm(140);
    s.toggleMute(0);
    expect(s.canUndo).toBe(false);
  });

  it('clamps bpm', () => {
    const s = new Store(plainProject());
    s.setBpm(9999);
    expect(s.get().bpm).toBe(300);
    s.setBpm(1);
    expect(s.get().bpm).toBe(30);
  });

  it('copies and pastes a pattern but keeps the target name', () => {
    const s = new Store(plainProject());
    s.copyPattern();
    s.selectPattern(4);
    s.pastePattern();
    const p = s.get();
    expect(p.patterns[4].steps).toEqual(p.patterns[0].steps);
    expect(p.patterns[4].name).toBe('Lift');
  });

  it('clears a pattern', () => {
    const s = new Store(plainProject());
    s.clearPattern();
    expect(s.get().patterns[0].steps.flat().some((x) => x.on)).toBe(false);
  });

  it('does not mutate earlier snapshots', () => {
    const s = new Store(plainProject());
    const snap = s.get();
    s.toggleStep(0, 1);
    expect(snap.patterns[0].steps[0][1].on).toBe(false);
  });
});

describe('Store: sound, sampler', () => {
  it('places the chosen slice when a sampler step is switched on', () => {
    const s = new Store(plainProject());
    s.toggleStep(7, 2, 5);
    expect(s.get().patterns[0].steps[7][2]).toMatchObject({ on: true, notes: [5] });
  });

  it('edits params and mix without undo entries', () => {
    const s = new Store(plainProject());
    s.setParam(0, 'tune', 3);
    s.setMix(1, 'sendB', 0.7);
    expect(s.get().tracks[0].params.tune).toBe(3);
    expect(s.get().tracks[1].sendB).toBe(0.7);
    expect(s.canUndo).toBe(false);
  });
});

import { noteName } from '../src/notes';

describe('Store: step properties', () => {
  it('a knob moved by hand is one undo step, other knob moves join none', () => {
    const s = new Store(plainProject());
    const v = s.get().tracks[0].vol;
    s.toggleStep(0, 1);
    s.setHand(true);
    s.setMix(0, 'vol', -5);
    s.setMix(0, 'vol', -9);
    s.setHand(false);
    s.setMix(0, 'pan', 0.5); // MIDI
    s.undo();
    expect(s.get().tracks[0].vol).toBe(v);
    s.redo();
    expect(s.get().tracks[0].vol).toBe(-9);
    s.undo();
    s.undo();
    expect(s.canUndo).toBe(false);
    s.setHand(true); // a press that moves nothing
    s.setHand(false);
    expect(s.canUndo).toBe(false);
  });

  it('sets step notes, switching the step on, and undoes in one go', () => {
    const s = new Store(plainProject());
    s.setStepNotes(3, 1, [43]);
    expect(s.get().patterns[0].steps[3][1]).toMatchObject({ on: true, notes: [43] });
    s.undo();
    expect(s.get().patterns[0].steps[3][1].on).toBe(false);
  });

  it('keeps chord notes sorted', () => {
    const s = new Store(plainProject());
    s.setStepNotes(3, 1, [67, 60, 64]);
    expect(s.get().patterns[0].steps[3][1].notes).toEqual([60, 64, 67]);
  });

  it('a switched-on step repeats the last notes you picked for that track', () => {
    const s = new Store(plainProject());
    s.setStepNotes(3, 5, [41]);
    s.toggleStep(3, 7);
    expect(s.get().patterns[0].steps[3][7].notes).toEqual([41]);
  });

  it('falls back to the default bass note', () => {
    const s = new Store(plainProject());
    s.toggleStep(3, 7);
    expect(s.get().patterns[0].steps[3][7].notes).toEqual([36]);
  });

  it('merges a slider drag into one undo entry', () => {
    const s = new Store(plainProject());
    s.toggleStep(0, 1);
    const before = s.get().patterns[0].steps[0][1].vel;
    for (const v of [0.8, 0.7, 0.6, 0.5]) s.setStep(0, 1, { vel: v });
    expect(s.get().patterns[0].steps[0][1].vel).toBe(0.5);
    s.undo(); // the whole drag
    expect(s.get().patterns[0].steps[0][1].vel).toBe(before);
    expect(s.get().patterns[0].steps[0][1].on).toBe(true); // the toggle is still its own entry
  });

  it('does not merge edits of different properties', () => {
    const s = new Store(plainProject());
    s.setStep(0, 2, { vel: 0.5 });
    s.setStep(0, 2, { prob: 0.5 });
    s.undo();
    expect(s.get().patterns[0].steps[0][2].prob).toBe(1);
    expect(s.get().patterns[0].steps[0][2].vel).toBe(0.5);
  });

  it('resets a step completely', () => {
    const s = new Store(plainProject());
    s.setStep(0, 0, { prob: 0.3, ratchet: 4 });
    s.resetStep(0, 0);
    expect(s.get().patterns[0].steps[0][0]).toEqual({ on: false, notes: [], vel: 0.9, prob: 1, ratchet: 1, nudge: 0 });
  });
});

describe('noteName', () => {
  it('names MIDI notes', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(36)).toBe('C2');
    expect(noteName(70)).toBe('A#4');
  });
});

import { chordNotes } from '../src/notes';
import { defaultProject } from '../src/model';
import { plainProject } from './fixtures';

describe('instruments', () => {
  it('has a pattern row for each track', () => {
    const p = plainProject();
    expect(p.tracks.map((t) => t.kind)).toEqual(['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell', 'sampler']);
    expect(p.patterns.every((pat) => pat.steps.length === 8)).toBe(true);
  });

  it('a new chord step gets a triad, a new lead step a single note', () => {
    const s = new Store(plainProject());
    s.toggleStep(5, 3);
    s.toggleStep(4, 3);
    expect(s.get().patterns[0].steps[5][3].notes).toEqual([60, 64, 67]);
    expect(s.get().patterns[0].steps[4][3].notes).toEqual([60]);
  });

  it('sets an arp mode with undo', () => {
    const s = new Store(plainProject());
    s.setArp(5, 'updown');
    expect(s.get().tracks[5].arp).toBe('updown');
    s.undo();
    expect(s.get().tracks[5].arp).toBe('off');
  });

  it('builds chords from a root', () => {
    expect(chordNotes(60, 'maj')).toEqual([60, 64, 67]);
    expect(chordNotes(57, 'm7')).toEqual([57, 60, 64, 67]);
    expect(chordNotes(60, 'sus4')).toEqual([60, 65, 67]);
  });
});

describe('Store: sidechain, swing', () => {
  it('ships ducking on bass and chord, none on kick', () => {
    const t = new Store(plainProject()).get().tracks;
    expect(t.map((x) => [x.kind, x.duck])).toEqual([
      ['kick', 0], ['snare', 0], ['hat', 0], ['bass', 0.5], ['lead', 0], ['chord', 0.6], ['bell', 0], ['sampler', 0],
    ]);
  });

  it('sets and clamps duck, release and swing without undo entries', () => {
    const s = new Store(plainProject());
    s.setDuck(3, 2);
    expect(s.get().tracks[3].duck).toBe(1);
    s.setDuck(3, -1);
    expect(s.get().tracks[3].duck).toBe(0);
    s.setDuckRelease(9);
    expect(s.get().duckRelease).toBe(0.5);
    s.setDuckRelease(0);
    expect(s.get().duckRelease).toBe(0.05);
    s.setSwing(1);
    expect(s.get().swing).toBe(0.6);
    s.setSwing(-1);
    expect(s.get().swing).toBe(0);
    expect(s.canUndo).toBe(false);
  });
});

describe('knob moves without undo', () => {
  it('leave the previous project untouched and share the patterns', () => {
    const s = new Store(plainProject());
    const before = s.get();
    const vol = before.tracks[1].vol;
    s.setMix(1, 'vol', vol - 5);
    s.setParam(2, 'decay', 0.9);
    s.setMaster(-3);
    s.setBpm(100);
    s.toggleMute(0);
    const after = s.get();
    expect(after).not.toBe(before);
    expect(after.tracks[1].vol).toBe(vol - 5);
    expect(after.tracks[2].params.decay).toBe(0.9);
    expect(after.master).toBe(-3);
    expect(after.bpm).toBe(100);
    expect(after.tracks[0].muted).toBe(true);
    // the old snapshot (what an undo entry would hold) is unchanged
    expect(before.tracks[1].vol).toBe(vol);
    expect(before.tracks[2].params.decay).not.toBe(0.9);
    expect(before.tracks[0].muted).toBe(false);
    expect(before.bpm).not.toBe(100);
    // nothing was cloned that did not change
    expect(after.patterns).toBe(before.patterns);
  });

  it('a later recorded edit does not write through to the shared patterns', () => {
    const s = new Store(plainProject());
    const first = s.get();
    s.setMix(0, 'vol', -9);
    const shared = s.get();
    const was = shared.patterns[0].steps[2][1].on;
    s.toggleStep(2, 1);
    expect(s.get().patterns[0].steps[2][1].on).toBe(!was);
    expect(shared.patterns[0].steps[2][1].on).toBe(was);
    expect(first.patterns[0].steps[2][1].on).toBe(was);
    s.undo();
    expect(s.get().patterns[0].steps[2][1].on).toBe(was);
    expect(s.get().tracks[0].vol).toBe(-9);
  });
});

describe('Generate writes only into new clips', () => {
  const project = () => { const s = new Store(plainProject()); return s; };
  const hit = [{ step: 0, notes: [40], vel: 1, len: 1 }];
  it('takes the slot itself when it is empty, or was made but has no notes', () => {
    const s = project();
    const free = s.get().patterns.findIndex((p) => !p.has[3]);
    expect(newClipScene(s.get(), [3], free)).toBe(free);
    s.createClip(3, free);
    expect(newClipScene(s.get(), [3], free)).toBe(free);
  });
  it('goes on to the next scene where all of its tracks are free, around the end', () => {
    const s = project();
    s.setPhrase(1, 1, [{ track: 3, hits: hit }]);
    s.setPhrase(2, 1, [{ track: 0, hits: hit }]);
    expect(holdsNotes(s.get().patterns[1], 3)).toBe(true);
    const to = newClipScene(s.get(), [0, 3], 1);
    expect(to).toBeGreaterThan(2);
    expect([0, 3].some((t) => s.get().patterns[to].has[t])).toBe(false);
    const n = s.get().patterns.length;
    for (let i = 0; i < n; i++) if (i !== 2) s.setPhrase(i, 1, [{ track: 5, hits: hit }]);
    s.deleteClip(5, 2);
    expect(newClipScene(s.get(), [5], n - 1)).toBe(2);
  });
  it('says so when no slot is left', () => {
    const s = project();
    s.get().patterns.forEach((_, i) => s.setPhrase(i, 1, [{ track: 3, hits: hit }]));
    expect(newClipScene(s.get(), [3], 0)).toBe(-1);
  });
  it('a beat takes its three drum tracks, any other part its own', () => {
    const p = project().get();
    expect(genTracks(p, 2)).toEqual([0, 1, 2]);
    expect(genTracks(p, 3)).toEqual([3]);
  });
});
