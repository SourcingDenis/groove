/** The clean compressor: its law, its ready settings and whom it listens to. The sound is in engine/squeezer.ts. Pure. */
import type { Device } from './model';

/** Decibels taken away from a sound of this level. The knee is the width of the bend around the threshold. */
export function reduction(level: number, thr: number, ratio: number, knee: number): number {
  const over = level - thr, slope = 1 - 1 / ratio;
  if (2 * over <= -knee) return 0;
  return 2 * over < knee ? (slope * (over + knee / 2) ** 2) / (2 * knee) : slope * over;
}

/** the settings that go to the audio thread */
export const SQUEEZE_KEYS = ['threshold', 'ratio', 'attack', 'release', 'knee', 'keycut', 'makeup', 'mix'] as const;
/** settings the classic compressor does not have */
export const CLEAN_ONLY = ['knee', 'key', 'keycut', 'mix'];

/** The track a compressor listens to in place of its own; null: its own. The setting counts from 1. */
export function keyTrack(d: Device, self: number, tracks: number): number | null {
  if (d.kind !== 'comp' || !(d.params.type >= 0.5)) return null;
  const k = Math.round(d.params.key ?? 0) - 1;
  return k >= 0 && k < tracks && k !== self ? k : null;
}

/** Which tracks some audible track's compressor listens to. */
export function keySources(tracks: { devices: Device[] }[], audible: boolean[]): boolean[] {
  const out = tracks.map(() => false);
  tracks.forEach((t, i) => {
    if (audible[i]) for (const d of t.devices) { const k = d.on ? keyTrack(d, i, tracks.length) : null; if (k !== null) out[k] = true; }
  });
  return out;
}

/** Whatever one leaves out is off or as it always was; whom it listens to is not touched. */
export const SQUEEZE_PRESETS: { id: string; label: string; set: Record<string, number> }[] = [
  { id: 'punch', label: 'Drum punch', set: { type: 1, threshold: -24, ratio: 4, attack: 25, release: 80, knee: 3, makeup: 4 } },
  { id: 'voice', label: 'Even voice', set: { type: 1, threshold: -26, ratio: 3, attack: 5, release: 120, knee: 12, makeup: 5 } },
  { id: 'bass', label: 'Steady bass', set: { type: 1, threshold: -24, ratio: 5, attack: 15, release: 150, knee: 6, makeup: 4 } },
  { id: 'glue', label: 'Soft glue', set: { type: 1, threshold: -20, ratio: 2, attack: 30, release: 200, knee: 12, keycut: 100, makeup: 2 } },
  { id: 'crush', label: 'Crushed beneath', set: { type: 1, threshold: -40, ratio: 12, attack: 2, release: 90, knee: 6, makeup: 14, mix: 0.35 } },
  { id: 'aside', label: 'Step aside', set: { type: 1, threshold: -26, ratio: 4, attack: 1, release: 180, knee: 6 } },
];
