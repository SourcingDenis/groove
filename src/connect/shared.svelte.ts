import type { SupabaseClient } from '@supabase/supabase-js';
import { sharedHref } from '../ui/site/route';
import type { Published, SharedAnswer, SharedShelf } from '../store/shared';
import { account, ACCOUNTS, supabase, SUPABASE_KEY, SUPABASE_URL } from './account.svelte';

/** Shared beats on Supabase (supabase/setup.sql). A visitor's side is plain requests: a listener loads no Supabase code. */

const BUCKET = 'shared';

/** The full address of a shared beat, from the app or from any page of the site. */
export const sharedUrl = (id: string) => new URL(sharedHref(id), new URL('.', document.baseURI)).href;

// --- a visitor's side ---

async function call(fn: string, body: Record<string, string>): Promise<Response> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status}`);
  return r;
}

/** Null: there is no such beat, or its author took it back. Throws when the server can't be asked. */
export async function getShared(id: string): Promise<SharedAnswer | null> {
  if (!ACCOUNTS) return null;
  return (await call('get_shared', { beat: id })).json();
}

export async function sharedFile(id: string, sample: string): Promise<Blob> {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${id}/${encodeURIComponent(sample)}`);
  if (!r.ok) throw new Error(`audio: ${r.status}`);
  return r.blob();
}

export const reportShared = async (id: string, reason: string) => void (await call('report_shared', { beat: id, reason }));

const NOTED = 'groove.shared.noted';
const OWN = 'groove.shared.own';
const DAY = 86_400_000;
const read = <T>(k: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T | null) ?? none; } catch { return none; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* counted again next time */ } };

/** Tells the author, once a day from one browser, and not of what they did themselves. Never in anyone's way. */
export function noteShared(id: string, what: 'play' | 'take', now = Date.now()) {
  if (read<string[]>(OWN, []).includes(id)) return;
  const noted = Object.fromEntries(Object.entries(read<Record<string, number>>(NOTED, {})).filter(([, at]) => now - at < DAY));
  if (noted[`${what}:${id}`]) return;
  write(NOTED, { ...noted, [`${what}:${id}`]: now });
  void call('note_shared', { beat: id, what }).catch(() => {});
}
export const ownShared = (id: string) => write(OWN, [...new Set([...read<string[]>(OWN, []), id])]);

// --- the author's side ---

/** The tables are not there yet: setup.sql was not run again. Then there are only links that carry the beat in them. */
export const notSetUp = (e: unknown) => ['PGRST205', 'PGRST202', '42P01', '42883'].includes((e as { code?: string } | null)?.code ?? '');
export const tooMany = (e: unknown) => (e as { code?: string } | null)?.code === 'P0100';

const SHOWN = 'id, author, ready, hidden, plays, takes';

export async function shelf(): Promise<SharedShelf> {
  const db = await supabase();
  const table = () => db.from('shared_beats');
  const store = () => db.storage.from(BUCKET);
  return {
    async mine(projectId) {
      const { data, error } = await table().select(SHOWN).eq('project_id', projectId).maybeSingle();
      if (error) throw error;
      return data as Published | null;
    },
    async create(row) {
      const { data, error } = await table().insert(row).select('id').single();
      if (error) throw error;
      ownShared(data.id);
      return data.id;
    },
    async write(id, row) {
      const { data, error } = await table().update(row).eq('id', id).select('id');
      if (error) throw error;
      if (!data.length) throw new Error('the shared beat is gone');
      ownShared(id);
    },
    async files(id) {
      const { data, error } = await store().list(id, { limit: 200 });
      if (error) throw error;
      return data.map((f) => f.name);
    },
    async putFile(id, sample, blob) {
      // a file that was picked may come without a type, or as video/mp4: it is audio here in any case
      const contentType = blob.type.startsWith('audio/') ? blob.type : 'audio/mpeg';
      const { error } = await store().upload(`${id}/${sample}`, new Blob([blob], { type: contentType }), { contentType });
      if (error && (error as { statusCode?: string }).statusCode !== '409') throw error; // there already: samples never change
    },
    async dropFiles(id, samples) {
      const { error } = await store().remove(samples.map((s) => `${id}/${s}`));
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await table().delete().eq('id', id);
      if (error) throw error;
    },
  };
}

// --- what came of them ---

export interface MyShared { id: string; name: string; plays: number; takes: number }
export interface Remix { id: string; name: string; author: string; created_at: string; of_name: string }

/** Null while nobody is signed in, or the server has no shared beats yet. */
export async function myShared(): Promise<{ beats: MyShared[]; remixes: Remix[] } | null> {
  if (!ACCOUNTS || !account.email) return null;
  const db: SupabaseClient = await supabase();
  const beats = await db.from('shared_beats').select('id, name, plays, takes').eq('ready', true).eq('hidden', false).order('created_at', { ascending: false });
  if (beats.error) { if (notSetUp(beats.error)) return null; throw beats.error; }
  if (!beats.data.length) return { beats: [], remixes: [] };
  const remixes = await db.rpc('my_remixes');
  if (remixes.error) throw remixes.error;
  return { beats: beats.data, remixes: remixes.data as Remix[] };
}

const SEEN = 'groove.remixes.seen';
/** Ids of the remixes already shown here. */
export const seenRemixes = () => read<string[]>(SEEN, []);
export const seeRemixes = (ids: string[]) => write(SEEN, ids);
