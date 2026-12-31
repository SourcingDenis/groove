import { tl } from '../i18n.svelte';
import { feel } from './feel.svelte';
import type { Store } from '../store/store';
import { askName, openMenu, type MenuEntry } from './menu.svelte';
import { notifyUndo } from './toast.svelte';

/** What the app does with a track beyond the store. It fills these in; a screen that has no such place leaves them out. */
export const trackDoors: { sound?: (track: number) => void; generate?: (track: number) => void; canGenerate?: (track: number) => boolean; pick?: (track: number) => void } = {};

/** The menu of a track is the same wherever its name stands: the clips, the song, the steps and the mix. */
export function trackMenu(e: MouseEvent, store: Store, track: number, o: { rename?: () => void; more?: MenuEntry[] } = {}) {
  const t = store.get().tracks[track];
  if (!t) return;
  const { sound, generate, canGenerate, pick } = trackDoors;
  pick?.(track);
  openMenu(e, t.name, [
    ...(sound ? [{ name: tl('Sound'), icon: 'nav-mix' as const, run: () => sound(track) }] : []),
    ...(generate && canGenerate?.(track) ? [{ name: tl('Generate'), icon: 'dice' as const, run: () => generate(track) }] : []),
    'line',
    { name: tl('Mute'), on: t.muted, keys: '0', run: () => store.toggleMute(track) },
    { name: tl('Solo'), on: t.solo, keys: feel.notes ? 'Shift + S' : 'S', run: () => store.toggleSolo(track) },
    ...(o.more ?? []),
    'line',
    { name: tl('Rename'), icon: 'pencil', run: o.rename ?? (() => askName(tl('Rename'), t.name, (v) => { if (v) store.renameTrack(track, v); })) },
    { name: tl('Move left'), icon: 'left', off: track === 0, run: () => { store.moveTrack(track, track - 1); pick?.(track - 1); } },
    { name: tl('Move right'), icon: 'right', off: track === store.get().tracks.length - 1, run: () => { store.moveTrack(track, track + 1); pick?.(track + 1); } },
    { colours: t.color, pick: (n) => store.setTrackColors([track], n) },
    'line',
    { name: tl('Delete the track'), icon: 'close', danger: true, off: store.get().tracks.length <= 1, run: () => { store.removeTrack(track); notifyUndo(tl('Track “{name}” removed', { name: t.name }), store); } },
  ]);
}
