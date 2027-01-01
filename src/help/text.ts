import { DEVICE_DEFS, explained } from '../devices';
import type { Articles } from './index';
import { optionsOf } from './sets';
import type { ArticleText, Block } from './types';

export type Inline = { k: 'text' | 'b' | 'label'; s: string } | { k: 'link'; s: string; to: string };

/** Splits a text into plain words, bold ones, controls of the app and links. */
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  let from = 0;
  for (const m of text.matchAll(/\[\[(.+?)\]\]|\*\*(.+?)\*\*|\[([^[\]]+)\]\(([a-z0-9-]+)\)/g)) {
    if (m.index > from) out.push({ k: 'text', s: text.slice(from, m.index) });
    if (m[1] !== undefined) out.push({ k: 'label', s: m[1] });
    else if (m[2] !== undefined) out.push({ k: 'b', s: m[2] });
    else out.push({ k: 'link', s: m[3], to: m[4] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ k: 'text', s: text.slice(from) });
  return out;
}

/** Every text of a block, as written (with its marks). */
export function textsOf(b: Block): string[] {
  switch (b.t) {
    case 'p': case 'h': case 'tip': return [b.text];
    case 'steps': case 'list': return b.items;
    case 'table': case 'fix': return b.rows.flat();
    case 'set': return Object.values(b.notes);
    case 'device': return [b.lead, ...Object.values(b.notes)];
    case 'art': return [];
  }
}

/** A control's name as the screen shows it; what is filled in there (`{part}`) is left open. */
export const labelOf = (label: string, tr: (s: string) => string): string => tr(label).replace(/\{\w+\}/g, '…');

/** The words a reader sees. `tr` translates interface strings. */
export const plain = (text: string, tr: (s: string) => string): string =>
  inline(text).map((x) => (x.k === 'label' ? labelOf(x.s, tr) : x.s)).join('');

/** What a block shows that comes from the code, not from the article: names of options and settings. */
function namesOf(b: Block): string[] {
  if (b.t === 'set') return optionsOf(b.of).flatMap((o) => (o.hint ? [o.label, o.hint] : [o.label]));
  if (b.t === 'device') {
    const def = DEVICE_DEFS.find((d) => d.kind === b.kind)!;
    return [def.name, ...explained(def).map((q) => q.label)];
  }
  return [];
}

const fold = (s: string) => s.toLowerCase().replace(/[’'ʼ`]/g, '').replace(/ё/g, 'е');

export interface Hit { id: string; title: string; snippet: string; score: number }

function snippet(text: string, words: string[]): string {
  const found = words.map((w) => fold(text).indexOf(w)).filter((i) => i >= 0);
  const at = found.length ? Math.min(...found) : 0;
  const from = at < 50 ? 0 : text.lastIndexOf(' ', at - 30) + 1;
  const end = from + 130 >= text.length ? text.length : text.lastIndexOf(' ', from + 130);
  return (from ? '…' : '') + text.slice(from, end) + (end < text.length ? '…' : '');
}

/** Articles that hold every word of the query (as a part of a word), the best first. */
export function search(all: Articles, query: string, tr: (s: string) => string): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: Hit[] = [];
  for (const [id, a] of Object.entries(all) as [string, ArticleText][]) {
    const heads = a.blocks.filter((b) => b.t === 'h').map((b) => fold(plain(b.text, tr)));
    const body = [a.summary, ...a.blocks.flatMap((b) => [...namesOf(b).map(tr), ...textsOf(b)])].map((s) => plain(s, tr));
    const low = body.map(fold);
    const title = fold(a.title);
    const keys = fold(a.keywords);
    let score = 0;
    for (const w of words) {
      const s = (title.includes(w) ? 12 : 0) + (keys.includes(w) ? 6 : 0) + (heads.some((x) => x.includes(w)) ? 4 : 0) + Math.min(3, low.filter((x) => x.includes(w)).length);
      if (!s) { score = 0; break; }
      score += s;
    }
    if (!score) continue;
    // the text that holds the most of the words says why the article is here
    let best = 0;
    let most = 0;
    low.forEach((x, i) => { const n = words.filter((w) => x.includes(w)).length; if (n > most) { most = n; best = i; } });
    hits.push({ id, title: a.title, snippet: snippet(body[best], most ? words : []), score });
  }
  return hits.sort((x, y) => y.score - x.score);
}
