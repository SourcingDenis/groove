/**
 * The ear of a dynamic EQ band: how loud the sound is around its frequency, and how far the band has to move for it.
 * Pure (numbers in, numbers out): it runs in an AudioWorklet and in the tests.
 */
export const WATCH_KINDS = ['lowshelf', 'peak', 'highshelf'] as const;
export interface WatchParams {
  freq: number;
  q: number;
  /** index into WATCH_KINDS: what is listened to is what the band moves */
  kind: number;
  /** dB: from where up it moves, and how far at most */
  thr: number;
  range: number;
}
export const WATCH_KEYS = ['freq', 'q', 'kind', 'thr', 'range'] as const;

/** So many dB over the threshold move a band all the way. */
export const FULL_OVER = 12;
/** The share of the way at this level, 0..1. */
export const watchShare = (level: number, thr: number) => Math.min(1, Math.max(0, (level - thr) / FULL_OVER));

/** the gain is worked out this often and drawn straight between */
const EVERY = 16;

export class BandWatch {
  /** the last level heard in the band, and what the band adds now, dB */
  level = -120;
  gain = 0;
  private sr: number;
  private s = new Float64Array(4);
  private env = 0;
  constructor(sr: number) { this.sr = sr; }

  /** Writes the decibels to add, sample by sample. */
  process(inL: Float32Array, inR: Float32Array, out: Float32Array, p: WatchParams) {
    const n = out.length;
    if (!p.range && !this.gain) { out.fill(0); return; }
    const { sr, s } = this;
    const freq = Math.min(p.freq, sr * 0.45);
    const g = Math.tan((Math.PI * freq) / sr);
    const k = p.kind === 1 ? 1 / p.q : Math.SQRT2;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    // a low band needs longer: an ear faster than its waves would bend every single one of them
    const up = 1 - Math.exp(-1 / (sr * Math.min(0.03, Math.max(0.003, 1.5 / freq))));
    const down = 1 - Math.exp(-1 / (sr * Math.min(0.25, Math.max(0.06, 12 / freq))));
    const glide = 1 - Math.exp(-EVERY / (sr * 0.003));
    let { env } = this;
    for (let i = 0; i < n; i++) {
      let peak = 0;
      for (let c = 0; c < 2; c++) {
        const x = c ? inR[i] : inL[i];
        const v3 = x - s[c * 2 + 1];
        const v1 = a1 * s[c * 2] + a2 * v3;
        const v2 = s[c * 2 + 1] + a2 * s[c * 2] + a3 * v3;
        s[c * 2] = 2 * v1 - s[c * 2];
        s[c * 2 + 1] = 2 * v2 - s[c * 2 + 1];
        const y = Math.abs(p.kind === 1 ? k * v1 : p.kind === 0 ? v2 : x - k * v1 - v2);
        if (y > peak) peak = y;
      }
      env += (peak - env) * (peak > env ? up : down);
      if ((i + 1) % EVERY === 0 || i === n - 1) {
        this.level = 20 * Math.log10(env + 1e-6);
        const from = this.gain, goal = p.range * watchShare(this.level, p.thr);
        // the start of a hit crosses the whole way in a few samples: the gain may not, it would click
        let to = from + (goal - from) * glide;
        if (Math.abs(to) < 1e-4) to = goal;
        const start = i - (i % EVERY), len = i - start + 1;
        for (let j = 0; j < len; j++) out[start + j] = from + ((to - from) * (j + 1)) / len;
        this.gain = to;
      }
    }
    this.env = env < 1e-9 ? 0 : env;
    for (let c = 0; c < 4; c++) if (Math.abs(s[c]) < 1e-15) s[c] = 0;
  }
}
