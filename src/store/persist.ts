import { openDB } from 'idb';
import { migrate, type Key, type Project } from '../model';
import type { UserPreset } from '../presets';
import type { Idea } from '../ideas';
import { emptyLog, type VersionLog } from '../versions';
import type { SyncState } from './sync';

const KEY = 'project';

const db = () =>
  openDB('groove', 5, {
    upgrade(d) {
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('samples')) d.createObjectStore('samples');
      if (!d.objectStoreNames.contains('presets')) d.createObjectStore('presets');
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects');
      if (!d.objectStoreNames.contains('ideas')) d.createObjectStore('ideas');
    },
  });

// --- several projects ---

export interface ProjectMeta {
  id: string;
  name: string;
  /** ms since epoch of the last save */
  updated: number;
  /** tempo and key, for the projects screen (listing only) */
  bpm?: number;
  key?: Key;
}

export interface ProjectRecord extends ProjectMeta {
  project: Project;
}

const CURRENT = 'currentId';
export const FIRST_NAME = 'My beat';

const newProjectId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * The project to open at start-up: the one last open. On the first run after projects arrived, the single
 * autosaved project becomes the first entry of the list.
 */
export async function openCurrent(): Promise<{ meta: ProjectMeta; project: Project } | null> {
  try {
    const d = await db();
    const id = (await d.get('kv', CURRENT)) as string | undefined;
    if (id) {
      const rec = (await d.get('projects', id)) as ProjectRecord | undefined;
      const project = rec && migrate(rec.project);
      if (rec && project) return { meta: { id: rec.id, name: rec.name, updated: rec.updated }, project };
    }
    const all = await listProjects();
    if (all.length) {
      const opened = await openProject(all[0].id);
      if (opened) return { meta: all[0], project: opened };
    }
    const old = migrate(await d.get('kv', KEY));
    if (!old) return null;
    const meta = await createProject(FIRST_NAME, old);
    return meta ? { meta, project: old } : null;
  } catch {
    return null;
  }
}

/** Every saved project, newest first (without the project data). */
export async function listProjects(): Promise<ProjectMeta[]> {
  try {
    const all = (await (await db()).getAll('projects')) as ProjectRecord[];
    return all.map(({ id, name, updated, project }) => ({ id, name, updated, bpm: project?.bpm, key: project?.key })).sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

/** Loads a project and makes it the one opened next time. */
export async function openProject(id: string): Promise<Project | null> {
  try {
    const d = await db();
    const rec = (await d.get('projects', id)) as ProjectRecord | undefined;
    const project = rec ? migrate(rec.project) : null;
    if (project) await d.put('kv', id, CURRENT);
    return project;
  } catch {
    return null;
  }
}

/** Saves a new project and makes it current; null when storage is blocked. */
export async function createProject(name: string, project: Project): Promise<ProjectMeta | null> {
  try {
    const d = await db();
    const meta: ProjectMeta = { id: newProjectId(), name: name.trim() || FIRST_NAME, updated: Date.now() };
    await d.put('projects', { ...meta, project } satisfies ProjectRecord, meta.id);
    await d.put('kv', meta.id, CURRENT);
    return meta;
  } catch {
    return null;
  }
}

export async function saveProjectTo(id: string, project: Project): Promise<void> {
  try {
    const d = await db();
    const rec = (await d.get('projects', id)) as ProjectRecord | undefined;
    await d.put('projects', { id, name: rec?.name ?? FIRST_NAME, updated: Date.now(), project } satisfies ProjectRecord, id);
  } catch {
    /* ignore */
  }
}

export async function renameProject(id: string, name: string): Promise<void> {
  try {
    const d = await db();
    const rec = (await d.get('projects', id)) as ProjectRecord | undefined;
    if (rec && name.trim()) await d.put('projects', { ...rec, name: name.trim() }, id);
  } catch {
    /* ignore */
  }
}

/** A saved project as stored, read without making it the open one (for Undo of a delete). */
export async function readProject(id: string): Promise<ProjectRecord | null> {
  try {
    return ((await (await db()).get('projects', id)) as ProjectRecord | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Puts a deleted project back as it was (same id, name and place in the list). */
export async function restoreProject(rec: ProjectRecord): Promise<void> {
  try {
    await (await db()).put('projects', rec, rec.id);
  } catch {
    /* ignore */
  }
}

export async function deleteProject(id: string): Promise<void> {
  try {
    const d = await db();
    await d.delete('projects', id);
    if ((await d.get('kv', CURRENT)) === id) await d.delete('kv', CURRENT);
  } catch {
    /* ignore */
  }
}

// --- versions (versions.ts): one entry per project. In `kv`, because a store of their own would need a new database version,
// and that cannot open while another tab still holds the old one ---

const versionsKey = (id: string) => `versions:${id}`;

export async function readVersions(id: string): Promise<VersionLog> {
  try {
    return ((await (await db()).get('kv', versionsKey(id))) as VersionLog | undefined) ?? emptyLog();
  } catch {
    return emptyLog();
  }
}

/** Changes the log as it is stored now, in one transaction, so that two tabs add to it and do not write over each other. Throws when storage is blocked. */
export async function changeVersions(id: string, fn: (log: VersionLog) => VersionLog): Promise<VersionLog> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const next = fn(((await tx.store.get(versionsKey(id))) as VersionLog | undefined) ?? emptyLog());
  await tx.store.put(next, versionsKey(id));
  await tx.done;
  return next;
}

export async function deleteVersions(id: string): Promise<void> {
  try {
    await (await db()).delete('kv', versionsKey(id));
  } catch {
    /* ignore */
  }
}

// --- for sync (store/sync.ts): these throw, because "could not read" must not look like "deleted" ---

export async function readAllProjects(): Promise<ProjectRecord[]> {
  return (await (await db()).getAll('projects')) as ProjectRecord[];
}

/** Writes (null: deletes) a project if `ok` still agrees with what is stored, in one transaction. */
export async function swapProject(id: string, next: { name: string; project: Project } | null, ok: (now: ProjectRecord | null) => boolean): Promise<boolean> {
  const tx = (await db()).transaction('projects', 'readwrite');
  const same = ok(((await tx.store.get(id)) as ProjectRecord | undefined) ?? null);
  if (same) await (next ? tx.store.put({ id, ...next, updated: Date.now() } satisfies ProjectRecord, id) : tx.store.delete(id));
  await tx.done;
  return same;
}

// --- for moving in from the old address (move.ts): these throw too ---

export type MovedStore = 'samples' | 'presets' | 'ideas' | 'projects';

/** Saves `value` unless something is already there under this id. True: it was new. */
export async function addMissing(store: MovedStore, id: string, value: unknown): Promise<boolean> {
  const tx = (await db()).transaction(store, 'readwrite');
  const isNew = (await tx.store.getKey(id)) === undefined;
  if (isNew) await tx.store.put(value, id);
  await tx.done;
  return isNew;
}

/** The project to open next time. */
export async function setCurrent(id: string): Promise<void> {
  const d = await db();
  if ((await d.getKey('projects', id)) !== undefined) await d.put('kv', id, CURRENT);
}

const SYNC = 'sync';

/** What was agreed with the server, by user. */
export async function readSyncStates(): Promise<Record<string, SyncState>> {
  return ((await (await db()).get('kv', SYNC)) as Record<string, SyncState> | undefined) ?? {};
}

export async function writeSyncState(uid: string, state: SyncState): Promise<void> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const all = ((await tx.store.get(SYNC)) as Record<string, SyncState> | undefined) ?? {};
  await tx.store.put({ ...all, [uid]: state }, SYNC);
  await tx.done;
}

/** Storage can be blocked (private mode); never let that break playback. */
export async function loadProject(): Promise<Project | null> {
  try {
    return migrate(await (await db()).get('kv', KEY));
  } catch {
    return null;
  }
}

export async function saveProject(p: Project): Promise<void> {
  try {
    await (await db()).put('kv', p, KEY);
  } catch {
    /* ignore */
  }
}

export async function saveSample(id: string, blob: Blob): Promise<void> {
  try {
    await (await db()).put('samples', blob, id);
  } catch {
    /* ignore: the sample still plays this session */
  }
}

export async function loadSample(id: string): Promise<Blob | null> {
  try {
    return ((await (await db()).get('samples', id)) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function listUserPresets(): Promise<UserPreset[]> {
  try {
    const all = (await (await db()).getAll('presets')) as UserPreset[];
    return all.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function saveUserPreset(p: UserPreset): Promise<void> {
  try {
    await (await db()).put('presets', p, p.id);
  } catch {
    /* ignore */
  }
}

export async function deleteUserPreset(id: string): Promise<void> {
  try {
    await (await db()).delete('presets', id);
  } catch {
    /* ignore */
  }
}

// --- ideas (the sketchbook) ---

/** Every kept idea, newest first. */
export async function listIdeas(): Promise<Idea[]> {
  try {
    const all = (await (await db()).getAll('ideas')) as Idea[];
    return all.sort((a, b) => b.created - a.created);
  } catch {
    return [];
  }
}

/** Saves (or updates) an idea; false when storage is blocked. */
export async function saveIdea(idea: Idea): Promise<boolean> {
  try {
    await (await db()).put('ideas', idea, idea.id);
    return true;
  } catch {
    return false;
  }
}

export async function deleteIdea(id: string): Promise<void> {
  try {
    await (await db()).delete('ideas', id);
  } catch {
    /* ignore */
  }
}

/**
 * Saves the project a moment after each change. `currentId` names the project the change belongs to
 * (read when the change happens, not when it is written); null = the old single-project slot.
 * `flush` writes a pending change at once: call it before switching projects.
 */
export function autosave(subscribe: (fn: (p: Project) => void) => () => void, currentId: () => string | null = () => null, delay = 400) {
  let t: ReturnType<typeof setTimeout> | undefined;
  let pending: (() => Promise<void>) | null = null;
  let at = Date.now();
  const write = async (id: string | null, p: Project) => { await (id ? saveProjectTo(id, p) : saveProject(p)); at = Date.now(); };
  const stop = subscribe((p) => {
    clearTimeout(t);
    const id = currentId();
    pending = () => write(id, p);
    t = setTimeout(() => { const w = pending; pending = null; void w?.(); }, delay);
  });
  return {
    stop,
    /** everything is written, and nothing was since this time (ms); null while a change waits */
    idleSince: () => (pending ? null : at),
    async flush() {
      clearTimeout(t);
      const w = pending;
      pending = null;
      await w?.();
    },
  };
}
