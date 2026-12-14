/**
 * Turning a recording of a voice into steps. Everything here is pure (arrays in, numbers out),
 * so it is tested on synthetic signals; the microphone side lives in capture.ts.
 */

/** Times (seconds) where a new sound starts: a rise in short-window energy over an adaptive threshold. */
export function onsets(x: Float32Array, sr: number, opts: { minGap?: number; sensitivity?: number } = {}): number[] {
  const win = 256;
  const hop = 128;
  const minGap = opts.minGap ?? 0.09;
  const n = Math.max(0, Math.floor((x.length - win) / hop));
  if (n < 4) return [];
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < win; k++) s += x[i * hop + k] ** 2;
    e[i] = Math.sqrt(s / win);
  }
  // flux: how much louder this window is than the quietest of the few before it
  const flux = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    // before the first window there is silence, so a hit on the very first sample still counts
    const base = Math.min(i > 0 ? e[i - 1] : 0, i > 1 ? e[i - 2] : 0, i > 2 ? e[i - 3] : 0);
    flux[i] = Math.max(0, e[i] - base);
    peak = Math.max(peak, flux[i]);
  }
  if (peak < 0.01) return [];
  const thr = peak * (opts.sensitivity ?? 0.25);
  const out: number[] = [];
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    if (flux[i] < thr || (i > 0 && flux[i] < flux[i - 1]) || (i + 1 < n && flux[i] < flux[i + 1])) continue;
    // walk back to where the rise began
    let j = i;
    while (j > 0 && e[j - 1] < e[j] && e[j - 1] > e[i] * 0.25) j--;
    const t = (j * hop + win / 2) / sr;
    if (t - last >= minGap) {
      out.push(t);
      last = t;
    }
  }
  return out;
}

/** In-place radix-2 FFT magnitude of a real frame (length a power of two). */
function magnitudes(frame: Float32Array): Float32Array {
  const n = frame.length;
  const re = Float32Array.from(frame);
  const im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  const out = new Float32Array(n / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]);
  return out;
}

/** Spectral centroid (Hz) and loudness of the 1024 samples after `t`. */
export function hitFeatures(x: Float32Array, sr: number, t: number): { centroid: number; level: number } {
  const size = 1024;
  const start = Math.max(0, Math.min(x.length - size, Math.round(t * sr)));
  const frame = new Float32Array(size);
  let level = 0;
  for (let i = 0; i < size; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    frame[i] = (x[start + i] ?? 0) * w;
    level = Math.max(level, Math.abs(x[start + i] ?? 0));
  }
  const m = magnitudes(frame);
  let num = 0;
  let den = 0;
  for (let i = 1; i < m.length; i++) {
    num += ((i * sr) / size) * m[i];
    den += m[i];
  }
  return { centroid: den > 0 ? num / den : 0, level };
}

export type DrumKind = 'kick' | 'snare' | 'hat';
/** Typical brightness of each drum sound; clusters are named by whichever is nearest (in log Hz). */
const REF: Record<DrumKind, number> = { kick: 350, snare: 1900, hat: 6500 };

/**
 * Group hits by brightness (k-means, up to 3 clusters). Three groups are named by rank (dark to
 * bright: kick, snare, hat); one or two groups by the drum whose typical brightness is nearest.
 */
export function classifyHits(centroids: number[]): DrumKind[] {
  const n = centroids.length;
  if (!n) return [];
  const v = centroids.map((c) => Math.log(Math.max(60, c)));
  const k = Math.min(3, n);
  const sorted = [...v].sort((a, b) => a - b);
  let centers = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) * n) / k)]);
  let assign = new Array<number>(n).fill(0);
  for (let it = 0; it < 20; it++) {
    assign = v.map((x) => centers.reduce((best, c, i) => (Math.abs(x - c) < Math.abs(x - centers[best]) ? i : best), 0));
    const next = centers.map((c, i) => {
      const mem = v.filter((_, j) => assign[j] === i);
      return mem.length ? mem.reduce((a, b) => a + b, 0) / mem.length : c;
    });
    if (next.every((c, i) => Math.abs(c - centers[i]) < 1e-6)) break;
    centers = next;
  }
  const names = (Object.keys(REF) as DrumKind[]);
  if (k === 3) {
    // three groups: darkest is the kick, brightest the hat, whatever the microphone did to the absolute levels
    const order = centers.map((c, i) => [c, i] as const).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    const byRank: DrumKind[] = [];
    order.forEach((ci, rank) => { byRank[ci] = names[rank]; });
    return assign.map((a) => byRank[a]);
  }
  const label = centers.map((c) => names.reduce((best, nm) => (Math.abs(c - Math.log(REF[nm])) < Math.abs(c - Math.log(REF[best])) ? nm : best), names[0]));
  return assign.map((a) => label[a]);
}

/**
 * Name hummed notes as drums by pitch, relative to the take: k-means on the semitones, groups
 * closer than 2 semitones merge, and the survivors are named low to high: kick; kick, snare;
 * kick, snare, hat. A tune that stays within a couple of semitones is all kick.
 */
export function classifyByPitch(midis: number[]): DrumKind[] {
  const n = midis.length;
  if (!n) return [];
  const sorted = [...midis].sort((a, b) => a - b);
  // start from the lowest, the highest and the note farthest from both (quantiles would collide on repeated notes)
  const lo = sorted[0];
  const hi = sorted[n - 1];
  const mid = sorted.reduce((best, v) => (Math.min(v - lo, hi - v) > Math.min(best - lo, hi - best) ? v : best), lo);
  let centers = [lo, mid, hi];
  let assign = new Array<number>(n).fill(0);
  for (let it = 0; it < 20; it++) {
    assign = midis.map((x) => centers.reduce((best, c, i) => (Math.abs(x - c) < Math.abs(x - centers[best]) ? i : best), 0));
    const next = centers.map((c, i) => {
      const mem = midis.filter((_, j) => assign[j] === i);
      return mem.length ? mem.reduce((a, b) => a + b, 0) / mem.length : c;
    });
    if (next.every((c, i) => Math.abs(c - centers[i]) < 1e-6)) break;
    centers = next;
  }
  const used = [...new Set(assign)].sort((a, b) => centers[a] - centers[b]);
  const groups: number[][] = [];
  used.forEach((ci) => {
    const last = groups[groups.length - 1];
    if (last && centers[ci] - centers[last[last.length - 1]] < 2) last.push(ci);
    else groups.push([ci]);
  });
  const names: DrumKind[] = ['kick', 'snare', 'hat'];
  const name = new Map<number, DrumKind>();
  groups.forEach((g, rank) => g.forEach((ci) => name.set(ci, names[Math.min(rank, 2)])));
  return assign.map((a) => name.get(a)!);
}

/** Fundamental frequency of one frame (YIN), or null when there is no clear pitch. */
export function yin(frame: Float32Array, sr: number, minHz = 70, maxHz = 1000): number | null {
  const half = Math.floor(frame.length / 2);
  const tauMin = Math.max(2, Math.floor(sr / maxHz));
  const tauMax = Math.min(half - 1, Math.floor(sr / minHz));
  const d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1 && tau < half; tau++) {
    let s = 0;
    for (let i = 0; i < half; i++) {
      const diff = frame[i] - frame[i + tau];
      s += diff * diff;
    }
    d[tau] = s;
  }
  const cm = new Float32Array(d.length);
  cm[0] = 1;
  let run = 0;
  for (let tau = 1; tau < d.length; tau++) {
    run += d[tau];
    cm[tau] = run > 0 ? (d[tau] * tau) / run : 1;
  }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (cm[t] < 0.15) {
      while (t + 1 <= tauMax && cm[t + 1] < cm[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  const a = cm[tau - 1];
  const b = cm[tau];
  const c = cm[tau + 1] ?? b;
  const den = a - 2 * b + c;
  const shift = den !== 0 ? (a - c) / (2 * den) : 0;
  return sr / (tau + Math.max(-1, Math.min(1, shift)));
}

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

export interface PitchFrame { t: number; midi: number | null }

/** Pitch over time: one YIN reading per hop, silent frames are null. */
export function pitchTrack(x: Float32Array, sr: number, opts: { frame?: number; hop?: number; gate?: number } = {}): PitchFrame[] {
  const size = opts.frame ?? 2048;
  const hop = opts.hop ?? 512;
  const gate = opts.gate ?? 0.02;
  const out: PitchFrame[] = [];
  for (let s = 0; s + size <= x.length; s += hop) {
    const f = x.subarray(s, s + size);
    let sum = 0;
    for (let i = 0; i < size; i++) sum += f[i] * f[i];
    const t = (s + size / 2) / sr;
    if (Math.sqrt(sum / size) < gate) { out.push({ t, midi: null }); continue; }
    const hz = yin(f, sr);
    out.push({ t, midi: hz ? hzToMidi(hz) : null });
  }
  return out;
}

export interface Note { start: number; end: number; midi: number }

/**
 * Notes from a pitch track: a 3-frame median removes single-frame octave jumps, runs of the same
 * semitone become notes, and anything shorter than `minDur` is dropped.
 */
export function segmentNotes(track: PitchFrame[], minDur = 0.06): Note[] {
  const rounded = track.map((f) => (f.midi === null ? null : Math.round(f.midi)));
  const med = rounded.map((m, i) => {
    const w = [rounded[i - 1], m, rounded[i + 1]].filter((v): v is number => v !== null && v !== undefined);
    if (m === null || w.length < 3) return m;
    return [...w].sort((a, b) => a - b)[1];
  });
  const notes: Note[] = [];
  const frameDur = track.length > 1 ? track[1].t - track[0].t : 0.01;
  let i = 0;
  while (i < med.length) {
    const m = med[i];
    if (m === null) { i++; continue; }
    let j = i;
    while (j + 1 < med.length && med[j + 1] === m) j++;
    const start = track[i].t - frameDur / 2;
    const end = track[j].t + frameDur / 2;
    if (end - start >= minDur) notes.push({ start, end, midi: m });
    i = j + 1;
  }
  return notes;
}

/**
 * Put event times on the 16th-note grid. The recording usually sits a little early or late
 * (microphone and output latency), so the best constant offset in ±80 ms is found first: the one
 * that leaves the smallest total distance to the grid.
 */
export function snapToGrid(times: number[], bpm: number, maxOffset = 0.08): { offset: number; steps: number[] } {
  const step = 60 / bpm / 4;
  let best = 0;
  let bestErr = Infinity;
  const n = Math.round(maxOffset / 0.005);
  for (let k = -n; k <= n; k++) {
    const off = k * 0.005;
    let err = 0;
    for (const t of times) {
      const q = (t - off) / step;
      err += (q - Math.round(q)) ** 2;
    }
    // prefer the smaller shift when two are equally good
    if (err < bestErr - 1e-9 || (Math.abs(err - bestErr) <= 1e-9 && Math.abs(off) < Math.abs(best))) {
      bestErr = err;
      best = off;
    }
  }
  return { offset: best, steps: times.map((t) => Math.max(0, Math.round((t - best) / step))) };
}
