/**
 * The reverb inside the Space device: sound runs round eight delay lines that feed each other, and the lengths of the
 * lines never stand still. That is what an impulse response cannot do: the tail moves, can last a minute or for ever,
 * and can climb in octaves. Pure (numbers in, numbers out): it runs in an AudioWorklet and in the tests.
 */
export interface SpaceParams {
  /** index into SPACE_MODES and into the eras */
  mode: number;
  era: number;
  /** seconds to fall by 60 dB */
  decay: number;
  size: number;
  predelay: number;
  /** how many times longer the lows ring, and from where up the tail dies sooner */
  bass: number;
  damp: number;
  mod: number;
  shimmer: number;
  duck: number;
  freeze: number;
  lowcut: number;
  highcut: number;
}

interface Mode {
  /** lengths of the lines, times the base */
  scale: number;
  /** how much each input allpass smears */
  smear: number;
  /** level of the smeared input that is heard before the tail builds up */
  early: number;
  mod: number;
}
export const SPACE_MODES: Mode[] = [
  { scale: 1, smear: 0.7, early: 0.1, mod: 1 }, // Hall
  { scale: 0.45, smear: 0.75, early: 0.32, mod: 0.6 }, // Plate
  { scale: 0.32, smear: 0.6, early: 0.3, mod: 0.4 }, // Room
  { scale: 2.6, smear: 0.55, early: 0, mod: 1.5 }, // Cosmos
];
/** the sound of a decade: how high the machine reached, and how much its lines wandered */
export const SPACE_ERAS = [{ hz: 7500, mod: 1.7 }, { hz: 12000, mod: 1 }, { hz: 20000, mod: 0.6 }];

const LINES = 8;
const BASE = [31.7, 37.3, 41.9, 47.1, 53.9, 61.3, 71.9, 83.3];
const LOOP_AP = [8.1, 9.7, 11.3, 12.9, 14.3, 15.7, 17.9, 19.3];
const IN_AP = [[4.77, 3.6, 12.73, 9.31], [5.11, 3.89, 13.33, 8.77]];
const RATES = [0.31, 0.43, 0.27, 0.53, 0.37, 0.61, 0.23, 0.47];
const MAX_SIZE = 1.5;
const MOD_MS = 0.9;
/** what the octave-up heads run through, ms */
const GRAIN_MS = 90;
const MAX_PRE = 0.25;
const TAU = 2 * Math.PI;

const WINDOW = Float32Array.from({ length: 1025 }, (_, i) => Math.sin((Math.PI * i) / 1024));

const pow2 = (n: number) => 2 ** Math.ceil(Math.log2(n));

/** An allpass on a line of fixed length: smears, colours nothing. */
class Allpass {
  private buf: Float32Array;
  private at = 0;
  constructor(length: number) { this.buf = new Float32Array(Math.max(1, Math.round(length))); }
  run(x: number, g: number): number {
    const d = this.buf[this.at];
    const v = x - g * d;
    this.buf[this.at] = v;
    if (++this.at === this.buf.length) this.at = 0;
    return d + g * v;
  }
  get length() { return this.buf.length; }
  clear() { this.buf.fill(0); }
}

export class SpaceTank {
  private sr: number;
  private lines: Float32Array[];
  private mask: number;
  private pos = 0;
  private pre: [Float32Array, Float32Array];
  private preMask: number;
  private prePos = 0;
  private preLen = -1;
  private inAp: Allpass[][];
  private loopAp: Allpass[];
  private len = new Float64Array(LINES).fill(-1);
  private from = new Float64Array(LINES);
  private step = new Float64Array(LINES);
  private phase = RATES.map((_, i) => (i * 0.37) % 1);
  private grain = 0;
  private low = new Float64Array(LINES);
  private high = new Float64Array(LINES);
  private gl = new Float64Array(LINES);
  private gm = new Float64Array(LINES);
  private gh = new Float64Array(LINES);
  private out = new Float64Array(LINES);
  /** the one-poles of the cuts, two in a row for each side: low cut, high cut, the era's ceiling at the input */
  private cuts = new Float64Array(12);
  private level = -1;
  private shim = -1;
  private env = 0;
  private quiet = 0;
  private mode = -1;
  private door = 1;
  /** the input fades into walls that have just moved, or it would start in the middle of a wave */
  private fill = 1;

  constructor(sr: number) {
    this.sr = sr;
    const longest = (BASE[LINES - 1] * Math.max(...SPACE_MODES.map((m) => m.scale)) * MAX_SIZE + GRAIN_MS + 10) / 1000;
    const n = pow2(longest * sr + 8);
    this.mask = n - 1;
    this.lines = BASE.map(() => new Float32Array(n));
    const p = pow2(MAX_PRE * sr + 8);
    this.preMask = p - 1;
    this.pre = [new Float32Array(p), new Float32Array(p)];
    this.inAp = IN_AP.map((side) => side.map((ms) => new Allpass((ms / 1000) * sr)));
    this.loopAp = LOOP_AP.map((ms) => new Allpass((ms / 1000) * sr));
  }

  private clear() {
    for (const b of [...this.lines, ...this.pre]) b.fill(0);
    for (const a of [...this.inAp.flat(), ...this.loopAp]) a.clear();
    this.low.fill(0); this.high.fill(0); this.cuts.fill(0);
  }

  /** Fills `outL`/`outR` with the wet sound alone. The settings are read once a call, which is a block of 128 samples. */
  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array, p: SpaceParams) {
    const n = outL.length;
    const sr = this.sr;
    let loud = 0;
    for (let i = 0; i < n; i++) loud = Math.max(loud, Math.abs(inL[i]), Math.abs(inR[i]));
    if (loud > 1e-6) this.quiet = 0;
    // nothing comes in and nothing rings: a waiting device costs nothing
    else if (this.quiet > sr) { outL.fill(0); outR.fill(0); return; }

    const wanted = Math.min(SPACE_MODES.length - 1, Math.max(0, Math.round(p.mode)));
    const doorFrom = this.door;
    let shut = false;
    if (this.mode < 0) this.mode = wanted;
    else if (this.mode !== wanted) {
      // other lengths would slide through every pitch: the tail closes, the walls move, it opens again
      this.door = Math.max(0, this.door - (n / sr) * 40);
      shut = this.door === 0;
    } else this.door = Math.min(1, this.door + (n / sr) * 40);
    const mode = SPACE_MODES[this.mode];
    const era = SPACE_ERAS[Math.min(2, Math.max(0, Math.round(p.era)))];
    const frozen = p.freeze >= 0.5;
    const T = Math.max(0.1, p.decay);
    const slow = 1 - Math.exp(-n / (0.12 * sr));
    const quick = 1 - Math.exp(-n / (0.015 * sr));

    const depth = p.mod * mode.mod * era.mod * MOD_MS * 0.001 * sr;
    let mean = 0;
    for (let k = 0; k < LINES; k++) {
      const target = BASE[k] * mode.scale * p.size * 0.001 * sr;
      this.len[k] = this.len[k] < 0 ? target : this.len[k] + (target - this.len[k]) * slow;
      this.phase[k] = (this.phase[k] + (RATES[k] * n) / sr) % 1;
      const to = Math.max(4, this.len[k] + depth * (1 + Math.sin(TAU * this.phase[k])));
      if (this.level < 0) this.from[k] = to;
      this.step[k] = (to - this.from[k]) / n;
      const trip = (this.len[k] + this.loopAp[k].length) / sr;
      const fall = (seconds: number) => (frozen ? 1 : 10 ** ((-3 * trip) / seconds));
      const [l, m, h] = [fall(Math.max(0.05, T * p.bass)), fall(T), fall(Math.max(0.05, Math.min(T * 0.3, 3)))];
      const s = this.level < 0 ? 1 : quick;
      this.gl[k] += (l - this.gl[k]) * s;
      this.gm[k] += (m - this.gm[k]) * s;
      this.gh[k] += (h - this.gh[k]) * s;
      const g = frozen ? 10 ** ((-3 * trip) / T) : m;
      mean += (g * g) / LINES;
    }
    // a long tail piles up what a short one lets go: the input is turned down for it, so that Decay is not a volume knob
    const into = frozen ? 0 : (1 - mean) ** 0.26 * 0.8;
    const levelFrom = this.level < 0 ? into : this.level;
    this.level = levelFrom + (into - levelFrom) * quick;
    const shimTo = frozen ? 0 : p.shimmer * 0.85;
    this.shim = this.shim < 0 ? shimTo : this.shim + (shimTo - this.shim) * quick;
    const preTo = Math.min(MAX_PRE, p.predelay) * sr;
    const preFrom = this.preLen < 0 ? preTo : this.preLen;
    this.preLen = preFrom + (preTo - preFrom) * slow;

    const pole = (hz: number) => 1 - Math.exp((-TAU * Math.min(hz, sr * 0.45)) / sr);
    const kBass = pole(280), kDamp = pole(p.damp), kLow = pole(p.lowcut), kHigh = pole(p.highcut), kEra = pole(era.hz);
    const openHigh = p.highcut >= 17999, openEra = era.hz >= 19999;
    const attack = 1 - Math.exp(-1 / (0.005 * sr)), release = 1 - Math.exp(-1 / (0.28 * sr));
    const grainLen = GRAIN_MS * 0.001 * sr;
    const { lines, mask, out, low, high, gl, gm, gh, cuts, pre, preMask, shim } = this;
    const [apL, apR] = this.inAp;
    const sm = mode.smear;
    let peak = 0;

    for (let i = 0; i < n; i++) {
      const t = i / n;
      let l = inL[i], r = inR[i];
      if (this.fill < 1) {
        const f = this.fill * this.fill * (3 - 2 * this.fill);
        l *= f; r *= f;
        this.fill = Math.min(1, this.fill + 25 / sr);
      }
      const a = Math.max(Math.abs(l), Math.abs(r));
      this.env += (a - this.env) * (a > this.env ? attack : release);

      // pre-delay
      const w = this.prePos;
      pre[0][w] = l; pre[1][w] = r;
      const back = w - (preFrom + (this.preLen - preFrom) * t);
      const b0 = Math.floor(back), bf = back - b0;
      l = pre[0][b0 & preMask] * (1 - bf) + (bf ? pre[0][(b0 + 1) & preMask] * bf : 0);
      r = pre[1][b0 & preMask] * (1 - bf) + (bf ? pre[1][(b0 + 1) & preMask] * bf : 0);
      this.prePos = (w + 1) & preMask;

      if (!openEra) {
        cuts[8] += kEra * (l - cuts[8]); cuts[9] += kEra * (cuts[8] - cuts[9]); l = cuts[9];
        cuts[10] += kEra * (r - cuts[10]); cuts[11] += kEra * (cuts[10] - cuts[11]); r = cuts[11];
      }
      for (let k = 0; k < 4; k++) { l = apL[k].run(l, sm); r = apR[k].run(r, sm); }
      const gain = levelFrom + (this.level - levelFrom) * t;
      const [il, ir] = [l * gain, r * gain];

      // what comes out of each line, read between the samples by a cubic: a straight line would dull the tail
      let sum = 0;
      const at = this.pos;
      for (let k = 0; k < LINES; k++) {
        const line = lines[k];
        const d = this.from[k] + this.step[k] * i;
        const x = at - d;
        const j = Math.floor(x), f = x - j;
        const y0 = line[(j - 1) & mask], y1 = line[j & mask], y2 = line[(j + 1) & mask], y3 = line[(j + 2) & mask];
        let y = y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
        if (shim > 1e-4 && k & 1) {
          // two heads that run at twice the speed, one fading in while the other fades out: an octave up
          let q = this.grain + k * 0.115;
          q -= Math.floor(q);
          const q2 = q >= 0.5 ? q - 0.5 : q + 0.5;
          const up = line[Math.floor(x - grainLen * (1 - q)) & mask] * WINDOW[(q * 1024) | 0] + line[Math.floor(x - grainLen * (1 - q2)) & mask] * WINDOW[(q2 * 1024) | 0];
          y += (up - y) * shim;
        }
        out[k] = y;
        // three bands, each with a fall of its own
        low[k] += kBass * (y - low[k]);
        let v = low[k] * gl[k] + (y - low[k]) * gm[k];
        const ratio = gm[k] > 0 ? gh[k] / gm[k] : 1;
        high[k] += kDamp * (v - high[k]);
        v = high[k] + (v - high[k]) * ratio;
        v = this.loopAp[k].run(v, 0.5);
        this.gather[k] = v;
        sum += v;
      }
      sum *= 2 / LINES;
      for (let k = 0; k < LINES; k++) {
        let v = this.gather[k] - sum + (k & 1 ? ir : il) * (k & 2 ? -1 : 1);
        // only a tail that runs away is bent back
        if (v > 2) v = 2 + Math.tanh(v - 2); else if (v < -2) v = -2 + Math.tanh(v + 2);
        lines[k][at] = Math.abs(v) < 1e-15 ? 0 : v;
      }
      this.pos = (at + 1) & mask;
      this.grain += 1 / grainLen;
      if (this.grain >= 1) this.grain -= 1;

      const early = mode.early * (frozen ? 0 : 1);
      let wl = (out[0] - out[2] + out[4] - out[6]) * 0.6 + l * early;
      let wr = (out[1] - out[3] + out[5] - out[7]) * 0.6 + r * early;
      cuts[0] += kLow * (wl - cuts[0]); wl -= cuts[0];
      cuts[1] += kLow * (wl - cuts[1]); wl -= cuts[1];
      cuts[2] += kLow * (wr - cuts[2]); wr -= cuts[2];
      cuts[3] += kLow * (wr - cuts[3]); wr -= cuts[3];
      if (!openHigh) {
        cuts[4] += kHigh * (wl - cuts[4]); cuts[5] += kHigh * (cuts[4] - cuts[5]); wl = cuts[5];
        cuts[6] += kHigh * (wr - cuts[6]); cuts[7] += kHigh * (cuts[6] - cuts[7]); wr = cuts[7];
      }
      const door = (doorFrom + (this.door - doorFrom) * t) / (1 + p.duck * 14 * this.env);
      outL[i] = wl * door;
      outR[i] = wr * door;
      peak = Math.max(peak, Math.abs(wl), Math.abs(wr));
    }
    for (let k = 0; k < LINES; k++) this.from[k] += this.step[k] * n;
    this.quiet = loud <= 1e-6 && peak < 1e-6 && this.preLen < sr ? this.quiet + n : 0;
    if (shut) {
      this.mode = wanted;
      this.clear();
      this.fill = 0;
      this.len.fill(-1);
      this.level = -1;
    }
  }
  private gather = new Float64Array(LINES);
}
