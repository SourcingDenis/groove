import { applyMix, hear, planMix, type Change } from '../automix';
import { renderTracks } from '../export/render';
import { tl } from '../i18n.svelte';
import { formatDb } from '../mixer';
import type { Project } from '../model';
import type { Store } from '../store/store';
import { notify, notifyUndo } from './toast.svelte';

/** The automatic mix in progress, and what the last one did. */
let busy = $state(false);
// raw: the undo stamp is compared by identity
let done = $state.raw<{ text: string[]; stamp: unknown } | null>(null);
export const mixing = { get busy() { return busy; }, get done() { return done; } };

/** One change in words, e.g. "Hat: +2.5 dB, lows cut below 250 Hz". */
export function sayChange(p: Project, c: Change): string {
  const t = p.tracks[c.track];
  const said = [
    c.vol !== undefined ? `${formatDb(c.vol - t.vol)} dB` : '',
    c.cut ? tl('lows cut below {n} Hz', { n: c.cut }) : '',
    c.duck !== undefined ? tl('gives way to the kick') : '',
  ].filter(Boolean);
  return `${tl(t.name)}: ${said.join(', ')}`;
}

export async function autoMix(store: Store) {
  if (busy) return;
  busy = true;
  done = null;
  try {
    const before = JSON.stringify(store.get().tracks.map((t) => [t.kind, t.preset, t.name]));
    const heard = [];
    for (const t of await renderTracks(store.get())) {
      heard.push(hear(t.sides, t.sampleRate));
      await new Promise((r) => setTimeout(r)); // the screen stays alive between tracks
    }
    const p = store.get();
    // the tracks changed while it listened: what it heard belongs to others
    if (JSON.stringify(p.tracks.map((t) => [t.kind, t.preset, t.name])) !== before) { notify(tl('The tracks changed meanwhile. Try again.')); return; }
    if (heard.every((h) => h.lufs < -65)) { notify(tl('Nothing to mix yet: add a clip first.')); return; }
    const changes = planMix(p, heard);
    if (!changes.length) { notify(tl('The mix is in balance already: nothing to change.')); return; }
    const text = changes.map((c) => sayChange(p, c));
    store.mixdown((draft) => applyMix(draft, changes));
    done = { text, stamp: store.undoStamp };
    notifyUndo(tl('Mixed: {n} tracks changed', { n: changes.length }), store);
  } catch (e) {
    console.warn(e);
    notify(tl('The mix could not be measured on this device.'));
  } finally {
    busy = false;
  }
}
