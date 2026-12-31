import type { Pattern, Project, Track } from './model';

/**
 * The history of a beat as something to listen to: what each kept version changed, versions that belong together
 * joined into moments, and an older version made ready to be heard in place of the one on screen. Pure.
 */

export type ChangeKind = 'tracks' | 'song' | 'notes' | 'curves' | 'sound' | 'effects' | 'mix' | 'tempo' | 'swing' | 'key' | 'master' | 'other';
export interface Change {
  kind: ChangeKind;
  /** the tracks it touched, as indices into the newer version */
  tracks: number[];
}

export interface Moment {
  project: Project;
  /** what led here from the moment before; null for the oldest version kept */
  change: Change | null;
  /** ms since epoch, 0 when not known */
  at: number;
  /** the version on screen is this one */
  now: boolean;
}

/** Equal by value; parts shared between two versions are not looked into. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const k in x) if (!same(x[k], y[k])) return false;
  for (const k in y) if (!(k in x) && y[k] !== undefined) return false;
  return true;
}

const pick = (t: Track, keys: (keyof Track)[]) => keys.map((k) => t[k]);
export const SOUND: (keyof Track)[] = ['preset', 'patch', 'params', 'arp', 'sample', 'slices', 'cuts', 'root', 'loop'];
export const EFFECTS: (keyof Track)[] = ['devices', 'lfos'];
export const MIX: (keyof Track)[] = ['vol', 'pan', 'sendA', 'sendB', 'duck', 'pump'];
const kinds = (p: Project) => p.tracks.map((t) => t.kind);
const rowSame = (a: Pattern, b: Pattern, t: number) => a.has[t] === b.has[t] && a.trackLen[t] === b.trackLen[t] && same(a.steps[t], b.steps[t]);

function compare(a: Project, b: Project): Change {
  const all = b.tracks.map((_, i) => i);
  if (kinds(a).join() !== kinds(b).join()) return { kind: 'tracks', tracks: [] };
  const arr = !same(a.arr, b.arr) || !same(a.marks, b.marks);
  if (arr) return { kind: 'song', tracks: [] };
  const changed = b.patterns.flatMap((pt, i) => (a.patterns[i] && a.patterns[i] !== pt ? [[a.patterns[i], pt] as const] : []));
  const notes = all.filter((t) => changed.some(([x, y]) => !rowSame(x, y, t)));
  if (notes.length) return { kind: 'notes', tracks: notes };
  const on = (keys: (keyof Track)[]) => all.filter((t) => !same(pick(a.tracks[t], keys), pick(b.tracks[t], keys)));
  for (const [kind, keys] of [['sound', SOUND], ['effects', EFFECTS], ['mix', MIX]] as const) {
    const tracks = on(keys);
    if (tracks.length) return { kind, tracks };
  }
  if (changed.some(([x, y]) => !same(x.auto, y.auto))) return { kind: 'curves', tracks: [] };
  if (a.bpm !== b.bpm) return { kind: 'tempo', tracks: [] };
  if (a.swing !== b.swing) return { kind: 'swing', tracks: [] };
  if (!same(a.key, b.key)) return { kind: 'key', tracks: [] };
  if (a.master !== b.master || !!a.glue !== !!b.glue) return { kind: 'master', tracks: [] };
  return { kind: 'other', tracks: [] };
}

// versions never change once they are kept, so a pair is compared once
const known = new WeakMap<Project, { from: Project; change: Change }>();
/** What the step from `a` to `b` changed. When it changed several things, the one that says most about it. */
export function whatChanged(a: Project, b: Project): Change {
  const k = known.get(b);
  if (k?.from === a) return k.change;
  const change = compare(a, b);
  known.set(b, { from: a, change });
  return change;
}

/** Edits of one kind on the same tracks, each this soon after the one before, are one moment. */
const TOGETHER_MS = 30_000;

/** The versions as moments, newest first. `now` is the index of the one on screen; it always has a moment of its own. */
export function moments(versions: { project: Project; at: number }[], now: number): Moment[] {
  const out: Moment[] = [];
  versions.forEach((v, i) => {
    const change = i ? whatChanged(versions[i - 1].project, v.project) : null;
    const m: Moment = { project: v.project, change, at: v.at, now: i === now };
    const last = out[out.length - 1];
    const goesOn = last?.change && change && !last.now && last.change.kind === change.kind
      && last.change.tracks.join() === change.tracks.join() && v.at - last.at <= TOGETHER_MS;
    if (goesOn) out[out.length - 1] = m;
    else out.push(m);
  });
  return out.reverse();
}

/**
 * `past` as it is heard beside `now`: the same scene and the same mutes, so only the edits differ. Null when its tracks do not
 * line up with the ones that play (one was removed or moved since): that cannot be swapped without stopping the music.
 * Tracks added since are there but silent.
 */
export function heardBeside(past: Project, now: Project): Project | null {
  const n = past.tracks.length;
  const was = kinds(past);
  if (n > now.tracks.length || !was.every((k, i) => k === now.tracks[i].kind)) return null;
  const p = keepPlace(past, now);
  if (n === now.tracks.length) return p;
  const added = now.tracks.slice(n);
  return {
    ...p,
    tracks: [...p.tracks, ...added.map((t) => ({ ...t, muted: true, solo: false }))],
    patterns: p.patterns.map((pt, i) => {
      const cur = now.patterns[i] ?? now.patterns[0];
      return {
        ...pt,
        steps: [...pt.steps.slice(0, n), ...cur.steps.slice(n)],
        trackLen: [...pt.trackLen.slice(0, n), ...cur.trackLen.slice(n)],
        has: [...pt.has.slice(0, n), ...added.map(() => false)],
      };
    }),
    muteScenes: now.muteScenes,
  };
}

/** `past` with the scene that is open now, what plays (clips or the song), and the mutes of tracks that are still the same ones. */
export function keepPlace(past: Project, now: Project): Project {
  const aligned = past.tracks.every((t, i) => t.kind === now.tracks[i]?.kind);
  return {
    ...past,
    mode: now.mode,
    quant: now.quant,
    current: Math.min(now.current, past.patterns.length - 1),
    tracks: aligned ? past.tracks.map((t, i) => ({ ...t, muted: now.tracks[i].muted, solo: now.tracks[i].solo })) : past.tracks,
  };
}
