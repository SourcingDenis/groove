import type { Engine } from '../engine/engine';
import { moments, whatChanged, type Change, type ChangeKind } from '../history';
import { tl } from '../i18n.svelte';
import { pitchClassName, SCALES } from '../notes';
import type { Project } from '../model';
import type { Store } from '../store/store';
import type { Difference } from '../versions';
import { notify } from './toast.svelte';

const WORDS: Record<ChangeKind, () => string> = {
  tracks: () => tl('Tracks'),
  song: () => tl('Song'),
  notes: () => tl('Notes'),
  curves: () => tl('Automation'),
  sound: () => tl('Sound'),
  effects: () => tl('Effects'),
  mix: () => tl('Mix'),
  tempo: () => tl('Tempo'),
  swing: () => tl('Swing'),
  key: () => tl('Key'),
  master: () => tl('Master'),
  other: () => tl('Small change'),
};

/** A change in words: "Notes: Bass", "Tempo: 124 BPM". `after` is the version it led to. */
export function sayWhat(c: Change, after: Project): string {
  const names = c.tracks.map((t) => tl(after.tracks[t]?.name ?? ''));
  const more = c.kind === 'tempo' ? `${after.bpm} BPM`
    : c.kind === 'swing' ? `${Math.round(after.swing * 100)}%`
    : c.kind === 'key' ? `${pitchClassName(after.key.root)} ${tl(SCALES[after.key.scale].label)}`
    : names.length > 3 ? tl('{n} tracks', { n: names.length }) : names.join(', ');
  return more ? `${WORDS[c.kind]()}: ${more}` : WORDS[c.kind]();
}

/** What a difference between two versions is about: "Notes: Bass, A", "Sound: Lead". */
export function sayPart(d: Difference): string {
  const track = tl(d.track);
  switch (d.part.kind) {
    case 'clip': return `${tl('Notes')}: ${track} · ${d.scene}`;
    case 'track': return tl('Track {name}', { name: track });
    case 'scene': return tl('Scene {name}', { name: d.scene });
    case 'name': return `${tl('Track name and color')}: ${track}`;
    case 'sound': case 'effects': case 'mix': return `${WORDS[d.part.kind]()}: ${track}`;
    default: return WORDS[d.part.kind]();
  }
}
/** What the difference is, from the first version to the second. Empty: no short way to say it. */
export function sayValues(d: Difference): string {
  if (d.only) return d.only === 'a' ? tl('only in yours') : tl('only in the other one');
  if (d.notes) {
    const { added, removed, changed, moved } = d.notes;
    const out = [added && tl('added: {n}', { n: added }), removed && tl('removed: {n}', { n: removed }), moved && tl('moved: {n}', { n: moved }), changed && tl('played otherwise: {n}', { n: changed })].filter(Boolean);
    return out.length ? out.join(', ') : tl('length, automation or what follows');
  }
  const some = d.values.slice(0, 4).map((v) => `${v.label.toLowerCase() === d.part.kind ? '' : `${tl(v.label)}${v.band ? ` ${tl(String(v.band))}` : ''} `}${tl(v.from)} → ${tl(v.to)}`);
  return [...some, ...(d.values.length > some.length ? ['…'] : [])].join(', ');
}

/** The change that is not heard while Undo is held; null when it is not held. */
let without = $state<string | null>(null);
export const comparing = { get without() { return without; } };

/** Undo is held: the version before the last change plays until it is let go. */
export function hearBefore(store: Store, engine: Engine) {
  const { list, now } = store.versions();
  if (!now) return;
  if (!engine.isPlaying) { notify(tl('Press Play first: holding Undo lets you hear the beat without the last change.')); return; }
  const before = list[now - 1].project;
  const change = sayWhat(whatChanged(before, store.get()), store.get());
  if (!engine.listenTo(before)) { notify(tl('A track was removed or moved here, so this can only be undone, not compared.')); return; }
  without = change;
}
export function hearNow(engine: Engine) {
  if (without === null) return;
  without = null;
  engine.listenTo(null);
}

export const momentsOf = (store: Store) => { const v = store.versions(); return moments(v.list, v.now); };
