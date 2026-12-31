import { describe, expect, it } from 'vitest';
import { canRender } from '../src/engine/softsynth';
import { isTone } from '../src/engine/tones';
import { holdsNotes } from '../src/engine/sequencer';
import { advance, buildChain, chainBase, emptyChain, firstNewBar, LINKS, readChain, reroll, restyle, STYLE_IDS, styleOf, toggleTool, TOOLS, type Chain } from '../src/lab/chain';
import { roleTracks } from '../src/lab/guide';
import { migrate } from '../src/model';
import { getPreset, PRESETS } from '../src/presets';
import { decodeShare, encodeShare, MAX_SHARE_URL } from '../src/projects';

const upTo = (n: number, style = 'house'): Chain => {
  let c = emptyChain(style);
  for (let i = 0; i < n; i++) c = advance(c, 100 + i);
  return c;
};
const lead = (p: ReturnType<typeof buildChain>['project']) => roleTracks(p, 'lead')[0];

describe('the chain of the make page', () => {
  it.each(STYLE_IDS)('%s goes through all its links to a song', (style) => {
    const c = upTo(LINKS.length, style);
    expect(c.depth, style).toBe(LINKS.length);
    expect(c.variants, style).toHaveLength(3);
    const { project: p } = buildChain(c);
    for (const role of ['beat', 'bass', 'chords', 'lead'] as const) expect(roleTracks(p, role).some((t) => holdsNotes(p.patterns[0], t)), `${style} ${role}`).toBe(true);
    expect(p.mode).toBe('arrangement');
    expect(p.marks!.map((m) => m.label)).toEqual(['Intro', 'Drop', 'Break', 'Drop']);
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull();
  });
  it('plays only sounds that are computed into buffers', () => {
    for (const style of STYLE_IDS) for (let sounds = 0; sounds < styleOf(style).sounds.length; sounds++) for (const t of chainBase(style, { bpm: 120, root: 3, sounds }).tracks) {
      if (t.kind === 'bass' || t.kind === 'chord' || t.kind === 'lead' || t.kind === 'bell') {
        // the name is a real one: an unknown one would fall back to another sound
        expect(PRESETS[t.kind].some((x) => x.id === t.preset), `${style} ${t.kind} ${t.preset}`).toBe(true);
        const cfg = getPreset(t.kind, t.preset).config;
        expect(isTone(cfg) || canRender(cfg), `${style} ${t.name}`).toBe(true);
      }
      expect(t.devices).toEqual([]);
    }
  });
  it('is built the same from the same state, also after storage', () => {
    const c = upTo(LINKS.length);
    const back = readChain(JSON.parse(JSON.stringify(c)))!;
    expect(buildChain(back)).toEqual(buildChain(c));
  });
  it('another take changes its own link only', () => {
    const c = upTo(4);
    const other = reroll(c, 'bass', 9999);
    expect(other.parts.bass).not.toEqual(c.parts.bass);
    for (const r of ['beat', 'chords', 'lead'] as const) expect(other.parts[r]).toBe(c.parts[r]);
    expect(reroll(upTo(1), 'lead')).toEqual(upTo(1));
  });
  it('the picked variation is what the later sections play', () => {
    const c = { ...upTo(LINKS.length), pick: 1 };
    const { project: p } = buildChain(c);
    const t = lead(p);
    const on = (s: number) => p.patterns[s].steps[t].slice(0, 128).map((x) => (x.on ? x.notes.join('+') : '.')).join(' ');
    expect(on(1)).toBe(c.variants[1].row.slice(0, 128).map((x) => (x.on ? x.notes.join('+') : '.')).join(' '));
    expect(on(1)).not.toBe(on(0));
    expect(p.arr.some((b) => b.track === t && b.scene === 1)).toBe(true);
  });
  it('knows the first bar where a variation is another melody', () => {
    const c = upTo(5);
    for (let pick = 0; pick < 3; pick++) {
      const at = firstNewBar({ ...c, pick });
      const { project: p } = buildChain({ ...c, pick });
      const bar = (s: number, b: number) => p.patterns[s].steps[lead(p)].slice(b * 16, b * 16 + 16).map((x) => (x.on ? x.notes.join('+') : '.')).join(' ');
      expect(bar(1, at)).not.toBe(bar(0, at));
      for (let b = 0; b < at; b++) expect(bar(1, b)).toBe(bar(0, b));
    }
    expect(firstNewBar(upTo(4))).toBe(0);
  });
  it('another style makes the same links again', () => {
    const c = restyle(toggleTool(upTo(3), 'retrograde'), 'techno', 5);
    expect([c.style, c.depth, c.tools]).toEqual(['techno', 3, ['retrograde']]);
    const [lo, hi] = styleOf('techno').tempo;
    expect(buildChain(c).project.bpm).toBe(c.cast!.bpm);
    expect(c.cast!.bpm >= lo && c.cast!.bpm <= hi).toBe(true);
  });
  it('every tool changes the track, and off again it is as before', () => {
    const c = upTo(4, 'techno');
    const plain = JSON.stringify(buildChain(c).project.patterns);
    for (const id of TOOLS) {
      const on = JSON.stringify(buildChain(toggleTool(c, id)).project.patterns);
      // the two tools that only take clashes away may find none
      if (id !== 'kickbass' && id !== 'linear') expect(on, id).not.toBe(plain);
      expect(JSON.stringify(buildChain(toggleTool(toggleTool(c, id), id)).project.patterns), id).toBe(plain);
    }
  });
  it('fits in a link', async () => {
    const p = buildChain(upTo(LINKS.length)).project;
    const code = await encodeShare(p);
    expect(code.length).toBeLessThan(MAX_SHARE_URL);
    expect((await decodeShare(code))!.arr).toEqual(p.arr);
  });
  it('reads nothing from a broken state', () => {
    for (const bad of [null, {}, { v: 2 }, { ...upTo(1), style: 'polka' }, { ...upTo(1), depth: 9 }]) expect(readChain(bad)).toBeNull();
  });
});
