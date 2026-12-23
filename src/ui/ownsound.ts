import { getSample, newId, registerSample } from '../engine/samples';
import type { Engine } from '../engine/engine';
import { rootOfSound } from '../lab/root';
import { isMelodic, type TrackKind } from '../model';
import type { UserPreset } from '../presets';
import { loadSample, saveSample } from '../store/persist';
import type { OwnSound, Store } from '../store/store';

/** Audio on its way to a track: decoded and measured, not yet kept in the browser. */
export interface Take extends OwnSound { blob: Blob; seconds: number; /** what it was asked for, or the file's name */ kind: TrackKind }

/** Decodes a sound and finds its note. Throws when it is not audio. */
export async function takeOf(blob: Blob, name: string, kind: TrackKind, loop: boolean): Promise<Take> {
  const id = newId();
  const buf = await registerSample(id, blob);
  const root = isMelodic(kind) ? rootOfSound(buf.getChannelData(0), buf.sampleRate) : null;
  return { id, name, blob, seconds: buf.duration, kind, ...(root !== null ? { root } : {}), ...(loop ? { loop } : {}) };
}

/** What a track needs to know of a take, without its audio. */
export const soundOf = ({ id, name, root, loop }: OwnSound): OwnSound => ({ id, name, ...(root !== undefined ? { root } : {}), ...(loop ? { loop } : {}) });

/** A sound saved by the person goes onto a track; one made from a sample has its audio read first. False: the audio is gone. */
export async function applyUserSound(store: Store, engine: Engine, track: number, u: UserPreset): Promise<boolean> {
  if (u.sample && !getSample(u.sample)) {
    const blob = await loadSample(u.sample);
    if (!blob || !(await registerSample(u.sample, blob).catch(() => null))) return false;
  }
  if (store.get().tracks[track]?.kind !== u.kind) return true; // the track went away meanwhile
  store.applySound(track, u);
  engine.samplesReady();
  return true;
}

export async function keepTake(t: Take): Promise<void> {
  await saveSample(t.id, t.blob);
}
