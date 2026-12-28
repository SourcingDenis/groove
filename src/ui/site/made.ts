/**
 * The track made on the make page, kept in this browser: across a reload, across the way to Google and back, and into
 * a new tab a sign-in letter opens. The app takes it as a new project (`#/app/track`).
 */
const KEY = 'groove.made';
/** how long a made track is offered again */
export const KEEP_MS = 24 * 3600_000;
/** how long after the button was pressed a sign-in still leads to the track */
export const WAIT_MS = 2 * 3600_000;

export interface Made {
  at: number;
  /** the page's state (lab/chain.ts) */
  chain: unknown;
  /** the project as a beat link's code (projects.ts) */
  code: string;
  /** when a sign-in was asked for with this track */
  waiting?: number;
}

type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const local = (): Box | null => { try { return localStorage; } catch { return null; } };

export function loadMade(now = Date.now(), box = local()): Made | null {
  try {
    const m = JSON.parse(box?.getItem(KEY) ?? 'null') as Made | null;
    return m && typeof m.code === 'string' && now - m.at < KEEP_MS ? m : null;
  } catch { return null; }
}
export function saveMade(chain: unknown, code: string, now = Date.now(), box = local()) {
  try { box?.setItem(KEY, JSON.stringify({ at: now, chain, code } satisfies Made)); } catch { /* full or private: it lives as long as the page */ }
}
export function waitForSignIn(now = Date.now(), box = local()) {
  const m = loadMade(now, box);
  if (m) try { box?.setItem(KEY, JSON.stringify({ ...m, waiting: now })); } catch { /* as above */ }
}
export const isWaiting = (now = Date.now(), box = local()) => now - (loadMade(now, box)?.waiting ?? -Infinity) < WAIT_MS;
export function clearMade(box = local()) {
  try { box?.removeItem(KEY); } catch { /* nothing kept */ }
}
