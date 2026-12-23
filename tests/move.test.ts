import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultProject } from '../src/model';
import { hideMoveOffer, MOVE_PAGE, moveIn, moveOffered, NEW_SITE, OLD_SITE, unpack } from '../src/move';
import { listIdeas, listProjects, loadSample, openCurrent } from '../src/store/persist';

const wait = { first: 200, closed: 50 };
const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const record = (id: string, name = id) => ({ id, name, updated: 5, project: JSON.parse(JSON.stringify(defaultProject())) });

/** The site's window, and the small one it opens. */
function windows() {
  let listener: ((e: MessageEvent) => void) | null = null;
  const kept = new Map<string, string>();
  const answers: string[] = [];
  const small = { closed: false, postMessage: (m: { t: string }, to: string) => { expect(to).toBe(OLD_SITE); answers.push(m.t); } };
  const host = {
    open: (url: string) => { expect(url).toBe(MOVE_PAGE); return small; },
    addEventListener: (_: string, f: never) => { listener = f; },
    removeEventListener: () => { listener = null; },
    localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) },
  };
  const say = (data: object, from: object = {}) => listener?.({ origin: OLD_SITE, source: small, data: { groove: 'move', ...data }, ...from } as unknown as MessageEvent);
  return { host: host as unknown as Window, small, say, kept, answers };
}

beforeEach(() => { globalThis.indexedDB = new IDBFactory(); });

describe('moving in from the old address', () => {
  it('saves everything, with its audio, and opens the beat that was open there', async () => {
    const w = windows();
    w.kept.set('groove.lang', 'en');
    const done = moveIn(w.host, wait);
    w.say({ t: 'item', store: 'samples', id: 's1', value: { grooveFile: bytes('kick'), type: 'audio/wav' } });
    w.say({ t: 'item', store: 'ideas', id: 'i1', value: { id: 'i1', created: 1, audio: { grooveFile: bytes('hum'), type: 'audio/webm' } } });
    w.say({ t: 'item', store: 'projects', id: 'a', value: record('a') });
    w.say({ t: 'item', store: 'projects', id: 'b', value: record('b') });
    w.say({ t: 'item', store: 'settings', id: 'settings', value: { 'groove.lang': 'uk', 'groove.theme': 'light', 'groove.soundKey': 'secret', other: 'x' } });
    w.say({ t: 'end', total: 5, current: 'a' });
    expect(await done).toEqual({ projects: 2, presets: 0, ideas: 1 });
    expect((await listProjects()).map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect((await openCurrent())?.meta.id).toBe('a');
    const kick = await loadSample('s1');
    expect([kick?.type, await kick?.text()]).toEqual(['audio/wav', 'kick']);
    expect(await ((await listIdeas())[0] as unknown as { audio: Blob }).audio.text()).toBe('hum');
    expect([...w.kept]).toEqual([['groove.lang', 'en'], ['groove.theme', 'light']]);
    expect(w.answers).toEqual(Array(6).fill('next'));
  });

  it('never writes over what is already here', async () => {
    for (const name of ['first', 'second']) {
      const w = windows();
      const done = moveIn(w.host, wait);
      w.say({ t: 'item', store: 'projects', id: 'a', value: record('a', name) });
      w.say({ t: 'end', total: 1 });
      expect((await done).projects).toBe(name === 'first' ? 1 : 0);
    }
    expect((await listProjects()).map((p) => p.name)).toEqual(['first']);
  });

  it('listens only to the window it opened, at the old address', async () => {
    const w = windows();
    const done = moveIn(w.host, wait);
    w.say({ t: 'item', store: 'projects', id: 'x', value: record('x') }, { origin: 'https://evil.com' });
    w.say({ t: 'item', store: 'projects', id: 'y', value: record('y') }, { source: {} });
    w.say({ t: 'end', total: 0 });
    expect(await done).toEqual({ projects: 0, presets: 0, ideas: 0 });
    expect(await listProjects()).toEqual([]);
  });

  it('says what went wrong', async () => {
    await expect(moveIn({ ...windows().host, open: () => null } as unknown as Window, wait)).rejects.toMatchObject({ problem: 'blocked' });
    await expect(moveIn(windows().host, wait)).rejects.toMatchObject({ problem: 'silent' });
    const shut = windows();
    const early = moveIn(shut.host, { first: 5000, closed: 50 });
    shut.small.closed = true;
    await expect(early).rejects.toMatchObject({ problem: 'closed' });
    const lost = windows();
    const short = moveIn(lost.host, wait);
    lost.say({ t: 'end', total: 3 });
    await expect(short).rejects.toMatchObject({ problem: 'failed' });
  });

  it('is offered at the new address only, until it is used or closed', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(moveOffered('http://localhost:5173', storage)).toBe(false);
    expect(moveOffered(NEW_SITE, storage)).toBe(true);
    hideMoveOffer(storage);
    expect(moveOffered(NEW_SITE, storage)).toBe(false);
  });

  it('leaves plain values as they are', () => {
    expect(unpack({ a: [1], b: null, c: 'x' })).toEqual({ a: [1], b: null, c: 'x' });
  });
});
