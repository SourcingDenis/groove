import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultProject, type Project } from '../src/model';
import { compact, expand, type CompactProject } from '../src/projects';
import { Library } from '../src/store/library';
import { loadSample, saveSample } from '../src/store/persist';
import { Store } from '../src/store/store';
import { decide, Sync, versionOf, type Remote } from '../src/store/sync';

/** The server of supabase/setup.sql, in memory. */
class Server {
  rows = new Map<string, { name: string; data: string | null; rev: number }>();
  files = new Map<string, Blob>();
  offline = false;
  /** runs just before a push lands */
  before: (() => Promise<void>) | null = null;
  remote(uid = 'u1'): Remote {
    const up = () => { if (this.offline) throw new TypeError('Failed to fetch'); };
    const k = (id: string) => `${uid}/${id}`;
    return {
      uid,
      list: async () => { up(); return [...this.rows].filter(([key]) => key.startsWith(`${uid}/`)).map(([key, r]) => ({ id: key.slice(uid.length + 1), rev: r.rev, deleted: r.data === null })); },
      fetch: async (id) => { up(); const r = this.rows.get(k(id)); return r ? { name: r.name, rev: r.rev, data: r.data && JSON.parse(r.data) } : null; },
      push: async (id, base, name, data) => {
        up();
        const b = this.before; this.before = null; await b?.();
        const r = this.rows.get(k(id));
        if ((r?.rev ?? null) !== base) return null;
        const rev = (r?.rev ?? 0) + 1;
        this.rows.set(k(id), { name, data: data && JSON.stringify(data), rev });
        return rev;
      },
      putSample: async (id, blob) => { up(); if (blob.size > 100) return false; this.files.set(k(id), blob); return true; },
      getSample: async (id) => { up(); return this.files.get(k(id)) ?? null; },
    };
  }
}

/** A browser of its own: storage, store, library. */
class Device {
  private idb = new IDBFactory();
  store = new Store();
  library = new Library(this.store);
  sync = new Sync(this.library, (n) => `${n} (other)`);
  /** Runs with this browser's storage, and writes the autosave before another device takes the stage. */
  async on<T>(fn: () => T | Promise<T>): Promise<T> {
    const before = globalThis.indexedDB;
    globalThis.indexedDB = this.idb;
    try {
      const out = await fn();
      await this.library.flush();
      return out;
    } finally { globalThis.indexedDB = before; }
  }
  bpm = (n: number) => this.on(() => this.store.setBpm(n));
  round(s: Server, uid?: string) {
    return this.on(async () => {
      let r = await this.sync.run(s.remote(uid));
      for (let i = 0; r.again && i < 3; i++) r = await this.sync.run(s.remote(uid));
      return r;
    });
  }
  names = () => this.on(async () => (await this.library.list()).map((m) => m.name).sort());
  make = (name: string, bpm = 100) => this.on(async () => { await this.library.create(name, beat(bpm)); return this.library.current!.id; });
}
const beat = (bpm: number): Project => ({ ...defaultProject(), bpm });
const device = async () => { const d = new Device(); await d.on(() => d.library.start()); return d; };

let s: Server, a: Device, b: Device;
beforeEach(async () => { s = new Server(); a = await device(); b = await device(); });

describe('what to do with a project', () => {
  const live = { id: 'x', rev: 2, deleted: false }, gone = { id: 'x', rev: 2, deleted: true };
  const seen = { rev: 2, hash: 'h' }, old = { rev: 1, hash: 'h' };
  it.each([
    ['h', null, null, 'push'], ['h', null, seen, 'push'], [null, null, seen, 'forget'],
    ['h', live, seen, 'none'], ['new', live, seen, 'push'], ['h', live, old, 'pull'], ['new', live, old, 'merge'], ['h', live, null, 'merge'],
    [null, live, null, 'pull'], [null, live, seen, 'push-delete'], [null, live, old, 'pull'],
    ['h', gone, old, 'delete-here'], ['new', gone, old, 'push'], ['h', gone, null, 'push'], [null, gone, old, 'forget'], [null, gone, null, 'none'],
  ] as const)('here %s, server %o, before %o: %s', (l, r, base, what) => expect(decide(l, r, base)).toBe(what));
});

describe('versions', () => {
  it('are the same after a trip to the server, and whatever scene is on screen', () => {
    const p = beat(99);
    const back = expand(JSON.parse(JSON.stringify(compact(p))) as CompactProject);
    expect(versionOf('n', back)).toBe(versionOf('n', p));
    expect(versionOf('n', { ...p, current: 3 })).toBe(versionOf('n', p));
    expect(versionOf('m', p)).not.toBe(versionOf('n', p));
    expect(versionOf('n', beat(98))).not.toBe(versionOf('n', p));
  });
});

describe('two devices', () => {
  it('get each other’s projects, but not the untouched first one', async () => {
    await a.make('A'); await b.make('B');
    await a.round(s); await b.round(s); await a.round(s);
    expect(await a.names()).toEqual(['A', 'B', 'My beat']);
    expect(await b.names()).toEqual(['A', 'B', 'My beat']);
    expect(s.rows.size).toBe(2);
  });

  it('pass on edits, names and deletions, the open project included', async () => {
    const id = await a.make('A');
    await a.round(s); await b.round(s);
    await b.on(() => b.library.open(id));
    await a.bpm(150);
    await a.on(() => a.library.rename(id, 'A2'));
    await a.round(s); await b.round(s);
    expect(b.store.get().bpm).toBe(150);
    expect(b.library.current?.name).toBe('A2');
    expect(await b.names()).toEqual(['A2', 'My beat']);
    const rev = s.rows.get(`u1/${id}`)!.rev;
    await b.round(s); await a.round(s);
    expect(s.rows.get(`u1/${id}`)!.rev).toBe(rev); // nothing goes back and forth
    await a.on(() => a.library.remove(id));
    await a.round(s); await b.round(s);
    expect(await b.names()).toEqual(['My beat']);
    expect(b.library.current?.id).not.toBe(id);
  });

  it('keep both versions when both edited, and make one copy only', async () => {
    const id = await a.make('A');
    await a.round(s); await b.round(s);
    await b.on(() => b.library.open(id));
    await a.bpm(150); await b.bpm(160);
    await a.round(s); await b.round(s); await a.round(s); await b.round(s);
    for (const d of [a, b]) {
      expect(await d.names()).toEqual(['A', 'A (other)', 'My beat']);
      const bpm = await d.on(async () => (await d.library.list()).filter((m) => m.name !== 'My beat').map((m) => `${m.name} ${m.bpm}`).sort());
      expect(bpm).toEqual(['A (other) 150', 'A 160']);
    }
    expect(b.store.get().bpm).toBe(160); // the open one was not touched
  });

  it('an edit wins over a deletion, on either side', async () => {
    const x = await a.make('X'), y = await a.make('Y');
    await a.round(s); await b.round(s);
    await b.on(() => b.library.open(x)); await b.bpm(160);
    await b.on(() => b.library.remove(y));
    await a.on(() => a.library.remove(x)); await a.bpm(150); // Y is the open one again
    await a.on(() => a.library.open(y)); await a.bpm(151);
    await a.round(s); await b.round(s); await a.round(s);
    expect(await a.names()).toEqual(['My beat', 'X', 'Y']);
    expect(await b.names()).toEqual(['My beat', 'X', 'Y']);
  });

  it('a deletion undone after it reached the server comes back everywhere', async () => {
    const id = await a.make('A');
    await a.round(s); await b.round(s);
    const rec = await a.on(() => a.library.snapshot(id));
    await a.on(() => a.library.remove(id));
    await a.round(s); await b.round(s);
    expect(await b.names()).toEqual(['My beat']);
    await a.on(() => a.library.restore(rec!));
    await a.round(s); await b.round(s);
    expect(await b.names()).toEqual(['A', 'My beat']);
  });
});

describe('getting in each other’s way', () => {
  it('the open project is left alone while it is in use, and nothing is lost', async () => {
    const id = await a.make('A');
    await a.round(s); await b.round(s);
    await b.on(() => b.library.open(id));
    b.library.mayReplace = () => false;
    await a.bpm(150);
    await a.round(s);
    expect((await b.round(s)).again).toBe(true);
    expect(b.store.get().bpm).toBe(100);
    b.library.mayReplace = null;
    await b.round(s);
    expect(b.store.get().bpm).toBe(150);
  });

  it('a write that lands at the same moment is noticed', async () => {
    const id = await a.make('A');
    await a.round(s); await b.round(s);
    await b.on(() => b.library.open(id));
    await a.bpm(150); await b.bpm(160);
    s.before = async () => { await a.round(s); };
    await b.round(s); await a.round(s);
    expect(await a.names()).toEqual(['A', 'A (other)', 'My beat']);
    expect(await b.names()).toEqual(['A', 'A (other)', 'My beat']);
  });

  it('a lost answer does not make a copy', async () => {
    const id = await a.make('A');
    const r = s.remote();
    await a.on(() => a.sync.run({ ...r, push: async (...x) => { await r.push(...x); throw new TypeError('cut off'); } }).catch(() => {}));
    expect(s.rows.has(`u1/${id}`)).toBe(true);
    await a.round(s);
    expect(await a.names()).toEqual(['A', 'My beat']);
  });

  it('offline or wiped, the server never costs this browser a project', async () => {
    await a.make('A'); await a.round(s);
    s.offline = true;
    await expect(a.round(s)).rejects.toThrow();
    s.offline = false; s.rows.clear();
    await a.round(s);
    expect(await a.names()).toEqual(['A', 'My beat']);
    expect(s.rows.size).toBe(1);
  });

  it('a project of a newer Groove is neither shown nor overwritten', async () => {
    s.rows.set('u1/z', { name: 'Z', rev: 1, data: JSON.stringify(compact({ ...defaultProject(), version: 99 })) });
    await a.round(s); await a.round(s);
    expect(await a.names()).toEqual(['My beat']);
    expect(s.rows.get('u1/z')!.rev).toBe(1);
  });
});

describe('two tabs of one browser', () => {
  it('a tab shows what the other one saved, and does not write its old version over it', async () => {
    const id = await a.make('A');
    const tab = new Device();
    (tab as unknown as { idb: IDBFactory }).idb = (a as unknown as { idb: IDBFactory }).idb;
    await tab.on(() => tab.library.start());
    expect(tab.library.current?.id).toBe(id);
    await new Promise((r) => setTimeout(r, 5));
    await a.bpm(170);
    await tab.round(s);
    expect(tab.store.get().bpm).toBe(170);
  });
});

describe('accounts and audio', () => {
  it('another account on the same browser does not get the first one’s projects', async () => {
    await a.make('A'); await a.round(s, 'u1');
    await a.make('B'); await a.round(s, 'u2');
    expect([...s.rows].map(([k, r]) => `${k.slice(0, 2)} ${r.name}`)).toEqual(['u1 A', 'u2 B']);
  });

  it('samples travel with the project; one the server refuses does not hold it back', async () => {
    await a.make('A');
    await a.on(async () => { await saveSample('s1', new Blob(['ok'])); await saveSample('s2', new Blob(['x'.repeat(200)])); });
    await a.on(() => { a.store.setSample(0, 's1', 'one'); a.store.setSample(1, 's2', 'two'); });
    expect((await a.round(s)).refused).toBe(1);
    await b.round(s);
    expect(await b.names()).toEqual(['A', 'My beat']);
    expect(await b.on(async () => (await loadSample('s1'))?.text())).toBe('ok');
    expect(await b.on(() => loadSample('s2'))).toBeNull();
  });
});
