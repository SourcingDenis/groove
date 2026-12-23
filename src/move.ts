/**
 * Bringing over what was made at the old address. A browser keeps saved data per origin, so a small page still there
 * (move/index.html, published from its own repository) reads it and posts it here, one thing at a time.
 * Nothing already here is written over, so it can be run again after a failure.
 */
import { addMissing, setCurrent, type MovedStore } from './store/persist';

export const NEW_SITE = 'https://groovebox.online';
export const OLD_SITE = 'https://sourcingdenis.github.io';
export const MOVE_PAGE = `${OLD_SITE}/groove-move/`;

export interface Moved { projects: number; presets: number; ideas: number }
/** `blocked`: no window opened. `closed`: it was closed too early. `silent`: it never answered. `failed`: reading or saving went wrong. */
export type MoveProblem = 'blocked' | 'closed' | 'silent' | 'failed';
export class MoveError extends Error {
  constructor(readonly problem: MoveProblem) { super(problem); }
}

const STORES: readonly string[] = ['samples', 'presets', 'ideas', 'projects'];
/** never taken from the old address: who is signed in, and a secret key */
const PRIVATE = ['groove.account', 'groove.after', 'groove.soundKey'];

const isFile = (v: unknown): v is { grooveFile: ArrayBuffer; type: string } =>
  !!v && typeof v === 'object' && (v as { grooveFile?: unknown }).grooveFile instanceof ArrayBuffer;
const file = (v: { grooveFile: ArrayBuffer; type: string }) => new Blob([v.grooveFile], { type: v.type });

/** Files travel as bytes; here they are files again. */
export function unpack(v: unknown): unknown {
  if (isFile(v)) return file(v);
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, isFile(x) ? file(x) : x]));
}

function addSettings(all: unknown, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  for (const [k, v] of Object.entries(all ?? {})) {
    if (k.startsWith('groove.') && !PRIVATE.includes(k) && typeof v === 'string' && storage.getItem(k) === null) storage.setItem(k, v);
  }
}

type Host = Pick<Window, 'open' | 'addEventListener' | 'removeEventListener' | 'localStorage'>;

/** Call it right in a click, or the browser blocks the window. Resolves with how much was new here. */
export function moveIn(host: Host = window, wait = { first: 30_000, closed: 1500 }): Promise<Moved> {
  const win = host.open(MOVE_PAGE, 'groove-move', 'popup,width=460,height=320');
  if (!win) return Promise.reject(new MoveError('blocked'));
  return new Promise((resolve, reject) => {
    const moved: Moved = { projects: 0, presets: 0, ideas: 0 };
    let got = 0;
    let heard = false;
    let over = false;
    let queue = Promise.resolve();
    let gone: ReturnType<typeof setTimeout> | undefined;

    const finish = (then: () => void) => {
      if (over) return;
      over = true;
      host.removeEventListener('message', onMessage);
      clearTimeout(silent);
      clearTimeout(gone);
      clearInterval(watch);
      then();
    };
    const fail = (p: MoveProblem) => finish(() => {
      answer('stop');
      reject(new MoveError(p));
    });
    const answer = (t: 'next' | 'stop') => { if (!win.closed) win.postMessage({ groove: 'move', t }, OLD_SITE); };

    async function take(m: { t: string; store: string; id: string; value: unknown; total: number; current?: string }) {
      if (over) return;
      if (m.t === 'item') {
        if (m.store === 'settings') addSettings(m.value, host.localStorage);
        else if (STORES.includes(m.store)) {
          const isNew = await addMissing(m.store as MovedStore, m.id, unpack(m.value));
          if (isNew && m.store !== 'samples') moved[m.store as keyof Moved]++;
        }
        got++;
        answer('next');
      } else if (m.t === 'end') {
        if (got !== m.total) { fail('failed'); return; }
        // the beat last open there is the first one here
        if (moved.projects && m.current) await setCurrent(m.current);
        answer('next');
        finish(() => resolve(moved));
      } else if (m.t === 'failed') fail('failed');
    }

    function onMessage(e: MessageEvent) {
      if (e.origin !== OLD_SITE || e.source !== win || e.data?.groove !== 'move') return;
      heard = true;
      queue = queue.then(() => take(e.data)).catch(() => fail('failed'));
    }
    host.addEventListener('message', onMessage);
    const silent = setTimeout(() => { if (!heard) fail('silent'); }, wait.first);
    // it closes itself when done, and its last words may still be on the way or being saved
    const watch = setInterval(() => {
      if (win.closed) gone ??= setTimeout(() => void queue.then(() => fail('closed')), wait.closed);
    }, 300);
  });
}

const HIDE = 'groove.moved';
/** The offer on the projects screen: until it was used or closed. */
export function moveOffered(origin = location.origin, storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try { return origin === NEW_SITE && storage.getItem(HIDE) === null; } catch { return false; }
}
export function hideMoveOffer(storage: Pick<Storage, 'setItem'> = localStorage) {
  try { storage.setItem(HIDE, '1'); } catch { /* ignore */ }
}
