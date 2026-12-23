import type { DeviceKind } from '../model';

/**
 * The knowledge base's building blocks. In any text: `[[Label]]` is a control of the app, written with its English
 * source string and shown as the interface shows it; `**bold**`; `[words](article-id)` links to another article.
 */
export type SetId = 'moods' | 'bass' | 'melody' | 'chords' | 'drums' | 'waves' | 'vocal';

export type Block =
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'steps'; items: string[] }
  | { t: 'list'; items: string[] }
  /** a control → what it does and when to reach for it */
  | { t: 'table'; rows: [string, string][] }
  | { t: 'tip'; text: string }
  /** a problem → what to do */
  | { t: 'fix'; rows: [string, string][] }
  /** every option of a list the app has (names and descriptions come from the code), with a note of our own on each */
  | { t: 'set'; of: SetId; notes: Record<string, string> }
  /** an effect: its settings, ranges and defaults come from DEVICE_DEFS */
  | { t: 'device'; kind: DeviceKind; lead: string; notes: Record<string, string> }
  | { t: 'art'; id: ArtId };

export type ArtId = 'waves' | 'roll' | 'cycle' | 'chain' | 'steps' | 'clips' | 'song' | 'sound';

/** What a language writes for one article; everything else about it is in `index.ts`. */
export interface ArticleText {
  title: string;
  summary: string;
  /** words people search with that the text may not have: other names, slang, English terms */
  keywords: string;
  blocks: Block[];
}

export const p = (text: string): Block => ({ t: 'p', text });
export const h = (text: string): Block => ({ t: 'h', text });
export const steps = (...items: string[]): Block => ({ t: 'steps', items });
export const list = (...items: string[]): Block => ({ t: 'list', items });
export const table = (...rows: [string, string][]): Block => ({ t: 'table', rows });
export const tip = (text: string): Block => ({ t: 'tip', text });
export const fix = (...rows: [string, string][]): Block => ({ t: 'fix', rows });
export const set = (of: SetId, notes: Record<string, string>): Block => ({ t: 'set', of, notes });
export const device = (kind: DeviceKind, lead: string, notes: Record<string, string>): Block => ({ t: 'device', kind, lead, notes });
export const art = (id: ArtId): Block => ({ t: 'art', id });
