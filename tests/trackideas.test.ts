import { describe, expect, it } from 'vitest';
import { arrBars, blockAt, blockEnd, MAX_BARS } from '../src/arrangement';
import { holdsNotes } from '../src/engine/sequencer';
import { Store } from '../src/store/store';
import { clipsByTrack, clipSound, ideaBars, IDEA_SECONDS, PHRASE, trackIdea, trackIdeas } from '../src/trackideas';
import { plainProject } from './fixtures';

describe('ready-made tracks', () => {
  it('last at least two minutes at any tempo', () => {
    for (let bpm = 30; bpm <= 300; bpm++) {
      const bars = ideaBars(bpm);
      expect((bars * 240) / bpm).toBeGreaterThanOrEqual(IDEA_SECONDS);
      expect(bars).toBeLessThanOrEqual(MAX_BARS);
    }
  });

  it('use only clips that have notes, fill the whole length and never overlap', () => {
    const p = plainProject();
    for (const bpm of [70, 123, 174]) for (const seed of [0, 1, 2, 3]) {
      const ideas = trackIdeas({ ...p, bpm }, seed);
      expect(ideas.length).toBeGreaterThan(1);
      for (const idea of ideas) {
        expect(arrBars(idea.arr)).toBe(idea.bars);
        for (const b of idea.arr) {
          expect(holdsNotes(p.patterns[b.scene], b.track)).toBe(true);
          expect(idea.arr.some((o) => o !== b && o.track === b.track && o.start < blockEnd(b) && b.start < blockEnd(o))).toBe(false);
        }
        // no bar of silence
        for (let bar = 0; bar < idea.bars; bar++) expect(idea.arr.some((b) => bar >= b.start && bar < blockEnd(b))).toBe(true);
      }
    }
  });

  it('switch instruments off and on, and swap to a second clip', () => {
    const p = plainProject();
    const t = clipsByTrack(p).findIndex((c) => c.length);
    const from = clipsByTrack(p)[t][0];
    const to = p.patterns.findIndex((pt, s) => s !== from && !holdsNotes(pt, t));
    p.patterns[to].steps[t] = structuredClone(p.patterns[from].steps[t]);
    p.patterns[to].has[t] = true;
    const step = p.patterns[to].steps[t].find((s) => !s.on)!;
    step.on = true;
    const idea = trackIdea(p, 'drop')!;
    const scenes = new Set(idea.arr.filter((b) => b.track === t).map((b) => b.scene));
    expect(scenes).toEqual(new Set([from, to]));
    expect(idea.arr.filter((b) => b.track === t).reduce((n, b) => n + b.bars, 0)).toBeLessThan(idea.bars);
  });

  it('change something every four bars', () => {
    const base = plainProject();
    const clips = clipsByTrack(base);
    const live = clips.flatMap((c, t) => (c.length ? [t] : []));
    // the whole project, and only two of its instruments
    for (const keep of [live, live.slice(0, 2)]) {
      const p = structuredClone(base);
      for (const pt of p.patterns) pt.steps.forEach((row, t) => { if (!keep.includes(t)) row.forEach((s) => (s.on = false)); });
      for (const bpm of [70, 123, 174]) for (const seed of [0, 1, 2, 3, 4]) for (const idea of trackIdeas({ ...p, bpm }, seed)) {
        const at = (bar: number) => p.tracks.map((_, t) => {
          const b = blockAt(idea.arr, t, bar);
          return b ? clipSound(p, b.scene, t) : '';
        }).join('|');
        for (let bar = PHRASE; bar < idea.bars; bar += PHRASE) expect(at(bar), `${idea.id} ${bpm} ${seed} bar ${bar + 1}`).not.toBe(at(bar - PHRASE));
      }
    }
  });

  it('take two scenes with the same clip for one', () => {
    const p = plainProject();
    const t = clipsByTrack(p).findIndex((c) => c.length);
    const from = clipsByTrack(p)[t][0];
    const to = p.patterns.findIndex((pt) => !holdsNotes(pt, t));
    p.patterns[to].steps[t] = structuredClone(p.patterns[from].steps[t]);
    p.patterns[to].trackLen[t] = p.patterns[from].trackLen[t];
    p.patterns[to].length = p.patterns[from].length;
    p.patterns[to].has[t] = true;
    expect(clipsByTrack(p)[t]).toHaveLength(1);
  });

  it('leave muted tracks out', () => {
    const p = plainProject();
    const t = clipsByTrack(p).findIndex((c) => c.length);
    p.tracks[t].muted = true;
    expect(trackIdea(p, 'drop')!.arr.some((b) => b.track === t)).toBe(false);
  });

  it('are nothing without a clip', () => {
    const p = plainProject();
    for (const pt of p.patterns) pt.steps.forEach((row) => row.forEach((s) => (s.on = false)));
    expect(trackIdeas(p)).toEqual([]);
  });

  it('go onto the timeline in one undo step', () => {
    const s = new Store(plainProject());
    const idea = trackIdea(s.get(), 'drop')!;
    expect(s.arrIdea(idea.arr, idea.marks)).toBe(true);
    expect(s.get().mode).toBe('arrangement');
    expect(arrBars(s.get().arr)).toBe(idea.bars);
    s.undo();
    expect(s.get().arr).toEqual([]);
  });
});
