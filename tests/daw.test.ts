import { describe, expect, it } from 'vitest';
import { dawEntries, readme } from '../src/export/daw';
import { midiFile, songBars, songNotes, varLen, PPQ } from '../src/export/midi';
import { plainProject } from './fixtures';

const text = (d: Uint8Array) => new TextDecoder().decode(d);

describe('MIDI file', () => {
  it('writes variable-length quantities', () => {
    expect(varLen(0)).toEqual([0]);
    expect(varLen(127)).toEqual([127]);
    expect(varLen(128)).toEqual([0x81, 0]);
    expect(varLen(PPQ * 16)).toEqual([0xbc, 0]);
  });
  it('has a header, a tempo track and one track per asked', () => {
    const f = midiFile(plainProject(), 'x', [0, 3]);
    const v = new DataView(f.buffer);
    expect(text(f.slice(0, 4))).toBe('MThd');
    expect([v.getUint16(8), v.getUint16(10), v.getUint16(12)]).toEqual([1, 3, PPQ]);
    let at = 14, tracks = 0;
    while (at < f.length) { expect(text(f.slice(at, at + 4))).toBe('MTrk'); at += 8 + v.getUint32(at + 4); tracks++; }
    expect([at, tracks]).toEqual([f.length, 3]);
  });
  it('lays the arrangement out on the timeline', () => {
    const p = plainProject();
    p.arr = [{ track: 0, scene: 0, start: 2, bars: 1 }];
    const notes = songNotes(p, 0);
    expect(songBars(p)).toBe(3);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.t >= 8 && n.t < 12)).toBe(true);
  });
});

describe('DAW package', () => {
  it('puts notes, stems and instructions in one folder', () => {
    const p = plainProject();
    const names = dawEntries(p, 'My beat', 'fl', 'en', [{ name: '01-Kick.wav', data: new Uint8Array(1) }]).map((e) => e.name);
    expect(names).toEqual(['My beat/README.txt', 'My beat/MIDI/My beat.mid', 'My beat/Stems/01-Kick.wav']);
    expect(readme(p, 'My beat', 'protools', 'uk')).toContain(`${p.bpm} BPM`);
  });
});
