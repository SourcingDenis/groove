import { describe, expect, it } from 'vitest';
import { defaultProject, emptyPattern, hit } from '../src/model';
import { ACCENT_TONE, effectiveParams, triggersAt } from '../src/engine/sequencer';
import { Store } from '../src/store/store';

function bassLine() {
  const p = plainProject();
  p.patterns[2] = emptyPattern('x', p.tracks.length);
  const row = p.patterns[2].steps[3];
  row[0] = hit([36]);
  row[1] = { ...hit([43]), slide: true };
  row[2] = { ...hit([48]), slide: true };
  row[4] = hit([36]);
  return p;
}

describe('slide', () => {
  it('holds a note when the next step slides into it', () => {
    const p = bassLine();
    const at = (pos: number) => triggersAt(p, 2, pos).find((t) => t.track === 3)!;
    expect(at(0)).toMatchObject({ slide: false, legato: true });
    expect(at(1)).toMatchObject({ slide: true, legato: true });
    expect(at(2)).toMatchObject({ slide: true, legato: false });
    expect(at(4)).toMatchObject({ slide: false, legato: false });
  });

  it('looks across the end of a short track for the next step', () => {
    const p = bassLine();
    p.patterns[2].trackLen[3] = 3; // step 2 is last; next is step 0, which does not slide
    p.patterns[2].steps[3][0].slide = true;
    expect(triggersAt(p, 2, 2).find((t) => t.track === 3)!.legato).toBe(true);
  });

  it('never slides drums or chords', () => {
    const p = bassLine();
    p.patterns[2].steps[0][0] = { ...hit(), slide: true };
    p.patterns[2].steps[0][1] = { ...hit(), slide: true };
    const kick = triggersAt(p, 2, 0).find((t) => t.track === 0)!;
    expect(kick.slide || kick.legato).toBe(false);
  });

  it('does not hold a ratcheted note', () => {
    const p = bassLine();
    p.patterns[2].steps[3][0].ratchet = 2;
    expect(triggersAt(p, 2, 0).find((t) => t.track === 3)!.legato).toBe(false);
  });
});

describe('fill conditions', () => {
  it('plays fill steps only while FILL is held, and rests no-fill steps', () => {
    const p = plainProject();
    p.patterns[2] = emptyPattern('x', p.tracks.length);
    p.patterns[2].steps[1][0] = { ...hit(), cond: 'fill' };
    p.patterns[2].steps[2][0] = { ...hit(), cond: 'nofill' };
    p.patterns[2].steps[0][0] = hit();
    const tracks = (fill: boolean) => triggersAt(p, 2, 0, { fill }).map((t) => t.track);
    expect(tracks(false)).toEqual([0, 2]);
    expect(tracks(true)).toEqual([0, 1]);
  });
});

describe('locks and accent', () => {
  const base = { tune: 2, decay: 0.5, tone: 0.5 };
  it('overrides only the locked keys; tune is an offset', () => {
    expect(effectiveParams(base, { tone: 0.1, tune: -12 }, false, false)).toEqual({ tune: -10, decay: 0.5, tone: 0.1 });
    expect(effectiveParams(base, undefined, false, false)).toEqual(base);
  });
  it('accent brightens synths but not drums', () => {
    expect(effectiveParams(base, undefined, true, false).tone).toBeCloseTo(0.5 + ACCENT_TONE);
    expect(effectiveParams(base, undefined, true, true).tone).toBe(0.5);
    expect(effectiveParams({ ...base, tone: 0.95 }, undefined, true, false).tone).toBe(1);
  });
  it('store sets and clears locks', () => {
    const s = new Store(plainProject());
    s.setLock(3, 0, 'tone', 0.2);
    s.setLock(3, 0, 'sendB', 0.8);
    expect(s.get().patterns[0].steps[3][0].locks).toEqual({ tone: 0.2, sendB: 0.8 });
    s.setLock(3, 0, 'tone', undefined);
    s.setLock(3, 0, 'sendB', undefined);
    expect(s.get().patterns[0].steps[3][0].locks).toBeUndefined();
  });
  it('carries locks and accent into the trigger', () => {
    const p = plainProject();
    p.patterns[0].steps[3][0] = { ...p.patterns[0].steps[3][0], accent: true, locks: { tone: 0.3 } };
    expect(triggersAt(p, 0, 0).find((t) => t.track === 3)).toMatchObject({ accent: true, locks: { tone: 0.3 } });
  });
});

describe('mute scenes', () => {
  it('saves, applies and clears a snapshot of mute and solo', () => {
    const s = new Store(plainProject());
    s.toggleMute(1);
    s.toggleSolo(3);
    s.saveMuteScene(2);
    s.toggleMute(1);
    s.toggleSolo(3);
    expect(s.get().tracks[1].muted).toBe(false);
    s.applyMuteScene(2);
    expect(s.get().tracks[1].muted).toBe(true);
    expect(s.get().tracks[3].solo).toBe(true);
    s.clearMuteScene(2);
    expect(s.get().muteScenes[2]).toBeNull();
    s.applyMuteScene(2); // empty slot: nothing happens
    expect(s.get().tracks[1].muted).toBe(true);
  });
});

import { quantizeHit } from '../src/engine/sequencer';
import { plainProject } from './fixtures';

describe('quantizeHit', () => {
  const ticks = [
    { time: 10.0, pattern: 0, pos: 4 },
    { time: 10.125, pattern: 0, pos: 5 },
  ];
  it('snaps to the nearest played step and reports the offset', () => {
    expect(quantizeHit(10.13, ticks, 0.125)).toMatchObject({ pos: 5, ahead: false });
    expect(quantizeHit(10.13, ticks, 0.125)!.nudge).toBeCloseTo(0.04);
    expect(quantizeHit(10.05, ticks, 0.125)).toMatchObject({ pos: 4 });
  });
  it('an early hit goes to the step that has not played yet', () => {
    const r = quantizeHit(10.23, ticks, 0.125)!;
    expect(r).toMatchObject({ pos: 6, ahead: true });
    expect(r.nudge).toBeCloseTo(-0.16);
  });
  it('clamps the offset and needs at least one tick', () => {
    expect(quantizeHit(11, ticks, 0.125)!.nudge).toBe(0.5);
    expect(quantizeHit(10, [], 0.125)).toBeNull();
  });
});
