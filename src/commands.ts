import type { IconName } from './ui/Icon.svelte';

/** One line of the command palette. */
export interface Command {
  /** stays the same from day to day: the ones used last are remembered by it */
  id: string;
  name: string;
  group: string;
  /** more words it is found by, the English ones too */
  also?: string;
  icon?: IconName;
  /** as in SHORTCUTS */
  keys?: string;
  /** shown only once something is typed: there are many like it */
  quiet?: boolean;
  /** after everything else that was found */
  last?: boolean;
  run: () => void;
}

const plain = (s: string) => s.toLowerCase().replace(/[’']/g, '');

/** Those that hold every word typed, in any order; the ones whose name begins with them come first. */
export function findCommands(list: Command[], query: string): Command[] {
  const q = plain(query).trim();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return list.filter((c) => !c.quiet);
  const begin = (text: string) => { const own = text.split(/[\s:“”"(,.-]+/); return words.every((w) => own.some((s) => s.startsWith(w))); };
  const rank = (c: Command): number => {
    const name = plain(c.name);
    const also = plain(c.also ?? '');
    if (!words.every((w) => `${name} ${plain(c.group)} ${also}`.includes(w))) return -1;
    // an article is read after the thing itself was not found
    return (name.startsWith(q) ? 0 : begin(name) ? 1 : begin(also) ? 2 : words.every((w) => name.includes(w)) ? 3 : 4) + (c.last ? 5 : 0);
  };
  return list.map((c) => ({ c, r: rank(c) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r).map((x) => x.c);
}

export const RECENT_KEY = 'groove.recent';
const RECENT = 5;
export function readRecent(s: Pick<Storage, 'getItem'> | null): string[] {
  try {
    const v: unknown = JSON.parse(s?.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT) : [];
  } catch { return []; }
}
export const remember = (recent: string[], id: string): string[] => [id, ...recent.filter((x) => x !== id)].slice(0, RECENT);
/** With nothing typed, what was used last stands on top. */
export function withRecent(list: Command[], recent: string[]): Command[] {
  const top = recent.flatMap((id) => list.find((c) => c.id === id) ?? []);
  return [...top, ...list.filter((c) => !c.quiet && !recent.includes(c.id))];
}
