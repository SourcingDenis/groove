import { describe, expect, it } from 'vitest';
import { loopKey, type LiveAudio, type LiveSample } from '../src/export/als/als';
import { metadataXml, projectXml, withTimeline } from '../src/export/dawproject';
import { plainProject } from './fixtures';

const [KICK, BASS] = [0, 3];
interface Node { tag: string; a: Record<string, string>; kids: Node[] }
/** Reads the XML, and fails on anything that is not well-formed. */
function parse(xml: string): Node {
  const root: Node = { tag: '', a: {}, kids: [] };
  const open = [root];
  for (const m of xml.replace(/^<\?.*?\?>\n/, '').matchAll(/<(\/?)(\w+)((?: \w+="[^"<]*")*)(\/?)>|([^<]+)|(.)/gs)) {
    if (m[6]) throw new Error(`stray ${m[6]} at ${m.index}`);
    if (m[5]) continue;
    if (m[1]) { expect(open.pop()!.tag).toBe(m[2]); continue; }
    const n: Node = { tag: m[2], a: Object.fromEntries([...m[3].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), kids: [] };
    open[open.length - 1].kids.push(n);
    if (!m[4]) open.push(n);
  }
  expect(open).toEqual([root]);
  return root.kids[0];
}
const all = (n: Node, tag: string): Node[] => [...(n.tag === tag ? [n] : []), ...n.kids.flatMap((k) => all(k, tag))];
const kid = (n: Node, tag: string) => n.kids.find((k) => k.tag === tag)!;

const sample = (file: string, seconds: number, beats: number): LiveSample => ({ file, size: 1, crc: 1, frames: seconds * 44100, rate: 44100, beats });

describe('.dawproject', () => {
  const p = plainProject();
  p.bpm = 120;
  p.patterns[0].name = 'A & "B" <c>';
  p.marks = [{ bar: 2, label: 'Drop' }];
  p.arr = [{ track: KICK, scene: 0, start: 0, bars: 2 }, { track: KICK, scene: 0, start: 4, bars: 1 }, { track: BASS, scene: 0, start: 2, bars: 2 }];
  p.tracks[BASS].muted = true;
  const audio: LiveAudio = { song: new Map([[KICK, sample('01-Kick.wav', 12, 20)]]), loops: new Map([[loopKey(KICK, 0), sample('loop.wav', 2, 4)]]) };
  const x = parse(projectXml(p, audio));

  it('has the parts of the format in its order, and ids that are all different and all there', () => {
    expect(x.kids.map((k) => k.tag)).toEqual(['Application', 'Transport', 'Structure', 'Arrangement', 'Scenes']);
    expect(kid(kid(x, 'Transport'), 'Tempo').a.value).toBe('120');
    const ids: string[] = [];
    const refs: string[] = [];
    const walk = (n: Node) => { if (n.a.id) ids.push(n.a.id); for (const k of ['track', 'destination']) if (n.a[k]) refs.push(n.a[k]); n.kids.forEach(walk); };
    walk(x);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of refs) expect(ids).toContain(r);
    for (const c of all(x, 'Channel')) expect(c.kids.map((k) => k.tag)).toEqual(['Mute', 'Pan', 'Volume']);
  });

  it('gives a track its sound at 0 dB and its notes at the fader of Groove', () => {
    const tracks = all(kid(x, 'Structure'), 'Track');
    expect(tracks.map((t) => t.a.name).slice(0, 3)).toEqual(['Kick', 'Kick MIDI', 'Snare MIDI']);
    expect(tracks.at(-1)!.kids[0].a.role).toBe('master');
    const vol = (name: string) => Number(kid(tracks.find((t) => t.a.name === name)!.kids[0], 'Volume').a.value);
    expect(vol('Kick')).toBe(1);
    expect(vol('Kick MIDI')).toBeCloseTo(10 ** (p.tracks[KICK].vol / 20), 6);
    expect(kid(tracks.find((t) => t.a.name === 'Bass MIDI')!.kids[0], 'Mute').a.value).toBe('true');
  });

  it('places the blocks in beats, with every bar written out', () => {
    const lanes = kid(kid(x, 'Arrangement'), 'Lanes').kids;
    const clips = (i: number) => all(lanes[i], 'Clip');
    // 2 s of ringing = 4 beats at 120 BPM, unless the next block or the file's end (24 beats) comes first
    expect(clips(0).map((c) => [c.a.time, c.a.duration, c.a.playStart])).toEqual([['0', '12', '0'], ['16', '8', '16']]);
    expect(clips(0)[0].a.name).toBe('A &amp; &quot;B&quot; &lt;c&gt;');
    expect(all(clips(0)[0], 'Warp').map((w) => [w.a.time, w.a.contentTime])).toEqual([['0', '0'], ['24', '12']]);
    expect(all(clips(0)[0], 'File')[0].a.path).toBe('audio/01-Kick.wav');
    expect(clips(1).map((c) => [c.a.time, c.a.duration, c.a.loopEnd, all(c, 'Note').length])).toEqual([['0', '8', undefined, 8], ['16', '4', undefined, 4]]);
    expect(all(x, 'Marker').map((m) => [m.a.time, m.a.name])).toEqual([['8', 'Drop']]);
  });

  it('keeps the clips of the scenes as loops', () => {
    const slots = all(kid(x, 'Scenes'), 'ClipSlot');
    expect(slots).toHaveLength(p.tracks.length + 1);
    expect(slots.slice(0, 2).map((s) => [s.kids[0].a.loopStart, s.kids[0].a.loopEnd])).toEqual([['0', '4'], ['0', '4']]);
    // the bass, then the lead, which has no clip
    expect([slots[4].kids.length, slots[5].kids.length]).toEqual([1, 0]);
  });

  it('lays the open scene on the timeline when there is no song', () => {
    const q = withTimeline({ ...p, arr: [] });
    expect(q.arr).toHaveLength(p.patterns[0].has.filter(Boolean).length);
    expect(q.arr.every((b) => b.start === 0 && b.bars === 4)).toBe(true);
    expect(withTimeline(p)).toBe(p);
    parse(metadataXml('a < b'));
  });
});
