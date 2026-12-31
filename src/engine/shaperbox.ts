import { jumpOf, LANE_LENGTHS, LANES, TIME_REACH, valueAt } from '../shaper';

/** settings that hold for a block */
export const SHAPER_KEYS = [...LANES.flatMap((_, i) => [`on${i + 1}`, `len${i + 1}`, `amt${i + 1}`]), 'cut', 'res', 'keep', 'mix', 'run', 'step'];
const JUMPS = LANES.map((l) => jumpOf(l.id));

/** a sound of this level comes out of the drive as loud as it went in */
const USUAL = 0.25;
/** the area under tanh: the difference of two of its values over one sample is a drive with far less aliasing */
const area = (u: number) => { const a = Math.abs(u); return a + Math.log1p(Math.exp(-2 * a)); };

/**
 * Seven curves working on a sound, in the order of LANES. `at` is the place in the song in 16ths, for every sample, so all
 * curves are where the music is and an export moves as it was heard. Pure: it runs in an AudioWorklet and in the tests.
 */
export class ShaperBox {
  curves: Float32Array[];
  private sr: number;
  /** how much each lane does now, 0..1; it glides, so a switch does not click */
  private amt = new Float64Array(LANES.length);
  /** the smoothed place of each curve */
  private v = Float64Array.from(LANES, (l) => l.rest);
  private mix = -1;
  // the past, for Time
  private tape: [Float32Array, Float32Array] | null = null;
  private w = 0;
  private filled = 0;
  private ago = 0;
  private was = 0;
  private fade = 1;
  // memory of each side
  private low = new Float64Array(4);
  private svf = new Float64Array(8);
  private pre = new Float64Array(2);
  private held = new Float64Array(2);
  private tick = 1;

  constructor(sr: number, curves: ArrayLike<number>[]) { this.sr = sr; this.curves = curves.map((c) => Float32Array.from(c)); }

  private read(side: 0 | 1, ago: number): number {
    const t = this.tape![side], n = t.length;
    const d = Math.min(this.filled - 2, Math.max(0, ago));
    if (d <= 0) return t[this.w];
    const i = Math.floor(d), f = d - i;
    const a = t[(this.w - i + n) % n], b = t[(this.w - i - 1 + n) % n];
    return a + (b - a) * f;
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array, at: Float32Array, p: Record<string, number>) {
    const { sr, amt, v, low, svf, pre, held, curves } = this;
    const glide = 1 - Math.exp(-1 / (0.008 * sr)), quick = 1 - Math.exp(-1 / (0.0012 * sr));
    const run = p.run >= 0.5;
    const n = LANES.length;
    const goal: number[] = [], len: number[] = [];
    let idle = true;
    for (let k = 0; k < n; k++) {
      goal[k] = run && p[`on${k + 1}`] >= 0.5 ? p[`amt${k + 1}`] : 0;
      len[k] = LANE_LENGTHS[Math.round(p[`len${k + 1}`])] ?? 4;
      if (goal[k] > 0 || amt[k] > 1e-4) idle = false;
      else amt[k] = 0;
    }
    if (this.mix < 0) this.mix = p.mix;
    if (p.on1 >= 0.5 && !this.tape) this.tape = [new Float32Array(Math.ceil(TIME_REACH * sr) + 4), new Float32Array(Math.ceil(TIME_REACH * sr) + 4)];
    const reach = Math.min(TIME_REACH * sr, len[0] * p.step * sr);
    const keep = 1 - Math.exp((-2 * Math.PI * p.keep) / sr), keeps = p.keep > 20.5;
    const damp = 2 - 1.9 * Math.min(1, Math.max(0, p.res));
    const high = p.cut >= 0.5;

    for (let i = 0; i < outL.length; i++) {
      const xl = inL[i], xr = inR[i];
      if (this.tape) {
        this.w = (this.w + 1) % this.tape[0].length;
        this.tape[0][this.w] = xl;
        this.tape[1][this.w] = xr;
        if (this.filled < this.tape[0].length) this.filled++;
      }
      if (idle) { outL[i] = xl; outR[i] = xr; continue; }
      const pos = at.length > 1 ? at[i] : at[0];
      this.mix += glide * (p.mix - this.mix);
      for (let k = 0; k < n; k++) {
        amt[k] += glide * (goal[k] - amt[k]);
        if (amt[k] < 1e-5) continue;
        const x = (pos / len[k]) % 1;
        const y = valueAt(curves[k], x < 0 ? x + 1 : x, JUMPS[k]);
        // Time must be exact; its jumps are faded below
        v[k] = k ? v[k] + quick * (y - v[k]) : y;
      }
      let l = xl, r = xr;

      if (amt[0] > 1e-5 && this.tape) {
        const ago = (1 - v[0]) * reach;
        if (Math.abs(ago - this.ago) > 20) { this.was = this.ago; this.fade = 0; }
        this.ago = ago;
        let a = this.read(0, ago), b = this.read(1, ago);
        if (this.fade < 1) {
          this.fade = Math.min(1, this.fade + 1 / (0.005 * sr));
          a = this.read(0, this.was) * (1 - this.fade) + a * this.fade;
          b = this.read(1, this.was) * (1 - this.fade) + b * this.fade;
        }
        l += (a - l) * amt[0];
        r += (b - r) * amt[0];
      }

      // what lies under Keep lows goes round everything from here on
      let bl = 0, br = 0;
      if (keeps) {
        low[0] += keep * (l - low[0]); low[1] += keep * (low[0] - low[1]); bl = low[1]; l -= bl;
        low[2] += keep * (r - low[2]); low[3] += keep * (low[2] - low[3]); br = low[3]; r -= br;
      }

      const drive = v[1] * amt[1];
      if (amt[1] > 1e-5) {
        const g = 10 ** (1.8 * drive), back = USUAL / Math.tanh(USUAL * g), b = Math.min(1, drive * 10);
        const ul = l * g, ur = r * g, dl = ul - pre[0], dr = ur - pre[1];
        const yl = Math.abs(dl) > 1e-4 ? (area(ul) - area(pre[0])) / dl : Math.tanh((ul + pre[0]) / 2);
        const yr = Math.abs(dr) > 1e-4 ? (area(ur) - area(pre[1])) / dr : Math.tanh((ur + pre[1]) / 2);
        pre[0] = ul; pre[1] = ur;
        l += (yl * back - l) * b;
        r += (yr * back - r) * b;
      }

      if (amt[2] > 1e-5) {
        const c = v[2] * amt[2], b = Math.min(1, c * 20), q = 2 ** (14 - 10 * c);
        this.tick += 2 ** (-5.5 * c);
        if (this.tick >= 1) { this.tick -= Math.floor(this.tick); held[0] = Math.round(l * q) / q; held[1] = Math.round(r * q) / q; }
        l += (held[0] - l) * b;
        r += (held[1] - r) * b;
      }

      if (amt[3] > 1e-5) {
        const open = 1 - (1 - v[3]) * amt[3], b = Math.min(1, (1 - open) * 25);
        const hz = Math.min(0.45 * sr, high ? 12000 * 600 ** -open : 30 * 667 ** open);
        const g = Math.tan((Math.PI * hz) / sr);
        const a1 = 1 / (1 + g * (g + damp)), a2 = 1 / (1 + g * (g + 1.414));
        for (let side = 0; side < 2; side++) {
          let x = side ? r : l;
          for (let stage = 0; stage < 2; stage++) {
            const o = side * 4 + stage * 2, d = stage ? 1.414 : damp, a = stage ? a2 : a1;
            const v3 = x - svf[o + 1], v1 = a * (svf[o] + g * v3), v2 = svf[o + 1] + g * v1;
            svf[o] = 2 * v1 - svf[o]; svf[o + 1] = 2 * v2 - svf[o + 1];
            x = high ? x - d * v1 - v2 : v2;
          }
          if (side) r += (x - r) * b; else l += (x - l) * b;
        }
      }

      if (amt[4] > 1e-5) {
        const s = 1 + (v[4] - 0.5) * 2 * amt[4], m = (l + r) / 2, d = ((l - r) / 2) * s;
        l = m + d; r = m - d;
      }
      if (amt[5] > 1e-5) {
        const pan = (v[5] - 0.5) * 2 * amt[5];
        l *= pan > 0 ? Math.cos((pan * Math.PI) / 2) : 1;
        r *= pan < 0 ? Math.cos((pan * Math.PI) / 2) : 1;
      }
      l += bl; r += br;
      if (amt[6] > 1e-5) { const g = 1 - amt[6] * (1 - v[6]); l *= g; r *= g; }

      outL[i] = xl + (l - xl) * this.mix;
      outR[i] = xr + (r - xr) * this.mix;
    }
    for (const m of [low, svf]) for (let k = 0; k < m.length; k++) if (Math.abs(m[k]) < 1e-15) m[k] = 0;
  }
}
