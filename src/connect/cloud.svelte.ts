import type { SupabaseClient } from '@supabase/supabase-js';
import { tl } from '../i18n.svelte';
import type { Library } from '../store/library';
import type { Store } from '../store/store';
import { Sync, type Remote, type RemoteMeta } from '../store/sync';
import { supabase } from './account.svelte';

/** The account's projects on Supabase (the tables of supabase/setup.sql), and when to sync with them (store/sync.ts). */

export const cloud = $state<{ busy: boolean; at: number | null; error: string; refused: number }>({ busy: false, at: null, error: '', refused: 0 });

/** a change is sent once the hands are off for this long */
const QUIET_MS = 4000;
const RETRY_MS = 60_000;
/** the open project is in use: ask again soon */
const IN_USE_MS = 20_000;
const PAGE = 1000;

function remoteFor(db: SupabaseClient, uid: string): Remote {
  const table = () => db.from('projects');
  const file = (id: string) => `${uid}/${id}`;
  return {
    uid,
    async list() {
      const out: RemoteMeta[] = [];
      for (;;) {
        const { data, error } = await table().select('id, rev, deleted').eq('user_id', uid).order('id').range(out.length, out.length + PAGE - 1);
        if (error) throw error;
        out.push(...data);
        if (data.length < PAGE) return out;
      }
    },
    async fetch(id) {
      const { data, error } = await table().select('name, data, rev').eq('user_id', uid).eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async push(id, base, name, data) {
      const row = { name, data, deleted: data === null };
      const { data: rows, error } = base === null
        ? await table().insert({ user_id: uid, id, ...row }).select('rev')
        : await table().update(row).eq('user_id', uid).eq('id', id).eq('rev', base).select('rev');
      if (error?.code === '23505') return null; // another device added it first
      if (error) throw error;
      return rows[0]?.rev ?? null;
    },
    async putSample(id, blob) {
      const { error } = await db.storage.from('samples').upload(file(id), blob, { contentType: blob.type || 'application/octet-stream' });
      if (!error || is(error, 409)) return true; // a sample never changes: one that is there is this one
      if (is(error, 413)) return false;
      throw error;
    },
    async getSample(id) {
      const { data, error } = await db.storage.from('samples').download(file(id));
      if (error && is(error, 404)) return null;
      if (error) throw error;
      return data;
    },
  };
}

/** Storage answers 400 to many things and puts the real code in the body. */
const is = (e: unknown, code: number) => {
  const { status, statusCode } = e as { status?: number; statusCode?: string };
  return status === code || statusCode === String(code);
};

function words(e: unknown): string {
  const { message = '', code = '' } = (e ?? {}) as { message?: string; code?: string };
  if (/fetch|network|load failed/i.test(message)) return tl('No connection. Projects will sync when it is back.');
  return tl('Sync failed: {reason}', { reason: message || code || '?' });
}

let now: (() => void) | null = null;
/** The button in the account panel. */
export const syncNow = () => now?.();

/** Keeps the projects in sync while someone is signed in. Returns the way to stop. */
export function startCloud(library: Library, store: Store): () => void {
  const sync = new Sync(library, (name) => tl('{name} (other device)', { name }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let running = false;
  let asked = false;

  const later = (ms: number) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
  };

  async function rounds(): Promise<boolean> {
    const db = await supabase();
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (!data.session || stopped) return false;
    const remote = remoteFor(db, data.session.user.id);
    for (let i = 0; i < 3; i++) {
      const r = await sync.run(remote);
      cloud.refused = r.refused;
      if (!r.again || stopped) return false;
    }
    return true;
  }

  async function run() {
    clearTimeout(timer);
    if (stopped) return;
    if (running) { asked = true; return; }
    running = cloud.busy = true;
    asked = false;
    let next = 0;
    try {
      // one tab at a time: they share the storage
      if (await (navigator.locks ? navigator.locks.request('groove.sync', rounds) : rounds())) next = IN_USE_MS;
      if (!stopped) { cloud.at = Date.now(); cloud.error = ''; }
    } catch (e) {
      if (!stopped) cloud.error = words(e);
      next = RETRY_MS;
    }
    running = cloud.busy = false;
    if (asked) later(0);
    else if (next) later(next);
  }

  const wake = () => void run();
  now = wake;
  // both ways: a change is sent before the phone goes to sleep, and others' changes are here when it wakes
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  const unwatch = store.subscribe(() => later(QUIET_MS));
  const unlist = library.watch(() => later(QUIET_MS));
  wake();
  return () => {
    stopped = true;
    now = null;
    clearTimeout(timer);
    unwatch();
    unlist();
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('focus', wake);
    window.removeEventListener('online', wake);
    Object.assign(cloud, { busy: false, at: null, error: '', refused: 0 });
  };
}
