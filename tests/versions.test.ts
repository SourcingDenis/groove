import { describe, expect, it } from 'vitest';
import { hit, type Project } from '../src/model';
import { addTrack, moveTrack, removeTrack } from '../src/tracks';
import { adoptSamples, commit, commonAncestor, diff, dropVersion, emptyLog, lanes, merged, nearest, planMerge, projectOf, sameBeat, type VersionLog } from '../src/versions';
import { plainProject } from './fixtures';

const [KICK, SNARE, HAT, BASS, LEAD, CHORD] = [0, 1, 2, 3, 4, 5];
const change = (p: Project, fn: (q: Project) => void): Project => { const q = structuredClone(p); fn(q); return q; };
const kinds = (a: Project, b: Project) => diff(a, b).map((d) => [d.part.kind, d.track].filter(Boolean).join(' '));

describe('comparing two versions', () => {
  const p = plainProject();
  it('sees no difference in what is only a way of looking or listening', () => {
    expect(sameBeat(p, change(p, (q) => { q.current = 3; q.quant = 4; q.tracks[0].muted = true; q.tracks[1].solo = true; q.mode = 'arrangement'; }))).toBe(true);
  });
  it('names what changed and the values before and after', () => {
    const q = change(p, (x) => { x.bpm = 128; x.tracks[BASS].vol = -6; x.tracks[LEAD].params.tone = 0.5; x.arr = [{ track: 0, scene: 0, start: 0, bars: 4 }]; });
    expect(kinds(p, q)).toEqual(['tempo', 'song', 'mix Bass', 'sound Lead']);
    expect(diff(p, q)[0].values).toEqual([{ label: 'Tempo', from: `${p.bpm} BPM`, to: '128 BPM' }]);
    expect(diff(p, q)[2].values).toEqual([{ label: 'Volume', from: '-8 dB', to: '-6 dB' }]);
  });
  it('knows where a place stands on the map, what a scene is a ride between, and a pinned track', () => {
    const q = change(p, (x) => { x.patterns[0].at = [0.25, 0.5]; x.patterns[1].between = { a: 0, b: 2, shape: 'drop' }; x.tracks[HAT].pin = 0; });
    expect(kinds(p, q)).toEqual(['scene', 'scene', 'mix Hat']);
    expect(diff(p, q).map((d) => d.values)).toEqual([
      [{ label: 'On the map', from: '—', to: '25% × 50%' }],
      [{ label: 'Transition', from: '—', to: 'With a gap' }],
      [{ label: 'Pinned', from: '—', to: p.patterns[0].name }],
    ]);
  });
  it('counts notes that came, went, changed and moved', () => {
    const q = change(p, (x) => {
      const row = x.patterns[0].steps[KICK]; // 0 4 8 12
      row[4].vel = 0.2;
      row[8] = { ...row[8], on: false }; row[9] = hit([], 1);
      row[2] = hit([], 1);
      row[12] = { ...row[12], on: false };
    });
    const [d] = diff(p, q);
    expect(d.part).toEqual({ kind: 'clip', track: KICK, scene: 0 });
    // 8 → 9 moved, 4 changed; 2 is new and 12 went (nine steps apart)
    expect(d.notes).toEqual({ added: 1, removed: 1, changed: 1, moved: 1 });
  });
  it('knows a track again when it stands elsewhere, and one that is new', () => {
    expect(sameBeat(p, change(p, (q) => { moveTrack(q, BASS, 0); }))).toBe(true);
    const more = change(p, (q) => { addTrack(q, 'lead'); });
    const d = diff(p, more);
    expect(d).toHaveLength(1);
    expect([d[0].part.kind, d[0].only]).toEqual(['track', 'b']);
    expect(diff(more, p)[0].only).toBe('a');
  });
});

describe('joining two versions', () => {
  const base = plainProject();
  it('takes from each side what only that side changed', () => {
    const mine = change(base, (q) => { q.patterns[0].steps[BASS][3] = hit([40]); q.bpm = 130; });
    const theirs = change(base, (q) => { q.patterns[0].steps[HAT][1] = hit(); q.tracks[CHORD].vol = -20; });
    const plan = planMerge(base, mine, theirs);
    expect(plan.items.some((x) => x.conflict)).toBe(false);
    const r = merged(plan);
    expect(r.bpm).toBe(130);
    expect(r.patterns[0].steps[BASS][3].on).toBe(true);
    expect(r.patterns[0].steps[HAT][1].on).toBe(true);
    expect(r.tracks[CHORD].vol).toBe(-20);
    // whichever side it is started from
    expect(sameBeat(r, merged(planMerge(base, theirs, mine)))).toBe(true);
    // the versions themselves are left alone
    expect(theirs.bpm).toBe(base.bpm);
  });
  it('a map drawn on one side and an edit made on the other come together', () => {
    const mine = change(base, (q) => { q.patterns[0].at = [0.1, 0.9]; q.tracks[HAT].pin = 0; });
    const theirs = change(base, (q) => { q.patterns[0].steps[HAT][1] = hit(); q.patterns[0].at = undefined; });
    const r = merged(planMerge(base, theirs, mine));
    expect(r.patterns[0].at).toEqual([0.1, 0.9]);
    expect(r.tracks[HAT].pin).toBe(0);
    expect(r.patterns[0].steps[HAT][1].on).toBe(true);
    const { list } = commit(emptyLog(), { id: 'a', name: 'A', at: 1, project: r });
    expect(projectOf(list[0]).patterns[0].at).toEqual([0.1, 0.9]);
  });
  it('asks where both changed the same part, and keeps mine until told', () => {
    const mine = change(base, (q) => { q.bpm = 130; q.tracks[LEAD].pan = 0.5; });
    const theirs = change(base, (q) => { q.bpm = 90; });
    const plan = planMerge(base, mine, theirs);
    const tempo = plan.items.find((x) => x.part.kind === 'tempo')!;
    expect(plan.items.filter((x) => x.conflict)).toEqual([tempo]);
    expect(merged(plan).bpm).toBe(130);
    const r = merged(plan, { [tempo.id]: 'theirs' });
    expect([r.bpm, r.tracks[LEAD].pan]).toEqual([90, 0.5]);
  });
  it('the same change on both sides is no question', () => {
    const both = change(base, (q) => { q.bpm = 100; });
    expect(planMerge(base, both, structuredClone(both)).items).toEqual([]);
  });
  it('brings a new track with its clips and its place in the song, and takes a deleted one out', () => {
    const song = change(base, (q) => { q.arr = [{ track: KICK, scene: 0, start: 0, bars: 4 }, { track: CHORD, scene: 0, start: 0, bars: 4 }]; });
    const mine = change(song, (q) => { removeTrack(q, SNARE); q.bpm = 111; });
    const theirs = change(song, (q) => {
      addTrack(q, 'lead');
      const n = q.tracks.length - 1;
      q.patterns[0].steps[n][0] = hit([72]); q.patterns[0].has[n] = true;
      q.arr.push({ track: n, scene: 0, start: 0, bars: 2 });
    });
    const plan = planMerge(song, mine, theirs);
    expect(plan.items.filter((x) => x.conflict)).toEqual([]);
    const r = merged(plan);
    expect(r.tracks).toHaveLength(song.tracks.length);
    expect(r.tracks.some((t) => t.name === 'Snare')).toBe(false);
    const n = r.tracks.length - 1;
    expect(r.patterns[0].steps[n][0].notes).toEqual([72]);
    expect(r.arr.map((b) => r.tracks[b.track].name).sort()).toEqual(['Chord', 'Kick', r.tracks[n].name].sort());
    for (const pt of r.patterns) expect([pt.steps.length, pt.has.length, pt.trackLen.length]).toEqual([n + 1, n + 1, n + 1]);
  });
  it('a track deleted here and changed there is a question', () => {
    const mine = change(base, (q) => { removeTrack(q, BASS); });
    const theirs = change(base, (q) => { q.tracks[BASS].vol = 0; });
    const [x] = planMerge(base, mine, theirs).items;
    expect([x.part.kind, x.conflict, x.side]).toEqual(['track', true, 'theirs']);
    expect(merged(planMerge(base, mine, theirs), { [x.id]: 'mine' }).tracks.some((t) => t.name === 'Bass')).toBe(false);
  });
  it('drops the curve of a device that did not come along, and gives a longer scene its rows', () => {
    const theirs = change(base, (q) => {
      q.tracks[BASS].devices = [{ id: 'x1', kind: 'filter', on: true, params: {} }];
      q.patterns[0].auto = [{ track: BASS, param: 'd:x1.cutoff', points: [{ t: 0, v: 200 }] }];
      q.patterns[0].length = 32;
      q.patterns[0].trackLen[BASS] = 32;
      for (const row of q.patterns[0].steps) while (row.length < 32) row.push({ ...hit(), on: false });
      q.patterns[0].steps[BASS][20] = hit([36]);
    });
    const plan = planMerge(base, base, theirs);
    expect(merged(plan).patterns[0].auto).toHaveLength(1);
    const r = merged(plan, { [plan.items.find((x) => x.part.kind === 'effects')!.id]: 'mine' });
    expect(r.patterns[0].auto).toBeUndefined();
    expect(r.patterns[0].steps.every((row) => row.length >= 32)).toBe(true);
    expect(r.patterns[0].trackLen[KICK]).toBe(16);
  });
  it('without a common version every difference is a question', () => {
    const plan = planMerge(null, base, change(base, (q) => { q.bpm = 90; q.swing = 0.3; }));
    expect(plan.items.map((x) => [x.side, x.conflict])).toEqual([['mine', true], ['mine', true]]);
  });
});

describe('the log of versions', () => {
  const p = plainProject();
  const at = (log: VersionLog, id: string, bpm: number, parents?: string[]) => commit(log, { id, name: id, at: 0, project: change(p, (q) => { q.bpm = bpm; }), parents });
  /** a → b → d, a → c, and m = b + c */
  const log = () => at(at(at(at(emptyLog(), 'a', 100), 'b', 101), 'c', 102, ['a']), 'd', 103, ['b']);

  it('gives back the beat it was given', () => {
    const l = commit(emptyLog(), { id: 'x', name: 'x', at: 1, project: p });
    expect(projectOf(l.list[0])).toEqual(JSON.parse(JSON.stringify(p)));
    expect(projectOf(l.list[0])).not.toBe(projectOf(l.list[0]));
  });
  it('finds where two versions part, and puts branches in columns', () => {
    const l = log();
    expect(commonAncestor(l, 'c', 'd')?.id).toBe('a');
    expect(commonAncestor(l, 'b', 'd')?.id).toBe('b');
    expect([...lanes(l)]).toEqual([['a', 0], ['b', 0], ['c', 1], ['d', 0]]);
    const joined = at(l, 'm', 104, ['d', 'c']);
    expect(commonAncestor(joined, 'm', 'c')?.id).toBe('c');
    expect(commonAncestor(at(emptyLog(), 'z', 1), 'z', 'nope')).toBeUndefined();
  });
  it('closes the gap when a version is deleted', () => {
    const l = dropVersion(log(), 'b');
    expect(l.list.find((v) => v.id === 'd')!.parents).toEqual(['a']);
    expect(dropVersion(l, 'd').head).toBe('a');
  });
  it('guesses which version a beat from outside was made from', () => {
    const l = log();
    expect(nearest(l, change(p, (q) => { q.bpm = 101; q.tracks[LEAD].vol = -3; }))?.id).toBe('b');
    const other = change(p, (q) => { q.patterns.forEach((pt) => { pt.has.fill(false); pt.steps.forEach((r) => r.forEach((s) => { s.on = false; })); }); });
    expect(nearest(l, other)).toBeNull();
  });
  it('gives a beat from a link its samples back', () => {
    const mine = change(p, (q) => { Object.assign(q.tracks[LEAD], { sample: 's1', sampleName: 'hum.wav', root: 60 }); });
    const theirs = change(mine, (q) => { q.tracks[LEAD].sample = null; delete q.tracks[LEAD].root; });
    expect(sameBeat(mine, adoptSamples(theirs, mine))).toBe(true);
  });
});
