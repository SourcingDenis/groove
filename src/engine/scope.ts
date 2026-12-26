import * as Tone from 'tone';
import { gated, kWeighting, powerToLufs } from '../loudness';

/** One reading of the master. `power` is what the ear weighs (BS.1770), `low` everything below 120 Hz. */
export interface ScopeRead { spectrum: Float32Array; power: number; low: number; hz: number; /** the last 8192 samples, the newest at the end */ wave: Float32Array }

/** Listens to the finished mix: a spectrum, and the two powers the loudness reading needs. Hangs beside the output, changes nothing. */
export class Scope {
  private spec: AnalyserNode;
  private taps: { k: AnalyserNode; low: AnalyserNode }[];
  private from: Tone.ToneAudioNode;
  private nodes: AudioNode[];
  private entry: AudioNode[];
  private bins: Float32Array<ArrayBuffer>;
  private wave: Float32Array<ArrayBuffer>;
  private whole: Float32Array<ArrayBuffer>;
  private hz: number;

  constructor(from: Tone.ToneAudioNode) {
    const ctx = from.context;
    this.from = from;
    this.hz = ctx.sampleRate;
    const analyser = (size: number) => { const a = ctx.createAnalyser(); a.fftSize = size; return a; };
    this.spec = analyser(8192);
    this.spec.smoothingTimeConstant = 0.82;
    this.bins = new Float32Array(this.spec.frequencyBinCount);
    this.wave = new Float32Array(4096);
    this.whole = new Float32Array(this.spec.fftSize);
    const split = ctx.createChannelSplitter(2);
    this.nodes = [this.spec, split];
    this.taps = [0, 1].map((ch) => {
      const [shelf, cut] = kWeighting(ctx.sampleRate).map(([b0, b1, b2, a1, a2]) => ctx.createIIRFilter([b0, b1, b2], [1, a1, a2]));
      const lows = [0.5412, 1.3066].map((q) => {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 120;
        f.Q.value = 20 * Math.log10(q);
        return f;
      });
      const [k, low] = [analyser(4096), analyser(4096)];
      split.connect(shelf, ch);
      shelf.connect(cut);
      cut.connect(k);
      split.connect(lows[0], ch);
      lows[0].connect(lows[1]);
      lows[1].connect(low);
      this.nodes.push(shelf, cut, ...lows, k, low);
      return { k, low };
    });
    this.entry = [this.spec, split];
    this.entry.forEach((n) => Tone.connect(from, n));
  }

  read(): ScopeRead {
    this.spec.getFloatFrequencyData(this.bins);
    this.spec.getFloatTimeDomainData(this.whole);
    const power = (a: AnalyserNode) => {
      a.getFloatTimeDomainData(this.wave);
      let p = 0;
      for (const v of this.wave) p += v * v;
      return p / this.wave.length;
    };
    return { spectrum: this.bins, power: this.taps.reduce((s, t) => s + power(t.k), 0), low: this.taps.reduce((s, t) => s + power(t.low), 0), hz: this.hz, wave: this.whole };
  }

  dispose() {
    this.entry.forEach((n) => Tone.disconnect(this.from, n));
    this.nodes.forEach((n) => n.disconnect());
  }
}

export type Verdict = 'boom' | 'thin' | 'hot' | 'fine';
/** How far the lows may stand over the loudness (dB). The styles this app ships sit between -2 and +3. */
export const BOOM = 4.5;
export const THIN = -8;
/** dB the output limiter takes off before it is worth a word */
const HOT = 4;

/** Loudness from readings a tenth of a second apart. */
export class Loudness {
  private tenths: { power: number; low: number }[] = [];
  private blocks: number[] = [];

  add(power: number, low: number) {
    this.tenths.push({ power, low });
    if (this.tenths.length > 30) this.tenths.shift();
    const four = this.tenths.slice(-4);
    if (four.length === 4) this.blocks.push(four.reduce((s, t) => s + t.power, 0) / 4);
    // ten minutes are enough to know a song
    if (this.blocks.length > 6000) this.blocks.shift();
  }
  reset() { this.tenths = []; this.blocks = []; }

  private mean(key: 'power' | 'low') { return this.tenths.reduce((s, t) => s + t[key], 0) / Math.max(1, this.tenths.length); }
  /** the last three seconds */
  get now() { return powerToLufs(this.mean('power')); }
  /** since ▶ */
  get whole() { return gated(this.blocks); }

  /** What stands out in the last three seconds; null until there is enough to go by. `reduction`: what the compressor takes off, in dB. */
  verdict(reduction: number): Verdict | null {
    if (this.tenths.length < 30 || this.now < -45) return null;
    const lows = 10 * Math.log10(this.mean('low') || 1e-12) - this.now;
    if (lows > BOOM) return 'boom';
    if (reduction > HOT) return 'hot';
    return lows < THIN ? 'thin' : 'fine';
  }
}
