import type { Role } from '../lab/build';
import { alike, learn, loadLedger, loadTastes, record, saveLedger, saveTastes, settle, vecOf, type Entry, type Features, type Part, type Tastes } from '../lab/critic';
import type { Project } from '../model';

/**
 * The critic's memory, shared by the phone and the desktop generator: one taste per part and the ledger of
 * written parts waiting for their verdict. Saved in the browser.
 */
let tastes: Tastes = loadTastes();
let ledger: Entry[] = loadLedger();

/** verdicts seen, per part, for the UI */
export const criticSeen = $state<Record<Role, number>>({ beat: tastes.beat.n, bass: tastes.bass.n, chords: tastes.chords.n, lead: tastes.lead.n, bells: tastes.bells.n });

const sync = () => { for (const r of Object.keys(criticSeen) as Role[]) criticSeen[r] = tastes[r].n; };

export const tasteOf = (role: Role) => tastes[role];

/** The id of the open project; the app says how to find it (App.svelte). */
let openId: () => string | null = () => null;
export const criticProject = (id: () => string | null) => { openId = id; };
export const openProjectId = () => openId();

/** The takes put on screen lately, per part, newest last: the next roll offers others first. Not saved. */
const RECENT = 12;
const recent: Partial<Record<Role, Part[]>> = {};
export const recentOf = (role: Role): Part[] => recent[role] ?? [];
/** Was a take like this one on screen lately? */
export const shownLately = (role: Role, part: Part) => recentOf(role).some((x) => alike(role, x, part));
export function shown(role: Role, part: Part) { recent[role] = [...recentOf(role), part].slice(-RECENT); }

/** A take rolled past without being used: a weak "not this". */
export function passedOver(role: Role, f: Features) {
  tastes = { ...tastes, [role]: learn(tastes[role], vecOf(role, f), false, 0.15) };
  saveTastes(tastes);
  sync();
}

/** A take written into a clip: its verdict comes later, from what happens to the clip. */
export function wrote(role: Role, scene: number, tracks: number[], part: Part, f: Features) {
  ledger = record(ledger, openId(), role, scene, tracks, part, f, Date.now());
  saveLedger(ledger);
}

/** Looks at the parts written in the open project again; decided ones teach the taste. */
export function settleCritic(project: Project) {
  if (!ledger.length) return;
  const r = settle(tastes, ledger, openId(), project, Date.now());
  ledger = r.ledger;
  saveLedger(ledger);
  if (r.decided) {
    tastes = r.tastes;
    saveTastes(tastes);
    sync();
  }
}
