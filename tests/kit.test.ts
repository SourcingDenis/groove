import { describe, expect, it } from 'vitest';
import { defaultProject, migrate, type Project } from '../src/model';
import { genTracks } from '../src/lab/build';
import { generateDrums, MOODS, STYLES, type DrumHits, type GenHit, type MoodId } from '../src/lab/generate';
import { gatherBeat, spreadBeat } from '../src/lab/kit';
import { columns } from '../src/simple';
import { Store } from '../src/store/store';
import { kitParts, kitTracks } from '../src/tracks';
import { plainProject } from './fixtures';

const h = (step: number, vel = 0.9, more: Partial<GenHit> = {}): GenHit => ({ step, notes: [], vel, len: 1, ...more });
const names = (p: Project, d: DrumHits) => Object.fromEntries(spreadBeat(p, d).map((w) => [p.tracks[w.track].name, w.hits.map((x) => x.step)]));
const back = (p: Project, d: DrumHits) => {
  const w = spreadBeat(p, d);
  return gatherBeat(p, w.map((x) => x.track), (t) => w.find((x) => x.track === t)!.hits);
};
const steps = (d: DrumHits) => ({ kick: d.kick, snare: d.snare, hat: d.hat });

describe('the kit is six channels', () => {
  it('a new project has them side by side, each with a clip in the first beat', () => {
    const p = defaultProject();
    expect(p.tracks.slice(0, 6).map((t) => t.name)).toEqual(['Kick', 'Closed hat', 'Open hat', 'Snare', 'Clap', 'Tom']);
    expect(kitParts(p.tracks)).toEqual({ kick: 0, closed: 1, open: 2, snare: 3, clap: 4, tom: 5 });
    expect(p.patterns[0].has.slice(0, 6)).toEqual([true, true, true, true, true, true]);
    expect(columns(p).slice(0, 6).map((c) => c.tracks)).toEqual([[0], [1], [2], [3], [4], [5]]);
    // whichever drum is asked, the whole kit is written
    for (let t = 0; t < 6; t++) expect(genTracks(p, t)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(genTracks(p, 6)).toEqual([6]);
  });

  it('a drum is known by its sound, else by its name, and one snare or hat is the kit’s own', () => {
    const t = (name: string, kind: 'kick' | 'snare' | 'hat', preset: string) => ({ name, kind, preset });
    expect(kitParts([t('Snare', 'snare', 'clapx'), t('Hat', 'hat', 'openx')])).toEqual({ snare: 0, closed: 1 });
    expect(kitParts([t('Clap', 'snare', 'clapx'), t('Snare', 'snare', '909x')])).toEqual({ clap: 0, snare: 1 });
    expect(kitParts([t('Hat', 'hat', '909x'), t('Open hat', 'hat', 'lofix')])).toEqual({ closed: 0, open: 1 });
    expect(kitParts([t('Crash', 'hat', 'crashx'), t('Hat', 'hat', '909x'), t('Rim', 'snare', 'rimx'), t('Snare', 'snare', '909x')])).toEqual({ closed: 1, snare: 3 });
    expect(kitParts([])).toEqual({});
  });

  it('a kit change leaves the open hat, the clap and the tom', () => {
    const s = new Store(defaultProject());
    s.applyKit('808x');
    expect(kitTracks(s.get().tracks)).toEqual([0, 1, 3]);
    expect(s.get().tracks.slice(0, 6).map((t) => t.preset)).toEqual(['808x', '808x', 'openx', '808x', 'clapx', 'tomx']);
  });
});

describe('a beat over the channels', () => {
  const p = defaultProject();
  const four = [0, 4, 8, 12].map((s) => h(s, 1));

  it('off-beat hats ring open over a four-on-the-floor kick; the clap doubles the backbeat', () => {
    const d = { kick: four, snare: [h(4), h(12), h(7, 0.3)], hat: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => h(s, 0.5)) };
    expect(names(p, d)).toEqual({ Kick: [0, 4, 8, 12], 'Closed hat': [0, 4, 8, 12], 'Open hat': [2, 6, 10, 14], Snare: [4, 12, 7], Clap: [4, 12] });
  });

  it('hats on the off-beats only leave some closed', () => {
    const d = { kick: four, snare: [], hat: [2, 6, 10, 14].map((s) => h(s)) };
    expect(names(p, d)).toMatchObject({ 'Closed hat': [2, 10], 'Open hat': [6, 14] });
  });

  it('a broken beat opens one hat every second bar, and the turn goes to the tom', () => {
    const bar = (b: number) => [0, 2, 4, 6, 8, 10, 12, 14].map((s) => h(b * 16 + s, 0.5));
    const d = { kick: [h(0), h(10), h(16)], snare: [h(4), h(20), h(30, 0.5), h(31, 0.6)], hat: [...bar(0), ...bar(1)] };
    expect(names(p, d)).toMatchObject({ 'Open hat': [30], Snare: [4, 20], Tom: [30, 31] });
  });

  it('no hit is lost or added, in any mood and rhythm, on any kit', () => {
    const lean = plainProject();
    for (const m of MOODS) for (const s of STYLES.drums) for (const bars of [1, 2, 8]) {
      const d = generateDrums({ bars, density: 0.7, seed: bars * 97 + 5, mood: m.id as MoodId, style: s.id });
      expect(back(p, d), `${m.id} ${s.id} ${bars}`).toEqual(steps(d));
      // a project with three drums gets what it always got
      expect(spreadBeat(lean, d).map((w) => w.hits)).toEqual([d.kick, d.snare, d.hat].filter((x) => x.length));
    }
  });
});

describe('a project saved before the kit was split', () => {
  it('keeps its tracks and notes, and every drum has its own column', () => {
    const old = plainProject();
    const s = new Store(old);
    s.addTrack('clap');
    const saved = JSON.stringify(s.get());
    const p = migrate(JSON.parse(saved))!;
    expect(JSON.stringify(p)).toBe(saved);
    expect(columns(p).map((c) => c.name)).toEqual(['Kick', 'Snare', 'Hat', 'Bass', 'Lead', 'Chord', 'Bell', 'Sample', 'Clap']);
  });
});
