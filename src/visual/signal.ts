/** What the visuals see of the music: smoothed bands, beat pulses and per-track hit pulses. */
export interface VisualSignal {
  bass: number;
  mid: number;
  high: number;
  level: number;
  /** spectral change, 0..1 */
  flux: number;
  /** envelope that jumps on a detected beat and decays */
  beat: number;
  /** envelope of kick hits (from the sequencer, not guessed from the spectrum) */
  kick: number;
  /** centroid of the spectrum 0 (dark) .. 1 (bright) */
  centroid: number;
  perTrack: number[];
  /** 16 smoothed spectrum columns, 0..1 */
  bins: number[];
  /** seconds, monotonic */
  time: number;
}

export const EMPTY_SIGNAL: VisualSignal = {
  bass: 0, mid: 0, high: 0, level: 0, flux: 0, beat: 0, kick: 0, centroid: 0, perTrack: [], bins: new Array(16).fill(0), time: 0,
};

const dbTo01 = (db: number) => Math.min(1, Math.max(0, (db + 90) / 60));
const mean = (a: ArrayLike<number>, from: number, to: number) => {
  let s = 0;
  let n = 0;
  for (let i = from; i < Math.min(to, a.length); i++) { s += a[i]; n++; }
  return n ? s / n : 0;
};
const follow = (cur: number, target: number, dt: number, attack: number, release: number) => {
  const tau = target > cur ? attack : release;
  return cur + (target - cur) * (1 - Math.exp(-dt / tau));
};

/** Highest rate at which an envelope may rise per second: keeps flashes smooth (photosensitivity). */
export const MAX_RISE_PER_S = 9;

export class SignalTracker {
  private sig: VisualSignal = { ...EMPTY_SIGNAL, bins: new Array(16).fill(0), perTrack: [] };
  private prev: number[] = new Array(64).fill(0);
  private fluxMean = 0;
  private sinceBeat = 1;
  private kickTarget = 0;
  private beatTarget = 0;
  private primed = false;

  /** a sequencer hit: pulses the track and, for kicks, the kick envelope */
  hit(track: number, vel: number, kick: boolean) {
    const t = this.sig.perTrack;
    while (t.length <= track) t.push(0);
    t[track] = Math.max(t[track], Math.min(1, vel));
    if (kick) this.kickTarget = Math.max(this.kickTarget, Math.min(1, vel));
  }

  /** advance by dt seconds with the current analyser bins (dB), or null when silent/unbuilt */
  update(dt: number, bins: ArrayLike<number> | null, level = 0): VisualSignal {
    dt = Math.min(0.1, Math.max(0.001, dt));
    const s = this.sig;
    const lin = new Array<number>(64).fill(0);
    if (bins) for (let i = 0; i < 64; i++) lin[i] = dbTo01(bins[i] ?? -100);

    s.bass = follow(s.bass, mean(lin, 0, 6), dt, 0.04, 0.25);
    s.mid = follow(s.mid, mean(lin, 6, 25), dt, 0.04, 0.25);
    s.high = follow(s.high, mean(lin, 25, 64), dt, 0.03, 0.2);
    s.level = follow(s.level, level, dt, 0.05, 0.3);

    let flux = 0;
    let wsum = 0;
    let sum = 0;
    for (let i = 0; i < 64; i++) {
      flux += Math.max(0, lin[i] - this.prev[i]);
      wsum += lin[i] * i;
      sum += lin[i];
    }
    flux /= 64;
    // the first frame only fills the previous spectrum: it is not an onset
    if (!this.primed) { this.primed = true; flux = 0; }
    s.flux = follow(s.flux, Math.min(1, flux * 8), dt, 0.02, 0.15);
    s.centroid = follow(s.centroid, sum > 0.01 ? wsum / sum / 63 : 0, dt, 0.2, 0.4);
    this.prev = lin;

    // adaptive beat threshold: flux well above its own running mean, at most ~4 Hz
    this.fluxMean += (flux - this.fluxMean) * (1 - Math.exp(-dt / 0.8));
    this.sinceBeat += dt;
    if (flux > this.fluxMean * 1.6 + 0.004 && this.sinceBeat > 0.25) {
      this.beatTarget = 1;
      this.sinceBeat = 0;
    }
    // envelopes jump with a bounded slew so a hit is a swell, not a strobe
    const rise = MAX_RISE_PER_S * dt;
    s.beat = Math.max(Math.min(this.beatTarget, s.beat + rise), s.beat * Math.exp(-dt / 0.22));
    this.beatTarget = Math.max(0, this.beatTarget - dt * 6);
    s.kick = Math.max(Math.min(this.kickTarget, s.kick + rise), s.kick * Math.exp(-dt / 0.28));
    this.kickTarget = Math.max(0, this.kickTarget - dt * 6);
    for (let i = 0; i < s.perTrack.length; i++) s.perTrack[i] *= Math.exp(-dt / 0.3);

    for (let c = 0; c < 16; c++) {
      const v = Math.max(lin[c * 4], lin[c * 4 + 1], lin[c * 4 + 2], lin[c * 4 + 3]);
      s.bins[c] = follow(s.bins[c], v, dt, 0.03, 0.18);
    }
    s.time += dt;
    return s;
  }
}

// ---- mapping: signal -> the handful of parameters every scene understands ----

export const VISUAL_TARGETS = ['zoom', 'warp', 'hue', 'bloom', 'symmetry', 'speed', 'glitch'] as const;
export type VisualTarget = (typeof VISUAL_TARGETS)[number];
export const VISUAL_SOURCES = ['bass', 'mid', 'high', 'level', 'beat', 'kick', 'flux', 'centroid'] as const;
export type VisualSource = (typeof VISUAL_SOURCES)[number];

export interface MapEntry { source: VisualSource; target: VisualTarget; amount: number }
export type VisualParams = Record<VisualTarget, number>;

export const BASE_PARAMS: VisualParams = { zoom: 1, warp: 0.35, hue: 0, bloom: 0.35, symmetry: 6, speed: 1, glitch: 0 };

/** kick pumps the zoom, bass bends the picture, hats shimmer, brightness of the sound drives the colour */
export const DEFAULT_MAP: MapEntry[] = [
  { source: 'kick', target: 'zoom', amount: 0.35 },
  { source: 'bass', target: 'warp', amount: 0.8 },
  { source: 'centroid', target: 'hue', amount: 0.6 },
  { source: 'high', target: 'glitch', amount: 0.5 },
  { source: 'beat', target: 'bloom', amount: 0.5 },
  { source: 'level', target: 'speed', amount: 0.8 },
];

/** the slider ranges each target is allowed to reach, so a wild map cannot break the picture */
export const TARGET_RANGE: Record<VisualTarget, [number, number]> = {
  zoom: [0.6, 2], warp: [0, 1.5], hue: [-1, 2], bloom: [0, 1.2], symmetry: [2, 12], speed: [0.1, 3], glitch: [0, 1],
};

export function mapSignal(sig: VisualSignal, map: MapEntry[], intensity = 1, base: VisualParams = BASE_PARAMS): VisualParams {
  const out = { ...base };
  for (const m of map) out[m.target] += (sig[m.source] as number) * m.amount * intensity;
  for (const t of VISUAL_TARGETS) {
    const [lo, hi] = TARGET_RANGE[t];
    out[t] = Math.min(hi, Math.max(lo, out[t]));
  }
  return out;
}
