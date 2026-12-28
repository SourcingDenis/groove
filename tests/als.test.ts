import { describe, expect, it } from 'vitest';
import { liveGain, liveSet, loopKey, num, sampleCrc, sampleFile, sceneCount, type LiveAudio, type LiveSample } from '../src/export/als/als';
import { clipNotes, cycleSteps, loopNotes } from '../src/export/als/notes';
import { emptyStep, type Project, type Step } from '../src/model';
import { plainProject } from './fixtures';

const [KICK, , HAT, BASS, , CHORD, , SAMPLER] = [0, 1, 2, 3, 4, 5, 6, 7];

/** Nothing but the given steps, in scene 0. */
function withSteps(track: number, steps: Record<number, Partial<Step>>, len = 16): Project {
  const p = plainProject();
  p.swing = 0;
  p.arr = [];
  p.marks = [];
  p.patterns.forEach((pt) => { pt.has = pt.has.map(() => false); pt.steps.forEach((r) => r.forEach((s, i) => { r[i] = { ...emptyStep(), notes: s.notes }; })); });
  const pt = p.patterns[0];
  pt.length = 16;
  pt.trackLen = pt.trackLen.map(() => 16);
  pt.trackLen[track] = len;
  pt.has[track] = true;
  for (const [i, s] of Object.entries(steps)) pt.steps[track][Number(i)] = { ...emptyStep(), on: true, vel: 1, ...s };
  return p;
}
const times = (p: Project, track: number) => loopNotes(p, track, 0).notes.map((n) => n.t).sort((a, b) => a - b);

describe('clip notes', () => {
  it('puts steps on 16ths and drums on the General MIDI keys', () => {
    const p = withSteps(KICK, { 0: {}, 4: { vel: 0.5 } });
    const { notes, beats } = loopNotes(p, KICK, 0);
    expect(beats).toBe(4);
    expect(notes.map((n) => [n.key, n.t, n.dur, n.vel])).toEqual([[36, 0, 0.25, 127], [36, 1, 0.25, 64]]);
    expect(loopNotes(withSteps(HAT, { 0: {} }), HAT, 0).notes[0].key).toBe(42);
  });

  it('writes ratchets, nudge and swing out as times', () => {
    expect(times(withSteps(KICK, { 0: { ratchet: 2 } }), KICK)).toEqual([0, 0.125]);
    expect(times(withSteps(KICK, { 2: { nudge: 0.5 } }), KICK)).toEqual([0.625]);
    expect(times(withSteps(KICK, { 0: { nudge: -0.5 } }), KICK)).toEqual([0]); // not before the clip
    const p = withSteps(KICK, { 0: {}, 1: {} });
    p.swing = 0.5;
    expect(times(p, KICK)[1]).toBeCloseTo(0.25 + (0.5 * 2) / 3 / 4);
  });

  it('keeps chance on the note, and drops a step that never plays', () => {
    const p = withSteps(KICK, { 0: { prob: 0.5 }, 4: { prob: 0 } });
    expect(loopNotes(p, KICK, 0).notes.map((n) => n.prob)).toEqual([0.5]);
  });

  it('holds long notes, cuts them at the next one on a mono track, and tunes', () => {
    const p = withSteps(BASS, { 0: { notes: [36], len: 4 }, 2: { notes: [38], len: 8 } });
    p.tracks[BASS].params.tune = 12;
    expect(loopNotes(p, BASS, 0).notes.map((n) => [n.key, n.dur])).toEqual([[48, 0.5], [50, 2]]);
  });

  it('loops as long as the a:b cycle and the arpeggio need', () => {
    const p = withSteps(KICK, { 0: { every: [2, 3] } }, 12);
    expect(cycleSteps(p, KICK, 0)).toBe(36);
    expect(times(p, KICK)).toEqual([3]);
    const c = withSteps(CHORD, { 0: { notes: [60, 64, 67] }, 8: { notes: [60, 64, 67] } });
    c.tracks[CHORD].arp = 'up';
    const { notes, beats } = loopNotes(c, CHORD, 0);
    expect(beats).toBe(12);
    expect(notes).toHaveLength(6);
    expect(cycleSteps(p, KICK, 0, 30)).toBe(24); // too long: whole passes only
  });

  it('a loop is what the clip settles into; written out, the first pass is there', () => {
    const p = withSteps(KICK, { 0: { cond: 'first' }, 4: { cond: 'notfirst' }, 8: { cond: 'fill' } });
    expect(times(p, KICK)).toEqual([1]);
    expect(clipNotes(p, KICK, 0, 0, 32).map((n) => n.t)).toEqual([0, 5]);
  });

  it('maps slices up from C1 and never overlaps two notes on a key', () => {
    const p = withSteps(SAMPLER, { 0: { notes: [3], len: 4 }, 1: { notes: [3] } });
    p.tracks[SAMPLER].slices = 8;
    const { notes } = loopNotes(p, SAMPLER, 0);
    expect(notes.map((n) => n.key)).toEqual([39, 39]);
    expect(notes[0].t + notes[0].dur).toBeLessThanOrEqual(notes[1].t);
  });
});

/** Tags are balanced; returns every start tag. */
function parse(xml: string): string[] {
  const open: string[] = [];
  const all: string[] = [];
  for (const m of xml.replace(/^<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([\w.]+)((?: [\w.]+="[^"<]*")*)\s*(\/?)>/g)) {
    if (m[1]) expect(open.pop()).toBe(m[2]);
    else { all.push(m[0]); if (!m[4]) open.push(m[2]); }
  }
  expect(open).toEqual([]);
  return all;
}

describe('live set', () => {
  const sample: LiveSample = { file: '01-Kick.wav', size: 100, crc: 7, frames: 44100 * 20, rate: 44100, beats: 8 };
  function song() {
    const p = withSteps(KICK, { 0: {} });
    p.patterns[2].has[BASS] = true;
    p.patterns[2].steps[BASS][0] = { ...emptyStep(), on: true, notes: [40] };
    p.patterns[2].name = 'A & "B" <c>';
    p.arr = [{ track: KICK, scene: 0, start: 0, bars: 2 }, { track: KICK, scene: 0, start: 4, bars: 1 }, { track: BASS, scene: 2, start: 2, bars: 2 }];
    p.marks = [{ bar: 0, label: 'Intro' }, { bar: 2, label: 'Drop' }];
    const audio: LiveAudio = { song: new Map([[KICK, sample]]), loops: new Map([[loopKey(KICK, 0), sample]]) };
    return { p, xml: liveSet(p, audio, 'My beat Project') };
  }

  it('is well-formed, with every placeholder filled', () => {
    const { xml } = song();
    parse(xml);
    expect(xml).not.toMatch(/\{\{|"@|undefined|NaN|Infinity/);
    expect(xml).toContain('A &amp; &quot;B&quot; &lt;c&gt;');
  });

  it('gives every automation target an id of its own, below the next free one', () => {
    const { xml } = song();
    const ids = [...xml.matchAll(/<(?:\w*Target|Pointee|ControllerTargets\.\d+|MidiTrack|AudioTrack) Id="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ids.length).toBeGreaterThan(1000);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Number(/<NextPointeeId Value="(\d+)"/.exec(xml)![1])).toBeGreaterThan(Math.max(...ids));
    const tempo = /<Tempo>.*?<AutomationTarget Id="(\d+)"/s.exec(xml)![1];
    expect(xml).toMatch(new RegExp(`<PointeeId Value="${tempo}" />[\\s\\S]{0,60}<Automation>\\s*<Events>\\s*<FloatEvent`));
  });

  it('gives every track as many slots as there are scenes', () => {
    const { p, xml } = song();
    expect(sceneCount(p)).toBe(3);
    expect(xml.match(/<Scene Id=/g)).toHaveLength(3);
    const lists = [...xml.matchAll(/<ClipSlotList>(.*?)<\/ClipSlotList>/gs)].map((m) => m[1].match(/<ClipSlot Id=/g)!.length);
    expect(lists).toHaveLength((p.tracks.length + 1) * 2); // a MIDI track each, and one with sound
    expect(new Set(lists)).toEqual(new Set([3]));
  });

  it('places blocks and markers in beats', () => {
    const { xml } = song();
    const audio = [...xml.matchAll(/<AudioClip Id="\d+" Time="([\d.]+)">.*?<CurrentEnd Value="([\d.]+)" \/>/gs)].map((m) => [Number(m[1]), Number(m[2])]);
    const tail = Math.ceil((2 * song().p.bpm) / 60);
    expect(audio).toEqual([[0, 8], [0, 8 + tail], [16, 20 + tail]]);
    expect([...xml.matchAll(/<Locator Id="\d+">.*?<Time Value="(\d+)" \/><Name Value="(\w+)"/g)].map((m) => [m[1], m[2]])).toEqual([['0', 'Intro'], ['8', 'Drop']]);
  });

  it('writes numbers, levels, names and checksums the way Live does', () => {
    expect(num(0.1 + 0.2)).toBe('0.3');
    expect(num(1e-7)).not.toContain('e');
    expect(liveGain(0)).toBe(1);
    expect(liveGain(-60)).toBeCloseTo(0.000316);
    expect(liveGain(20)).toBeCloseTo(1.99526);
    // CRC-16/UMTS check value
    expect(sampleCrc(new TextEncoder().encode('123456789'))).toBe(0xfee8);
    const { p } = song();
    expect(sampleFile(p, 0)).toBe('01-Kick.wav');
    p.patterns[1].name = 'a/b';
    expect(sampleFile(p, 0, 1)).toBe('01-Kick 02-a b.wav');
  });
});

describe('a split block', () => {
  const clips = (p: Project) => [...liveSet(p, { song: new Map(), loops: new Map() }, 'X').matchAll(/<MidiClip Id="\d+" Time="(\d+)">.*?<\/MidiClip>/gs)]
    .filter((m) => m[0].includes('CurrentEnd Value="8"') && m[1] === '4').map((m) => m[0]);
  const split = (steps: Record<number, Partial<Step>>) => {
    const p = withSteps(KICK, steps, 32);
    p.patterns[0].length = 32;
    p.arr = [{ track: KICK, scene: 0, start: 0, bars: 1 }, { track: KICK, scene: 0, start: 1, bars: 1, from: 1 }];
    return p;
  };
  it('begins inside the loop', () => {
    const [clip] = clips(split({ 0: {}, 20: {} }));
    expect(clip).toContain('<StartRelative Value="4" />');
    expect(clip).toContain('<LoopEnd Value="8" />');
  });
  it('writes out only its own bars when the clip cannot be a loop', () => {
    const [clip] = clips(split({ 0: { cond: 'first' }, 20: {} }));
    expect([...clip.matchAll(/MidiNoteEvent Time="([\d.]+)"/g)].map((m) => m[1])).toEqual(['1']);
  });
});
