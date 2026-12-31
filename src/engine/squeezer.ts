import { reduction } from '../squeeze';

export interface SqueezeParams { threshold: number; ratio: number; attack: number; release: number; knee: number; keycut: number; makeup: number; mix: number; ext: number }

/**
 * The clean compressor: both sides together, no delay, and nothing added that was not asked for. The gain is worked out in
 * decibels, so a release takes its time however deep it was. Pure: it runs in an AudioWorklet and in the tests.
 */
export class Squeezer {
  /** the loudest input and the deepest cut of the last call, dB */
  level = -120;
  cut = 0;
  private sr: number;
  private gr = 0;
  private low = new Float64Array(4);
  private makeup = -1;
  private mix = -1;
  constructor(sr: number) { this.sr = sr; }

  /** `keyL`/`keyR`: another track that decides; used when `ext` is on. */
  process(inL: Float32Array, inR: Float32Array, keyL: Float32Array, keyR: Float32Array, outL: Float32Array, outR: Float32Array, p: SqueezeParams) {
    const n = outL.length;
    const { sr, low } = this;
    const [kl, kr] = p.ext >= 0.5 ? [keyL, keyR] : [inL, inR];
    const up = 1 - Math.exp(-1000 / (Math.max(0.1, p.attack) * sr)), down = 1 - Math.exp(-1000 / (Math.max(1, p.release) * sr));
    const pole = 1 - Math.exp((-2 * Math.PI * p.keycut) / sr), filter = p.keycut > 20.5;
    const makeTo = 10 ** (p.makeup / 20);
    const makeFrom = this.makeup < 0 ? makeTo : this.makeup, mixFrom = this.mix < 0 ? p.mix : this.mix;
    // a turned knob arrives over a few blocks
    this.makeup = makeFrom + (makeTo - makeFrom) * (this.makeup < 0 ? 1 : 0.2);
    this.mix = mixFrom + (p.mix - mixFrom) * (this.mix < 0 ? 1 : 0.2);
    let peak = 0, deep = 0;
    let { gr } = this;
    for (let i = 0; i < n; i++) {
      let a = kl[i], b = kr[i];
      if (filter) {
        low[0] += pole * (a - low[0]); a -= low[0];
        low[1] += pole * (a - low[1]); a -= low[1];
        low[2] += pole * (b - low[2]); b -= low[2];
        low[3] += pole * (b - low[3]); b -= low[3];
      }
      const x = Math.max(Math.abs(a), Math.abs(b));
      if (x > peak) peak = x;
      const want = x < 1e-4 ? 0 : reduction(20 * Math.log10(x), p.threshold, p.ratio, p.knee);
      gr += (want - gr) * (want > gr ? up : down);
      if (gr > deep) deep = gr;
      const t = (i + 1) / n;
      const m = mixFrom + (this.mix - mixFrom) * t;
      const g = 1 - m + m * (makeFrom + (this.makeup - makeFrom) * t) * (gr < 1e-6 ? 1 : 10 ** (-gr / 20));
      outL[i] = inL[i] * g;
      outR[i] = inR[i] * g;
    }
    this.gr = gr < 1e-9 ? 0 : gr;
    for (let k = 0; k < 4; k++) if (Math.abs(low[k]) < 1e-15) low[k] = 0;
    this.level = 20 * Math.log10(peak + 1e-6);
    this.cut = deep;
  }
}
