import type { Project } from '../model';
import { learn, lineFromSteps, type AcidFeatures, type AcidLine, type Taste } from './acid';
import type { GenHit } from './generate';

/**
 * Verdicts without buttons. When a line is written into a clip it goes into a ledger. Later the clip is looked at again:
 * still there and untouched after a while: kept; played with but recognisable: kept, with changes; gone, cleared,
 * undone or written over: removed. Each verdict teaches the critic (`settle`), so it learns from what the user
 * does with the lines, not from what they say about them. A line is judged only in the project it was written in; while
 * another one is open its verdict waits.
 */

export interface LedgerEntry {
  id: string;
  /** the id of the project it was written in */
  project: string | null;
  scene: number;
  track: number;
  /** the line as written: [step, note, accent, slide] */
  hits: [number, number, 0 | 1, 0 | 1][];
  features: AcidFeatures;
  at: number;
}
export type Verdict = 'pending' | 'kept' | 'edited' | 'removed' | 'replaced';

/** How long an untouched line has to stay in the clip before it counts as kept. */
export const SETTLE_MS = 3 * 60_000;
/** A clip that still shares this much with the written line was edited, not replaced. */
export const EDITED_SHARE = 0.6;
const MAX_ENTRIES = 24;

const sig = (hits: GenHit[]): LedgerEntry['hits'] => hits.map((h) => [h.step, h.notes[0], h.accent ? 1 : 0, h.slide ? 1 : 0]);

export function record(ledger: LedgerEntry[], project: string | null, scene: number, track: number, line: Pick<AcidLine, 'hits'> & Partial<AcidLine>, features: AcidFeatures, now: number): LedgerEntry[] {
  // writing again to the same clip judges the earlier line: it is replaced at the next settle
  const entry: LedgerEntry = { id: `${now}-${scene}-${track}`, project, scene, track, hits: sig(line.hits), features, at: now };
  return [...ledger, entry].slice(-MAX_ENTRIES);
}

export function judge(e: LedgerEntry, project: Project, now: number): Verdict {
  const pt = project.patterns[e.scene];
  const row = pt?.steps[e.track];
  if (!pt || !row || !project.tracks[e.track]) return 'removed';
  if (!pt.has[e.track]) return 'removed';
  const cur = lineFromSteps(row, pt.trackLen[e.track], 0);
  if (!cur) return 'removed';
  const now_ = sig(cur.hits);
  const key = (x: LedgerEntry['hits'][number]) => x.join(',');
  const written = new Set(e.hits.map(key));
  if (now_.length === e.hits.length && now_.every((x) => written.has(key(x)))) return now - e.at >= SETTLE_MS ? 'kept' : 'pending';
  const noteAt = new Map(e.hits.map((x) => [x[0], x[1]]));
  const shared = now_.filter((x) => noteAt.get(x[0]) === x[1]).length;
  return shared / Math.max(e.hits.length, now_.length) >= EDITED_SHARE ? 'edited' : 'replaced';
}

/** What a verdict teaches: kept or not, and how sure. Null while pending. */
export function lesson(v: Verdict): { kept: boolean; k: number } | null {
  switch (v) {
    case 'kept': return { kept: true, k: 1 };
    case 'edited': return { kept: true, k: 0.6 };
    case 'removed': return { kept: false, k: 1 };
    case 'replaced': return { kept: false, k: 0.8 };
    default: return null;
  }
}

export interface Settled {
  taste: Taste;
  ledger: LedgerEntry[];
  counts: Record<Exclude<Verdict, 'pending'>, number>;
}

/** Judge every entry of the open project (`project`, by its id `open`); the decided ones teach the taste and leave the ledger, the pending ones stay. */
export function settle(taste: Taste, ledger: LedgerEntry[], open: string | null, project: Project, now: number): Settled {
  const counts = { kept: 0, edited: 0, removed: 0, replaced: 0 };
  let t = taste;
  const rest: LedgerEntry[] = [];
  // a clip written twice: the older write is judged against what is there now, which is the newer line
  for (const e of ledger) {
    if (e.project !== open) { rest.push(e); continue; }
    const v = judge(e, project, now);
    const l = lesson(v);
    if (!l) { rest.push(e); continue; }
    t = learn(t, e.features, l.kept, l.k);
    counts[v as keyof typeof counts]++;
  }
  return { taste: t, ledger: rest, counts };
}

const KEY = 'groove.acid.ledger.v1';

/** An entry that does not say which project it is of (saved before they did) cannot be judged and is dropped. */
export function loadLedger(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): LedgerEntry[] {
  try {
    const raw = storage?.getItem(KEY);
    const a = raw ? (JSON.parse(raw) as LedgerEntry[]) : [];
    return Array.isArray(a) ? a.filter((e) => e && typeof e.id === 'string' && typeof e.project === 'string' && Array.isArray(e.hits) && e.features && Number.isFinite(e.at)).slice(-MAX_ENTRIES) : [];
  } catch { return []; }
}
export function saveLedger(l: LedgerEntry[], storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try { storage?.setItem(KEY, JSON.stringify(l)); } catch { /* private mode */ }
}
