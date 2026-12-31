import { migrate, type Origin, type Project } from '../model';
import { compact, decodeLink, expand, type CompactProject } from '../projects';

/**
 * Beats given away by a short link, with their audio: publishing one, and what comes out at the other end. The server
 * itself is in connect/shared.svelte.ts, its rules in supabase/setup.sql.
 */

/** The author's side of the server. Every method throws when it can't answer. */
export interface SharedShelf {
  /** the link this project has already */
  mine(projectId: string): Promise<Published | null>;
  /** A new link; it opens nothing until `write` says `ready`. */
  create(row: SharedRow & { project_id: string }): Promise<string>;
  write(id: string, row: SharedRow & { ready: true }): Promise<void>;
  /** ids of the samples it holds for this beat */
  files(id: string): Promise<string[]>;
  putFile(id: string, sample: string, blob: Blob): Promise<void>;
  dropFiles(id: string, samples: string[]): Promise<void>;
  remove(id: string): Promise<void>;
}
export interface SharedRow { name: string; author: string; data: CompactProject; parent_id: string | null }
export interface Published { id: string; author: string; ready: boolean; hidden: boolean; plays: number; takes: number }

/** What a visitor gets. */
export interface SharedAnswer { id: string; name: string; author: string; data: CompactProject; parent: Origin | null }
export interface SharedBeat { id: string; name: string; author: string; project: Project; parent: Origin | null }

/** the bucket takes no larger file */
export const MAX_FILE = 20 * 1024 * 1024;
/** the table takes no larger beat; the server counts bytes */
export const MAX_DATA = 5_000_000;
export const MAX_AUTHOR = 60;
const MAX_NAME = 200;

/** `names`: the tracks it is about */
export class PublishError extends Error {
  constructor(public problem: 'missing' | 'bigfile' | 'bigbeat', public names: string[] = []) { super(problem); }
}

const sampleIds = (p: Project) => [...new Set(p.tracks.map((t) => t.sample).filter((s): s is string => !!s))];

/**
 * Gives the beat a link, or puts this version behind the link it has. Everything that can be wrong with the beat is
 * found before anything is sent. The audio goes first and the notes last, so a link never opens a beat without its
 * voice, and one that broke off half way leaves the version before it in place.
 */
export async function publish(
  shelf: SharedShelf,
  beat: { projectId: string; name: string; author: string; project: Project },
  load: (sample: string) => Promise<Blob | null>,
): Promise<string> {
  const { from, ...plain } = JSON.parse(JSON.stringify(beat.project)) as Project;
  const wanted = sampleIds(plain);
  const using = (bad: string[]) => plain.tracks.filter((t) => t.sample && bad.includes(t.sample)).map((t) => t.name);
  const blobs = new Map<string, Blob>();
  const missing: string[] = [];
  for (const s of wanted) {
    const b = await load(s);
    if (b) blobs.set(s, b);
    else missing.push(s);
  }
  if (missing.length) throw new PublishError('missing', using(missing));
  const big = [...blobs].filter(([, b]) => b.size > MAX_FILE).map(([s]) => s);
  if (big.length) throw new PublishError('bigfile', using(big));
  const data = compact(plain);
  if (new TextEncoder().encode(JSON.stringify(data)).length > MAX_DATA) throw new PublishError('bigbeat');

  const row: SharedRow = { name: beat.name.slice(0, MAX_NAME), author: beat.author.trim().slice(0, MAX_AUTHOR), data, parent_id: from?.id || null };
  const id = (await shelf.mine(beat.projectId))?.id ?? await shelf.create({ ...row, project_id: beat.projectId });
  const there = await shelf.files(id);
  for (const [s, b] of blobs) if (!there.includes(s)) await shelf.putFile(id, s, b);
  await shelf.write(id, { ...row, ready: true });
  // audio of the version before: nobody plays it any more. Left behind, it does no harm
  const old = there.filter((s) => !blobs.has(s));
  if (old.length) await shelf.dropFiles(id, old).catch(() => {});
  return id;
}

/** Takes the beat back: its audio first, as nobody may touch the files once the beat is gone. */
export async function unpublish(shelf: SharedShelf, id: string): Promise<void> {
  const files = await shelf.files(id);
  if (files.length) await shelf.dropFiles(id, files);
  await shelf.remove(id);
}

/** The server's answer as a beat; null when it can't be read (a newer Groove made it, or it is broken). */
export function readShared(a: SharedAnswer): SharedBeat | null {
  try {
    if (a.data?.v !== 1 || !Array.isArray(a.data.patterns)) return null;
    const project = migrate(expand(a.data));
    if (!project) return null;
    return { id: a.id, name: a.name, author: a.author, project, parent: a.parent };
  } catch {
    return null;
  }
}

/** A beat that is all in its link (`#beat=…`): no server, so no id, and no audio. Null when it can't be read. */
export async function readLink(code: string): Promise<SharedBeat | null> {
  const got = await decodeLink(code);
  if (!got) return null;
  const { from, ...project } = got.project;
  return { id: '', name: got.name, author: '', project, parent: from ?? null };
}

/** Tracks with notes for a recording that did not come with the link: they stay silent. */
export const silentTracks = (p: Project) => p.tracks.filter((t, i) => t.kind === 'sampler' && !t.sample && p.patterns.some((pt) => pt.has[i] && pt.steps[i].some((s) => s.on))).map((t) => t.name);

/**
 * Someone else's beat as a project of one's own: its audio is kept here under new ids, and it remembers what it was
 * made from. Throws when a file did not come, before there is a project with a hole in it.
 */
export async function remix(
  beat: SharedBeat,
  get: (sample: string) => Promise<Blob>,
  keep: { newId: () => string; save: (id: string, blob: Blob) => Promise<unknown> },
): Promise<Project> {
  const project = JSON.parse(JSON.stringify(beat.project)) as Project;
  const blobs = await Promise.all(sampleIds(project).map(async (s) => [s, await get(s)] as const));
  const ids = new Map<string, string>();
  for (const [s, b] of blobs) {
    const id = keep.newId();
    await keep.save(id, b);
    ids.set(s, id);
  }
  for (const t of project.tracks) if (t.sample) t.sample = ids.get(t.sample) ?? null;
  // a nameless beat (an old link) leaves nothing to say
  if (beat.id || beat.name) project.from = { id: beat.id, name: beat.name, author: beat.author };
  return project;
}

/** The beat as it should sound on its page: the song when there is one, else a scene that has something in it. */
export function toHear(p: Project): Project {
  const out = JSON.parse(JSON.stringify(p)) as Project;
  out.mode = out.arr.length ? 'arrangement' : 'session';
  out.arrLoop = null;
  const has = (i: number) => out.patterns[i]?.has.some(Boolean);
  if (!has(out.current)) out.current = Math.max(0, out.patterns.findIndex((_, i) => has(i)));
  return out;
}
