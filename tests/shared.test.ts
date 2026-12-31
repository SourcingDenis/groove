import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isShared, sharedPage, sitemap } from '../beats-plugin';
import { cleanUrl } from '../src/analytics';
import { defaultProject, migrate, type Project } from '../src/model';
import { decodeShare, encodeShare } from '../src/projects';
import { MAX_FILE, publish, PublishError, readLink, readShared, remix, silentTracks, toHear, unpublish, type SharedAnswer, type SharedRow, type SharedShelf } from '../src/store/shared';
import { parseRoute, REMIX_HASH, sharedHref, sharedPath } from '../src/ui/site/route';

const ID = 'abcdef0123456789';

/** The server of supabase/setup.sql, in memory. */
class Server {
  row: (SharedRow & { project_id: string; ready: boolean }) | null = null;
  files = new Map<string, Blob>();
  /** the connection breaks at this file */
  breaksAt: string | null = null;
  made = 0;
  shelf: SharedShelf = {
    mine: async (p) => (this.row?.project_id === p ? { id: ID, author: this.row.author, ready: this.row.ready, hidden: false, plays: 0, takes: 0 } : null),
    create: async (row) => { this.made++; this.row = JSON.parse(JSON.stringify({ ...row, ready: false })); return ID; },
    write: async (_, row) => { Object.assign(this.row!, JSON.parse(JSON.stringify(row))); },
    files: async () => [...this.files.keys()],
    putFile: async (_, s, b) => { if (s === this.breaksAt) throw new TypeError('Failed to fetch'); this.files.set(s, b); },
    dropFiles: async (_, all) => { all.forEach((s) => this.files.delete(s)); },
    remove: async () => { this.row = null; },
  };
  /** what get_shared says */
  answer(): SharedAnswer | null {
    return this.row?.ready ? { id: ID, name: this.row.name, author: this.row.author, data: this.row.data, parent: null } : null;
  }
}

const voice = new Blob(['voice'], { type: 'audio/webm' });
const loop = new Blob(['loop'], { type: 'audio/wav' });
const here: Record<string, Blob> = { v: voice, l: loop };
const load = async (s: string) => here[s] ?? null;
function song(...samples: string[]): Project {
  const p = defaultProject();
  samples.forEach((s, i) => { p.tracks[p.tracks.length - 1 - i].sample = s; });
  return p;
}
const give = (project: Project, extra = {}) => ({ projectId: 'p1', name: 'Night', author: ' Ann ', project, ...extra });

let s: Server;
beforeEach(() => { s = new Server(); });

describe('giving a beat a link', () => {
  it('carries the notes and every byte of the audio', async () => {
    const p = song('v', 'l');
    expect(await publish(s.shelf, give(p), load)).toBe(ID);
    const got = readShared(s.answer()!)!;
    expect(got.project).toEqual(migrate(JSON.parse(JSON.stringify(p))));
    expect(got.author).toBe('Ann');
    expect(await s.files.get('v')!.text()).toBe('voice');
    expect(await s.files.get('l')!.text()).toBe('loop');
  });
  it('opens nothing when the audio broke off, and goes on from there', async () => {
    s.breaksAt = 'l';
    await expect(publish(s.shelf, give(song('v', 'l')), load)).rejects.toThrow('Failed to fetch');
    expect(s.answer()).toBeNull();
    s.breaksAt = null;
    await publish(s.shelf, give(song('v', 'l')), load);
    expect(s.made).toBe(1);
    expect(s.answer()).not.toBeNull();
  });
  it('keeps the link for the next version, and the version before when that one breaks off', async () => {
    await publish(s.shelf, give(song('v')), load);
    s.breaksAt = 'l';
    await expect(publish(s.shelf, give({ ...song('l'), bpm: 90 }), load)).rejects.toThrow();
    expect(readShared(s.answer()!)!.project.bpm).toBe(defaultProject().bpm);
    expect(s.files.has('v')).toBe(true);
    s.breaksAt = null;
    await publish(s.shelf, give({ ...song('l'), bpm: 90 }), load);
    expect(s.made).toBe(1);
    expect(readShared(s.answer()!)!.project.bpm).toBe(90);
    expect([...s.files.keys()]).toEqual(['l']);
  });
  it('sends nothing at all when something is wrong with the beat', async () => {
    const wrong = async (p: Project, get = load) => publish(s.shelf, give(p), get).catch((e: PublishError) => [e.problem, e.names]);
    const name = defaultProject().tracks.at(-1)!.name;
    expect(await wrong(song('gone'))).toEqual(['missing', [name]]);
    expect(await wrong(song('v'), async () => ({ size: MAX_FILE + 1 }) as Blob)).toEqual(['bigfile', [name]]);
    const huge = song();
    huge.tracks[0].name = 'ї'.repeat(2_600_000); // over the limit in bytes, not in letters
    expect(await wrong(huge)).toEqual(['bigbeat', []]);
    expect(s.row).toBeNull();
  });
  it('is taken back with its audio', async () => {
    await publish(s.shelf, give(song('v')), load);
    await unpublish(s.shelf, ID);
    expect(s.row).toBeNull();
    expect(s.files.size).toBe(0);
  });
});

describe('a remix', () => {
  it('is a project with audio of its own that remembers the original', async () => {
    const p = song('v', 'v');
    await publish(s.shelf, give(p), load);
    const kept = new Map<string, Blob>();
    let n = 0;
    const mine = await remix(readShared(s.answer()!)!, async (x) => s.files.get(x)!, { newId: () => `new${n++}`, save: async (id, b) => void kept.set(id, b) });
    expect(mine.tracks.slice(-2).map((t) => t.sample)).toEqual(['new0', 'new0']);
    expect(await kept.get('new0')!.text()).toBe('voice');
    expect(mine.from).toEqual({ id: ID, name: 'Night', author: 'Ann' });
    // it survives being saved and sent as a plain link; shared in its turn, it names the original as its parent
    expect(migrate(JSON.parse(JSON.stringify(mine)))!.from).toEqual(mine.from);
    expect((await decodeShare(await encodeShare(mine)))!.from).toEqual(mine.from);
    const next = new Server();
    await publish(next.shelf, give(mine), async (x) => kept.get(x) ?? null);
    expect(next.row!.parent_id).toBe(ID);
    expect(readShared(next.answer()!)!.project.from).toBeUndefined();
  });
  it('keeps nothing when a file did not come', async () => {
    await publish(s.shelf, give(song('v', 'l')), load);
    const save = vi.fn();
    const get = async (x: string) => { if (x === 'l') throw new Error('404'); return voice; };
    await expect(remix(readShared(s.answer()!)!, get, { newId: () => 'n', save })).rejects.toThrow('404');
    expect(save).not.toHaveBeenCalled();
  });
});

describe('what a visitor gets', () => {
  it('is refused, not half opened, when it can’t be read', () => {
    for (const data of [null, {}, { v: 2 }, { v: 1, patterns: [] }, { v: 1, patterns: [null], project: {} }]) {
      expect(readShared({ id: ID, name: 'x', author: '', parent: null, data } as unknown as SharedAnswer)).toBeNull();
    }
    const bad = { ...defaultProject(), from: { id: 1 } } as unknown as Project;
    expect(migrate(bad)!.from).toBeUndefined();
  });
  it('plays the song, or else a scene that has something in it', () => {
    const p = defaultProject();
    p.current = 5;
    expect(toHear(p)).toMatchObject({ current: 0, mode: 'session' });
    p.arr = [{ track: 0, scene: 0, start: 0, bars: 4 }];
    p.arrLoop = { start: 1, bars: 1 };
    expect(toHear(p)).toMatchObject({ mode: 'arrangement', arrLoop: null });
    expect(p.current).toBe(5);
  });
});

describe('a beat that is all in its link', () => {
  const none = async (): Promise<Blob> => { throw new Error('nothing to ask for'); };
  const keep = { newId: () => 'n', save: async () => {} };
  it('comes with its name, and its remix says what it was made from', async () => {
    const got = (await readLink(await encodeShare({ ...defaultProject(), bpm: 97 }, 'Ніч')))!;
    expect(got).toMatchObject({ id: '', name: 'Ніч', parent: null });
    const mine = await remix(got, none, keep);
    expect(mine.bpm).toBe(97);
    const next = (await readLink(await encodeShare(mine, 'Day')))!;
    expect(next).toMatchObject({ name: 'Day', parent: { id: '', name: 'Ніч' } });
    await publish(s.shelf, give(mine), load);
    expect(s.row!.parent_id).toBeNull();
  });
  it('is read when the link is from before names, and refused when it is cut short', async () => {
    const old = (await readLink(await encodeShare(defaultProject())))!;
    expect(old.name).toBe('');
    expect((await remix(old, none, keep)).from).toBeUndefined();
    expect(await readLink((await encodeShare(defaultProject())).slice(0, 200))).toBeNull();
  });
  it('names the tracks that lost their recording, and only those with notes', async () => {
    const p = song('v');
    expect(silentTracks(p)).toEqual([]);
    p.tracks.at(-1)!.sample = null;
    expect(silentTracks(p)).toEqual([]);
    p.patterns[0].has[p.tracks.length - 1] = true;
    p.patterns[0].steps.at(-1)![0].on = true;
    expect(silentTracks((await readLink(await encodeShare(p)))!.project)).toEqual([p.tracks.at(-1)!.name]);
  });
});

describe('the address', () => {
  it('names the beat, on the page and in the app', () => {
    expect(sharedHref(ID)).toBe(`s/?b=${ID}`);
    expect(sharedPath('/groove/s/', `?b=${ID}&utm_source=x`)).toEqual({ name: 'shared', id: ID });
    expect(sharedPath('/s/', '?b=../x')).toEqual({ name: 'shared', id: null });
    expect(sharedPath('/b/s/x/', '')).toBeNull();
    expect(sharedPath('/bs/', '')).toBeNull();
    expect(parseRoute(`#/s/${ID}`)).toEqual({ name: 'shared', id: ID });
    expect(parseRoute(REMIX_HASH + ID)).toEqual({ name: 'app' });
  });
  it('is not told to Google', () => {
    for (const u of [`https://groovebox.online/s/?b=${ID}`, `https://groovebox.online/#/s/${ID}`, `https://groovebox.online/#/app/s/${ID}`, `https://groovebox.online/#/app/link/${ID}`, `https://groovebox.online/#beat=${ID}`]) expect(cleanUrl(u)).not.toContain(ID);
  });
  it('is one real page that search engines leave alone', () => {
    const page = sharedPage(readFileSync('index.html', 'utf8'), 'https://example.test/');
    expect(page).toContain('<base href="../" />');
    expect(page).toContain('noindex');
    expect(page).toContain('<title>Someone made a beat for you to hear · Groove</title>');
    expect(page).not.toMatch(/rel="canonical"|og:url|ld\+json/);
    expect(isShared('/s/?b=x')).toBe(true);
    expect(isShared('/b/s/')).toBe(false);
    expect(sitemap('https://example.test/')).not.toContain('/s/');
  });
});
