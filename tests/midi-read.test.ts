import { describe, expect, it } from 'vitest';
import { PPQ, midiFile } from '../src/export/midi';
import { defaultProject } from '../src/model';
// @ts-expect-error a plain script module, used by scripts/learn-*.mjs
import { readMidi } from '../scripts/lib/midi.mjs';
import { played } from '../src/lab/played';

describe('the MIDI reader of the learn scripts', () => {
  it('reads back the notes the app writes', () => {
    const p = defaultProject();
    const track = p.tracks.findIndex((t) => t.kind === 'bass');
    const pt = p.patterns[p.current];
    pt.has[track] = true;
    pt.steps[track][0] = { ...pt.steps[track][0], on: true, notes: [45], vel: 1 };
    pt.steps[track][4] = { ...pt.steps[track][4], on: true, notes: [48], vel: 0.5 };
    const midi = readMidi(midiFile(p, 'x', [track]));
    expect(midi.ppq).toBe(PPQ);
    expect(midi.sigs.every((s: { num: number; den: number }) => s.num === 4 && s.den === 4)).toBe(true);
    const notes = midi.tracks.flatMap((t: { notes: { pitch: number; tick: number; dur: number }[] }) => t.notes);
    expect(notes.slice(0, 2).map((n: { pitch: number }) => n.pitch)).toEqual([45, 48]);
    expect(notes[1].tick - notes[0].tick).toBe(PPQ);
    expect(notes[0].dur).toBeGreaterThan(0);
  });
});

describe('the drummers’ touch', () => {
  const hat = (step: number) => ({ step, notes: [], vel: 0.7, len: 1 });
  it('plays the beat louder than the sixteenth after it and keeps a placed hit where it is', () => {
    const [on, off] = played('hat', [hat(4), hat(5)]);
    expect(on.vel).toBeGreaterThan(off.vel);
    expect(Math.abs(on.nudge ?? 0)).toBeLessThanOrEqual(0.15);
    expect(played('hat', [{ ...hat(4), nudge: 0.3 }])[0].nudge).toBe(0.3);
  });
});
