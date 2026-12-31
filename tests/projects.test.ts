import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultProject, hit } from '../src/model';
import { compact, decodeShare, encodeShare, expand, fileName, fromFile, SHARE_PREFIX, shareUrl, toFile } from '../src/projects';
import {
  autosave, createProject, deleteProject, listProjects, openCurrent, openProject, renameProject, saveProject, saveProjectTo,
} from '../src/store/persist';

function busyProject() {
  const p = defaultProject();
  p.patterns[2].length = 32;
  p.patterns[2].trackLen = p.tracks.map((_, i) => (i === 2 ? 12 : 32));
  p.patterns[2].steps.forEach((r) => { while (r.length < 32) r.push({ ...r[0], on: false, notes: [] }); });
  p.patterns[2].steps[3][17] = { ...hit([40], 0.7), len: 3, slide: true, locks: { tone: 0.2 } };
  p.patterns[2].has[3] = true;
  p.patterns[2].auto = [{ track: 3, param: 'vol', points: [{ t: 0, v: -10 }, { t: 8, v: -2 }] }];
  p.arr = [{ track: 0, scene: 0, start: 0, bars: 2 }];
  // the map: a place that was dragged, a ride, a pinned track
  p.patterns[2].at = [0.25, 0.75];
  p.patterns[3].between = { a: 0, b: p.tracks.map((_, i) => (i % 3 ? null : 2)), shape: 'late' };
  p.tracks[1].pin = 0;
  return JSON.parse(JSON.stringify(p));
}

describe('compact form', () => {
  it('round-trips a project exactly', () => {
    const p = busyProject();
    expect(expand(compact(p))).toEqual(p);
  });

  it('keeps only the steps that are not empty', () => {
    const c = compact(defaultProject());
    const on = defaultProject().patterns[0].steps.flat().filter((s) => s.on).length;
    expect(c.patterns[0].s.length).toBe(on);
    expect(c.patterns[5].s.length).toBe(0);
  });
});

describe('beat links', () => {
  it('encodes and decodes a project, without sampler audio', async () => {
    const p = busyProject();
    p.tracks[7].sample = 'abc';
    p.tracks[7].sampleName = 'vox.wav';
    const code = await encodeShare(p);
    expect(code[0]).toBe('z');
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = await decodeShare(SHARE_PREFIX + code);
    expect(back?.patterns[2].steps[3][17]).toEqual(p.patterns[2].steps[3][17]);
    expect(back?.tracks[7].sample).toBeNull();
    expect(back?.tracks[7].sampleName).toBe('vox.wav');
    expect(back?.arr).toEqual(p.arr);
    expect(back?.patterns[2].at).toEqual([0.25, 0.75]);
    expect(back?.patterns[3].between).toEqual(p.patterns[3].between);
    expect(back?.tracks[1].pin).toBe(0);
  });

  it('keeps the default project short enough for a chat message', async () => {
    const url = shareUrl({ origin: 'https://x.io', pathname: '/groove/' }, await encodeShare(defaultProject()));
    expect(url.length).toBeLessThan(3000);
  });

  it('returns null for a broken link', async () => {
    expect(await decodeShare('#beat=zAAAA')).toBeNull();
    expect(await decodeShare('#beat=q123')).toBeNull();
    expect(await decodeShare('')).toBeNull();
  });
});

describe('.groove files', () => {
  it('carries the project and its samples', async () => {
    const p = defaultProject();
    p.tracks[7].sample = 's1';
    const text = await toFile('My jam', p, { s1: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' }) });
    const back = fromFile(text);
    expect(back.name).toBe('My jam');
    expect(back.project.tracks[7].sample).toBe('s1');
    expect([...new Uint8Array(await back.samples.s1.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(back.samples.s1.type).toBe('audio/wav');
  });

  it('refuses other files', () => {
    expect(() => fromFile('hello')).toThrow();
    expect(() => fromFile('{"format":"other"}')).toThrow();
    expect(() => fromFile('{"format":"groove","project":{"version":99,"tracks":[],"patterns":[]}}')).toThrow();
  });

  it('makes a safe file name', () => {
    expect(fileName('Мій біт #2!')).toBe('мій-біт-2.groove');
    expect(fileName('  ')).toBe('beat.groove');
  });
});

describe('saved projects', () => {
  it('turns the old single autosave into the first project, then lists, renames, opens and deletes', async () => {
    const old = defaultProject();
    old.bpm = 99;
    await saveProject(old);
    const first = await openCurrent();
    expect(first?.meta.name).toBe('My beat');
    expect(first?.project.bpm).toBe(99);

    const b = defaultProject();
    b.bpm = 140;
    const meta = await createProject('Second', b);
    expect(meta).not.toBeNull();
    expect((await openCurrent())?.project.bpm).toBe(140);

    b.bpm = 141;
    await saveProjectTo(meta!.id, b);
    await renameProject(meta!.id, 'Renamed');
    const list = await listProjects();
    expect(list.map((m) => m.name).sort()).toEqual(['My beat', 'Renamed']);
    expect((await openProject(meta!.id))?.bpm).toBe(141);

    await openProject(first!.meta.id);
    expect((await openCurrent())?.project.bpm).toBe(99);
    await deleteProject(first!.meta.id);
    expect((await listProjects()).length).toBe(1);
    expect((await openCurrent())?.meta.name).toBe('Renamed');
  });
});

describe('a page closed right after a change', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', storage); });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** changes the tempo and leaves; what is in localStorage at that very moment is what a killed page keeps */
  async function change(id: string, bpm: number) {
    let tell = (_: ReturnType<typeof defaultProject>) => {};
    const saver = autosave((fn) => { tell = fn; return () => {}; }, () => id);
    tell({ ...defaultProject(), bpm });
    const done = saver.leave();
    const kept = new Map(store);
    await done;
    return kept;
  }

  it('writes the change down at once, and forgets it when the database has it', async () => {
    const meta = await createProject('Leaving', defaultProject());
    const kept = await change(meta!.id, 91);
    expect(kept.size).toBe(1);
    expect(store.size).toBe(0);
    expect((await openCurrent())?.project.bpm).toBe(91);
  });

  it('brings back a change that never reached the database, once', async () => {
    const meta = await createProject('Killed', defaultProject());
    const kept = await change(meta!.id, 92);
    // the page died before the write: the database is as it was, a second ago
    await saveProjectTo(meta!.id, { ...defaultProject(), bpm: 100 });
    for (const [k, v] of kept) store.set(k, JSON.stringify({ ...JSON.parse(v), at: Date.now() + 1000 }));
    const opened = await openCurrent();
    expect(opened?.project.bpm).toBe(92);
    expect(opened?.meta.name).toBe('Killed');
    expect(store.size).toBe(0);
  });

  it('never puts an old change over a newer save, and survives a broken one', async () => {
    const meta = await createProject('Newer', defaultProject());
    const kept = await change(meta!.id, 93);
    for (const [k, v] of kept) store.set(k, JSON.stringify({ ...JSON.parse(v), at: 1 }));
    await saveProjectTo(meta!.id, { ...defaultProject(), bpm: 101 });
    expect((await openCurrent())?.project.bpm).toBe(101);
    for (const k of kept.keys()) store.set(k, '{broken');
    expect((await openCurrent())?.project.bpm).toBe(101);
    expect(store.size).toBe(0);
    await deleteProject(meta!.id);
  });
});
