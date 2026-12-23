import { defaultProject, migrate, type Project } from '../model';
import { fileName, fromFile, toFile } from '../projects';
import { newId, registerSample } from '../engine/samples';
import {
  autosave, createProject, deleteProject, FIRST_NAME, listProjects, loadSample, openCurrent, openProject,
  readProject, renameProject, restoreProject, saveSample, swapProject, type ProjectMeta,
} from './persist';
import type { Store } from './store';

/**
 * The saved projects and which one is open. Switching writes the pending autosave of the old project first,
 * stops the transport (`beforeSwitch`) and decodes the new project's samples.
 */
export class Library {
  current: ProjectMeta | null = null;
  /** `start` found nothing saved: this browser has never made a beat here (also true when storage is blocked) */
  firstRun = false;
  private watchers = new Set<() => void>();
  private saver: ReturnType<typeof autosave> | null = null;
  /** told after every change of the list or of the open project */
  onChange: (() => void) | null = null;
  /** stop playback before another project replaces this one */
  beforeSwitch: (() => void) | null = null;
  /** may sync change the open project right now? `gone`: it was deleted on another device */
  mayReplace: ((gone: boolean) => boolean) | null = null;
  /** sync put another device's version of the open project in its place */
  onReplaced: (() => void) | null = null;
  /** samples of the opened project are decoded */
  onSamples: (() => void) | null = null;

  constructor(private store: Store) {}

  async start(): Promise<void> {
    const opened = await openCurrent();
    if (opened) {
      this.current = opened.meta;
      this.store.replace(opened.project);
      await this.loadSamples(opened.project);
    } else {
      // storage blocked or nothing saved yet: keep the default project and give it a slot
      this.firstRun = true;
      this.current = await createProject(FIRST_NAME, this.store.get());
    }
    this.saver = autosave((fn) => this.store.subscribe(fn), () => this.current?.id ?? null);
    this.changed();
  }

  stop() { this.saver?.stop(); }

  list = () => listProjects();

  /** Like `onChange`, for any number of listeners. Returns the way to stop. */
  watch(fn: () => void): () => void {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }
  private changed() {
    this.onChange?.();
    for (const fn of this.watchers) fn();
  }

  /** Another tab may have saved the open project since: show what is stored, so an edit here does not write over it. */
  async refresh(): Promise<void> {
    await this.flush();
    const open = this.current;
    const rec = open && (await readProject(open.id));
    const project = rec && migrate(rec.project);
    const since = this.saver?.idleSince();
    // nothing waits from here on. Older than our last write means that write failed: then the screen is right
    if (!project || this.current !== open || !since || rec.updated <= since || this.mayReplace?.(false) === false) return;
    if (JSON.stringify(project) === JSON.stringify(this.store.get())) return;
    this.current = { ...open, name: rec.name };
    await this.show(project);
  }

  /** Writes the pending autosave now. */
  async flush() { await this.saver?.flush(); }

  /** A version from another device takes the place of the one here, if `ok` still agrees with that one. False: not now. */
  async receive(rec: { id: string; name: string; project: Project }, ok: (now: { name: string; project: Project } | null) => boolean): Promise<boolean> {
    if (rec.id === this.current?.id) {
      await this.flush();
      // from here to `replace` nothing waits, so no edit can slip in between
      const open = this.current;
      if (open?.id !== rec.id || this.mayReplace?.(false) === false) return false;
      const now = this.store.get();
      if (!ok({ name: open.name, project: now })) return false;
      this.current = { ...open, name: rec.name };
      const p = { ...rec.project, current: Math.min(now.current, rec.project.patterns.length - 1) }; // stay on the same scene
      this.beforeSwitch?.();
      this.store.replace(p);
      await renameProject(rec.id, rec.name);
      await this.flush();
      this.changed();
      this.onReplaced?.();
      await this.loadSamples(p);
      return true;
    }
    if (!(await swapProject(rec.id, { name: rec.name, project: rec.project }, ok))) return false;
    this.changed();
    return true;
  }

  /** Deletes a project that was deleted on another device, if `ok` still agrees with it. False: not now. */
  async discard(id: string, ok: (now: { name: string; project: Project } | null) => boolean): Promise<boolean> {
    if (id === this.current?.id) {
      await this.flush();
      const open = this.current;
      if (open?.id !== id || this.mayReplace?.(true) === false || !ok({ name: open.name, project: this.store.get() })) return false;
      await this.remove(id);
      return true;
    }
    if (!(await swapProject(id, null, ok))) return false;
    this.changed();
    return true;
  }

  async open(id: string): Promise<boolean> {
    if (id === this.current?.id) return true;
    await this.saver?.flush();
    const p = await openProject(id);
    if (!p) return false;
    const meta = (await listProjects()).find((m) => m.id === id);
    this.current = meta ?? { id, name: FIRST_NAME, updated: Date.now() };
    await this.show(p);
    return true;
  }

  /** Saves `project` (a fresh one by default) as a new entry and opens it. */
  async create(name: string, project: Project = defaultProject()): Promise<void> {
    await this.saver?.flush();
    const copy = JSON.parse(JSON.stringify(project)) as Project;
    this.current = await createProject(name, copy);
    await this.show(copy);
  }

  duplicate(name: string) { return this.create(name, this.store.get()); }

  async rename(id: string, name: string) {
    await renameProject(id, name);
    if (this.current?.id === id && name.trim()) this.current = { ...this.current, name: name.trim() };
    this.changed();
  }

  /** Deletes a project; deleting the open one opens the next, or a fresh project when none is left. */
  /** What `remove` needs to be undone. */
  async snapshot(id: string) {
    if (id === this.current?.id) await this.saver?.flush();
    return readProject(id);
  }

  async restore(rec: NonNullable<Awaited<ReturnType<Library['snapshot']>>>) {
    await restoreProject(rec);
    this.changed();
  }

  async remove(id: string) {
    if (id === this.current?.id) await this.saver?.flush();
    await deleteProject(id);
    if (id !== this.current?.id) { this.changed(); return; }
    this.current = null;
    const next = (await listProjects())[0];
    if (next && (await this.open(next.id))) return;
    await this.create(FIRST_NAME);
  }

  /** The open project as a `.groove` file: name and text. */
  async exportFile(): Promise<{ name: string; text: string }> {
    await this.saver?.flush();
    const p = this.store.get();
    const samples: Record<string, Blob> = {};
    for (const t of p.tracks) {
      if (!t.sample || samples[t.sample]) continue;
      const b = await loadSample(t.sample);
      if (b) samples[t.sample] = b;
    }
    const name = this.current?.name ?? FIRST_NAME;
    return { name: fileName(name), text: await toFile(name, p, samples) };
  }

  /** Imports a `.groove` file as a new project; samples get new ids so they never overwrite this browser's. Throws on a bad file. */
  async importFile(text: string): Promise<void> {
    const { name, project, samples } = fromFile(text);
    const ids: Record<string, string> = {};
    for (const [old, blob] of Object.entries(samples)) {
      ids[old] = newId();
      await saveSample(ids[old], blob);
    }
    for (const t of project.tracks) if (t.sample) t.sample = ids[t.sample] ?? null;
    await this.create(name, project);
  }

  private async show(p: Project) {
    this.beforeSwitch?.();
    this.store.replace(p);
    this.changed();
    await this.loadSamples(p);
  }

  private async loadSamples(p: Project) {
    for (const t of p.tracks) {
      if (!t.sample) continue;
      const blob = await loadSample(t.sample);
      if (blob) await registerSample(t.sample, blob).catch(() => {});
    }
    this.onSamples?.();
  }
}
