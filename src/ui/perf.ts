import type { Engine, PerfMode } from '../engine/engine';

/** What the XY pad can play, with a line on how. */
export const PERF_MODES: { id: PerfMode; label: string; hint: string }[] = [
  { id: 'filter', label: 'Filter', hint: '← close · open →, up = resonance' },
  { id: 'delay', label: 'Delay', hint: 'up = how much goes to the delay, right = more repeats' },
  { id: 'reverb', label: 'Reverb', hint: 'right = more reverb, up = brighter' },
];

/** The hand on the XY pad. Its first touch may come before the sound is built, and by then the finger may be gone. */
export function perfHand(engine: Engine, mode: () => PerfMode) {
  let on = false;
  return async (x: number, y: number, active: boolean) => {
    on = active;
    if (active) await engine.ensureBuilt();
    if (on) engine.setPerf(mode(), x, y);
    else engine.setPerf(null, 0, 0);
  };
}
