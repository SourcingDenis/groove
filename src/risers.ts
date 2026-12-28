import { arrBars, blockAt, MAX_BARS } from './arrangement';
import type { Mark, Project, Riser } from './model';

/**
 * Risers on the timeline: a rising sweep that swells through `bars` bars and stops dead at the end of bar `bar`.
 * Pure: where they are, and what one sounds like, so live play, WAV export and the tests share it.
 */

export const RISER_LENGTHS = [1, 2, 4];

/** The bar a riser starts on. */
export const riserStart = (r: Riser): number => r.bar - r.bars + 1;

/** Sorted by the bar they end on, one at a time, inside the timeline: a later one is shortened to fit after the one before. */
export function cleanRisers(list: readonly Riser[]): Riser[] {
  const by = new Map<number, number>();
  for (const r of list) {
    const bar = Math.round(r.bar);
    const bars = Math.round(r.bars);
    if (bar >= 0 && bar < MAX_BARS && bars >= 1) by.set(bar, Math.min(8, bars));
  }
  let free = 0;
  return [...by].sort((a, b) => a[0] - b[0]).map(([bar, bars]) => {
    const fit = { bar, bars: Math.min(bars, bar - free + 1) };
    free = bar + 1;
    return fit;
  });
}

/** The riser that sounds during `bar`, if any. */
export const riserAt = (list: readonly Riser[] | undefined, bar: number): Riser | undefined =>
  list?.find((r) => bar >= riserStart(r) && bar <= r.bar);

/**
 * Risers where the timeline asks for them: through the end of a pit (bars without the kick, before it comes back)
 * and into a bar where two or more instruments arrive at once. A timeline with neither gets one into every section.
 */
export function autoRisers(p: Pick<Project, 'arr' | 'tracks'> & { marks?: Mark[] }): Riser[] {
  const total = arrBars(p.arr);
  const on = Array.from({ length: total }, (_, bar) => p.tracks.flatMap((_, t) => (blockAt(p.arr, t, bar) ? [t] : [])));
  const kick = on.map((list) => list.some((t) => p.tracks[t].kind === 'kick'));
  const found: Riser[] = [];
  let pit = 0;
  for (let bar = 1; bar < total; bar++) {
    pit = kick[bar - 1] ? 0 : pit + 1;
    if (kick[bar] && pit) found.push({ bar: bar - 1, bars: pit >= 4 ? 4 : pit >= 2 ? 2 : 1 });
    else if (on[bar].filter((t) => !on[bar - 1].includes(t)).length >= 2) found.push({ bar: bar - 1, bars: 2 });
  }
  if (found.length) return cleanRisers(found);
  return cleanRisers((p.marks ?? []).filter((m) => m.bar > 0 && m.bar < total).map((m) => ({ bar: m.bar - 1, bars: 2 })));
}

/**
 * One riser, mono: noise through a band that climbs from 200 Hz to 9 kHz over a tone that climbs three octaves, both
 * swelling to the end. The noise is seeded, so every render is the same.
 */
export function riserSamples(seconds: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const n = Math.max(1, Math.round(seconds * sampleRate));
  const out = new Float32Array(n);
  const fade = Math.min(n, Math.round(0.008 * sampleRate));
  let seed = 0x2f6e2b1;
  let low = 0;
  let band = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const noise = seed / 0x80000000;
    // state-variable band-pass; the cutoff stays well under a quarter of the sample rate, where it is stable
    const f = 2 * Math.sin((Math.PI * Math.min(sampleRate / 6.5, 200 * 45 ** x)) / sampleRate);
    low += f * band;
    band += f * (noise - low - 0.45 * band);
    phase += (2 * Math.PI * 110 * 8 ** x) / sampleRate;
    const swell = 0.04 + 0.96 * x * x;
    const end = i >= n - fade ? (n - 1 - i) / fade : 1;
    out[i] = Math.max(-1, Math.min(1, (band * 0.16 + Math.sin(phase) * 0.05) * swell)) * end;
  }
  return out;
}
