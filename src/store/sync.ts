import { defaultProject, migrate, type Project } from '../model';
import { compact, expand, type CompactProject } from '../projects';
import type { Library } from './library';
import { FIRST_NAME, loadSample, readAllProjects, readSyncStates, saveSample, writeSyncState } from './persist';

/**
 * Keeps this browser's projects and the account's the same. Each round compares three things per project: what is
 * here, what the server has, and what both had at the last round. No edit is ever thrown away: when a project was
 * changed in two places, the other version is kept as a project of its own, and an edit wins over a delete.
 */

/** The server. Every method throws when it can't answer. */
export interface Remote {
  /** the user this remote speaks for */
  uid: string;
  list(): Promise<RemoteMeta[]>;
  fetch(id: string): Promise<{ name: string; data: CompactProject | null; rev: number } | null>;
  /** Writes over revision `base` (null: a new project). The new revision, or null when the server has another one by now. */
  push(id: string, base: number | null, name: string, data: CompactProject | null): Promise<number | null>;
  /** false: the server will never take this file (too large) */
  putSample(id: string, blob: Blob): Promise<boolean>;
  /** null: the server does not have it */
  getSample(id: string): Promise<Blob | null>;
}
export interface RemoteMeta { id: string; rev: number; deleted: boolean }

/** What this browser and the server agreed on last time, per user. */
export interface SyncState {
  items: Record<string, { rev: number; hash: string }>;
  /** samples that need no upload: the server has them, or (false) refused them */
  samples: Record<string, boolean>;
}
export const emptyState = (): SyncState => ({ items: {}, samples: {} });

export type Action = 'none' | 'forget' | 'push' | 'push-delete' | 'pull' | 'merge' | 'delete-here';

/** What to do with one project. `local`: the hash of the version here; `base`: the last agreed one. */
export function decide(local: string | null, remote: RemoteMeta | null, base: { rev: number; hash: string } | null): Action {
  if (!remote) return local !== null ? 'push' : base ? 'forget' : 'none';
  const edited = local !== null && local !== base?.hash;
  if (remote.deleted) {
    if (local === null) return base ? 'forget' : 'none';
    // an edit made here, or a deletion undone here, brings it back
    return edited ? 'push' : 'delete-here';
  }
  const newer = remote.rev !== base?.rev;
  if (local === null) return newer ? 'pull' : 'push-delete';
  if (!newer) return edited ? 'push' : 'none';
  return edited ? 'merge' : 'pull';
}

/** cyrb53: tells versions apart; not for security. */
function hashText(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(36)}-${(a >>> 0).toString(36)}-${s.length.toString(36)}`;
}

/** A version of a project. The scene on screen (`current`) is not a change of the music. */
export const versionOf = (name: string, project: Project): string =>
  hashText(JSON.stringify([name, compact({ ...project, current: 0 })]));

/** What new projects used to start with: the first project of someone who never touched it does not travel either. */
const OLD_FIRST = ['1rfvv8a-wanjzi-cv8'];

const sampleIds = (p: Project) => [...new Set(p.tracks.map((t) => t.sample).filter((s): s is string => !!s))];

export interface SyncResult {
  /** somebody wrote at the same moment, or the open project was in use: another round is needed */
  again: boolean;
  /** audio files the server refused as too large */
  refused: number;
}

export class Sync {
  /** hashes by project; `updated` changes with every save, so an unchanged project is not hashed again */
  private hashes = new Map<string, { updated: number; name: string; hash: string }>();

  constructor(private library: Library, private otherName: (name: string) => string) {}

  private async locals() {
    const out = new Map<string, { name: string; project: Project; hash: string }>();
    for (const r of await readAllProjects()) {
      let h = this.hashes.get(r.id);
      if (!h || h.updated !== r.updated || h.name !== r.name) {
        h = { updated: r.updated, name: r.name, hash: versionOf(r.name, r.project) };
        this.hashes.set(r.id, h);
      }
      out.set(r.id, { name: r.name, project: r.project, hash: h.hash });
    }
    return out;
  }

  /** One round. Throws at the first thing the server or the storage could not do; what was done until then stays done. */
  async run(remote: Remote): Promise<SyncResult> {
    await this.library.refresh();
    const states = await readSyncStates();
    const state = states[remote.uid] ?? emptyState();
    const save = () => writeSyncState(remote.uid, state);
    // read the server first: a project saved here meanwhile is then simply newer
    const remotes = new Map((await remote.list()).map((r) => [r.id, r]));
    const locals = await this.locals();
    // projects of another account that was signed in on this browser stay out of this one
    const foreign = new Set(Object.entries(states).filter(([uid]) => uid !== remote.uid).flatMap(([, s]) => Object.keys(s.items)));
    const untouched = [versionOf(FIRST_NAME, defaultProject()), ...OLD_FIRST];
    let again = false;

    const push = async (id: string, rev: number | null) => {
      const l = locals.get(id)!;
      for (const s of sampleIds(l.project)) {
        if (s in state.samples) continue;
        const blob = await loadSample(s);
        if (!blob) continue;
        state.samples[s] = await remote.putSample(s, blob);
        await save();
      }
      const next = await remote.push(id, rev, l.name, compact(l.project));
      if (next === null) { again = true; return; }
      state.items[id] = { rev: next, hash: l.hash };
      await save();
    };

    /** The server's version, ready to open here; null when a newer Groove made it and this one can't read it. */
    const fetch = async (id: string) => {
      const r = await remote.fetch(id);
      if (!r?.data) { again = true; return null; }
      if (r.data.v !== 1) return null;
      const project = migrate(expand(r.data));
      return project && { name: r.name, rev: r.rev, project, hash: versionOf(r.name, project) };
    };
    const fetchSamples = async (p: Project) => {
      for (const s of sampleIds(p)) {
        if (await loadSample(s)) continue;
        const blob = await remote.getSample(s);
        if (blob) { await saveSample(s, blob); state.samples[s] = true; }
      }
    };
    /** still what this round saw: nobody edited it while the server was answering */
    const asSeen = (id: string) => (now: { name: string; project: Project } | null) =>
      (now ? versionOf(now.name, now.project) : null) === (locals.get(id)?.hash ?? null);

    for (const id of new Set([...locals.keys(), ...remotes.keys(), ...Object.keys(state.items)])) {
      const local = locals.get(id) ?? null;
      const r = remotes.get(id) ?? null;
      const base = state.items[id] ?? null;
      if (!r && !base && local && (foreign.has(id) || untouched.includes(local.hash))) continue;
      switch (decide(local?.hash ?? null, r, base)) {
        case 'none': break;
        case 'forget':
          delete state.items[id];
          await save();
          break;
        case 'push':
          await push(id, r?.rev ?? null);
          break;
        case 'push-delete': {
          const rev = await remote.push(id, r!.rev, '', null);
          if (rev === null) { again = true; break; }
          delete state.items[id];
          await save();
          break;
        }
        case 'pull': {
          const v = await fetch(id);
          if (!v) break;
          await fetchSamples(v.project);
          if (!(await this.library.receive({ id, name: v.name, project: v.project }, asSeen(id)))) { again = true; break; }
          state.items[id] = { rev: v.rev, hash: v.hash };
          await save();
          break;
        }
        case 'merge': {
          const v = await fetch(id);
          if (!v) break;
          if (v.hash === local!.hash) {
            state.items[id] = { rev: v.rev, hash: v.hash };
            await save();
            break;
          }
          // the version here keeps its place, as it may be open; the other one becomes a project next to it.
          // Its id comes from the revision, so a round cut off halfway does not make a second copy.
          const copy = `${id}-r${v.rev}`;
          if (!locals.has(copy) && !remotes.has(copy)) {
            await fetchSamples(v.project);
            if (!(await this.library.receive({ id: copy, name: this.otherName(v.name), project: v.project }, asSeen(copy)))) { again = true; break; }
          }
          await push(id, v.rev);
          again = true; // the copy goes up in the next round
          break;
        }
        case 'delete-here':
          if (!(await this.library.discard(id, asSeen(id)))) { again = true; break; }
          delete state.items[id];
          await save();
          break;
      }
    }
    return { again, refused: Object.values(state.samples).filter((ok) => !ok).length };
  }
}
