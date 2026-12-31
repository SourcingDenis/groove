/** Space, the big reverb: what the device, its worklet and the export share, and the ready settings. The sound itself is in engine/spacetank.ts. */
import type { Project } from './model';

export const SPACE_NODE = 'groove-space';
/** the settings that go to the audio thread, by name; Mix stays outside */
export const SPACE_KEYS = ['mode', 'era', 'decay', 'size', 'predelay', 'bass', 'damp', 'mod', 'shimmer', 'duck', 'freeze', 'lowcut', 'highcut'] as const;

/** What a new one starts with: a warm eighties hall. */
export const SPACE_START = { mode: 0, era: 1, decay: 2.8, size: 1, predelay: 0.02, bass: 1.2, damp: 5000, mod: 0.4, shimmer: 0, duck: 0, freeze: 0, lowcut: 120, highcut: 18000, mix: 0.3 };

/** `label` names the purpose; whatever a setting leaves out is as in a new device. Mix is never touched: it belongs to the track. */
export const SPACE_PRESETS: { id: string; label: string; set: Partial<typeof SPACE_START> }[] = [
  { id: 'warm', label: 'Warm hall', set: {} },
  { id: 'vocal', label: 'Vocal plate', set: { mode: 1, era: 1, decay: 1.8, predelay: 0.035, bass: 0.8, damp: 7000, mod: 0.3, lowcut: 220, duck: 0.35 } },
  { id: 'drums', label: 'Drum room', set: { mode: 2, era: 2, decay: 0.6, predelay: 0.005, bass: 0.8, damp: 6500, mod: 0.15, lowcut: 180 } },
  { id: 'dub', label: 'Dark dub', set: { mode: 0, era: 0, decay: 5, size: 1.2, predelay: 0.05, bass: 1.5, damp: 1800, mod: 0.7, lowcut: 150, highcut: 5000 } },
  { id: 'cosmos', label: 'Endless cosmos', set: { mode: 3, era: 2, decay: 22, size: 1.2, bass: 1, damp: 6000, mod: 0.8, lowcut: 200, duck: 0.3 } },
  { id: 'shimmer', label: 'Shimmer', set: { mode: 0, era: 2, decay: 9, size: 1.3, predelay: 0.04, bass: 0.8, damp: 8000, mod: 0.6, shimmer: 0.45, lowcut: 250 } },
];

/** The longest an export waits for Space after the last note. */
const LONGEST = 20;
/** Seconds the export of this project has to ring on for its Spaces; 0 without one. */
export function spaceTail(p: Project): number {
  const all = p.tracks.flatMap((t) => t.devices.filter((d) => d.kind === 'space' && d.on && d.params.mix > 0));
  return Math.max(0, ...all.map((d) => Math.min(LONGEST, d.params.freeze >= 0.5 ? 8 : d.params.decay * Math.max(1, d.params.bass) + d.params.predelay)));
}
