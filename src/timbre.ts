import { isSampled, type Pattern, type Project, type Step, type Timbre, type Track } from './model';

/**
 * A place can give a track a sound of its own. A scene keeps the sounds its notes have (`Pattern.timbre`), and a note says which is
 * its own (`Step.of`), so between two places every hit sounds as the place it came from. Pure.
 */

/** The sounds one track can be heard with: its own, and three more that places give it. */
export const MAX_TIMBRES = 4;

/** The sound of one note of a scene; without a note, the scene's own. Null: the track's. */
export const timbreOf = (pt: Pattern | undefined, t: number, step?: Pick<Step, 'of'>): Timbre | null => pt?.timbre?.[t]?.[step?.of ?? 0] ?? null;

const written = (x: { preset: string; patch?: unknown }) => `${x.preset}|${x.patch ? JSON.stringify(x.patch) : ''}`;

/** Names a sound; '' when it is what the track plays anyway. */
export function timbreKey(track: Track, x: Timbre | null): string {
  if (!x) return '';
  const key = written(x);
  return !isSampled(track) && key === written(track) ? '' : key;
}

/** The sounds the scenes give track `t` besides its own, by name: those of scenes where it has a clip. */
export function timbresOf(p: Pick<Project, 'patterns' | 'tracks'>, t: number): Map<string, Timbre> {
  const out = new Map<string, Timbre>();
  for (const pt of p.patterns) {
    if (!pt.has[t]) continue;
    for (const x of pt.timbre?.[t] ?? []) {
      const key = timbreKey(p.tracks[t], x);
      if (key && !out.has(key)) out.set(key, x!);
    }
  }
  return out;
}

/** The track as it is with that sound: the preset and its patch in place of its own, and no sample of its own. */
export function trackWith(track: Track, x: Timbre): Track {
  const { patch: _, ...rest } = track;
  const out: Track = { ...rest, preset: x.preset, ...(x.patch && { patch: x.patch }) };
  if (isSampled(track)) {
    out.sample = null;
    out.sampleName = '';
    delete out.root;
    delete out.loop;
  }
  return out;
}

/** Puts the sounds of track `t` into a scene, or takes them out; a scene with none has no list. */
export function setTimbre(pt: Pattern, t: number, list: (Timbre | null)[] | null | undefined, tracks: number) {
  const all = Array.from({ length: tracks }, (_, i) => (i === t ? (list?.some(Boolean) ? list : null) : pt.timbre?.[i] ?? null));
  if (all.some(Boolean)) pt.timbre = all;
  else delete pt.timbre;
}

const bare = (s: Step, of: number): Step => {
  const { of: _, ...rest } = s;
  return of ? { ...rest, of } : rest;
};

/** Notes of one track taken from several scenes: gathers their sounds, and numbers each note by its own. */
export class Sounds {
  private list: (Timbre | null)[] = [];
  private ids: string[] = [];

  /** The row of a scene with its notes numbered in this list. */
  mark(row: Step[], pt: Pattern, t: number): Step[] {
    return row.map((s) => {
      if (!s.on) return s;
      const x = timbreOf(pt, t, s);
      const id = JSON.stringify(x);
      let i = this.ids.indexOf(id);
      if (i < 0) {
        i = this.ids.push(id) - 1;
        this.list.push(x && structuredClone(x));
      }
      return bare(s, i);
    });
  }

  /** The sounds the finished row uses, the most used first (that one is the scene's own), and its notes numbered anew. */
  done(row: Step[]): (Timbre | null)[] | null {
    const uses = new Map<number, number>();
    for (const s of row) if (s.on) uses.set(s.of ?? 0, (uses.get(s.of ?? 0) ?? 0) + 1);
    const order = [...uses].sort((a, b) => b[1] - a[1]).map(([i]) => i);
    const out = order.map((i) => this.list[i] ?? null);
    const some = out.some(Boolean);
    row.forEach((s, k) => { if (s.on && (s.of || some)) row[k] = bare(s, some ? order.indexOf(s.of ?? 0) : 0); });
    return some ? out : null;
  }
}
