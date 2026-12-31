import { SpaceTank, type SpaceParams } from './spacetank';
import { SPACE_KEYS, SPACE_NODE } from '../space';
import { SQUEEZE_KEYS } from '../squeeze';
import { Squeezer, type SqueezeParams } from './squeezer';
import { SHAPER_KEYS, ShaperBox } from './shaperbox';
import { BandWatch, WATCH_KEYS, type WatchParams } from './bandwatch';

/**
 * What effects run on the audio thread: Space, the clean compressor, Shaper and the ear of a dynamic EQ band. One file, because the audio library loads
 * no more than one into a context. No exports, and nothing before the imports, not even a comment: the audio
 * library cuts them off the top and wraps the rest in a function.
 */
declare const sampleRate: number;
declare const registerProcessor: (name: string, ctor: unknown) => void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

class SpaceProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return SPACE_KEYS.map((name) => ({ name, defaultValue: 0, minValue: -1e6, maxValue: 1e6, automationRate: 'k-rate' }));
  }
  private tank = new SpaceTank(sampleRate);
  private p = {} as Record<string, number>;
  private none = new Float32Array(128);
  private alive = true;
  constructor() {
    super();
    this.port.onmessage = () => { this.alive = false; };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const [l, r] = outputs[0];
    if (this.none.length !== l.length) this.none = new Float32Array(l.length);
    for (const k of SPACE_KEYS) this.p[k] = params[k][0];
    const a = inputs[0]?.[0] ?? this.none;
    this.tank.process(a, inputs[0]?.[1] ?? a, l, r ?? l, this.p as unknown as SpaceParams);
    return this.alive;
  }
}
registerProcessor(SPACE_NODE, SpaceProcessor);

class WatchProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return WATCH_KEYS.map((name) => ({ name, defaultValue: 0, minValue: -1e6, maxValue: 1e6, automationRate: 'k-rate' }));
  }
  private ear = new BandWatch(sampleRate);
  private p = {} as Record<string, number>;
  private none = new Float32Array(128);
  private alive = true;
  /** somebody looks at the picture */
  private seen = false;
  private wait = 0;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data === 'end') this.alive = false;
      else this.seen = e.data === 'look';
    };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const out = outputs[0][0];
    if (this.none.length !== out.length) this.none = new Float32Array(out.length);
    for (const k of WATCH_KEYS) this.p[k] = params[k][0];
    const a = inputs[0]?.[0] ?? this.none;
    this.ear.process(a, inputs[0]?.[1] ?? a, out, this.p as unknown as WatchParams);
    if (this.seen && (this.wait -= out.length) <= 0) {
      this.wait = sampleRate / 40;
      this.port.postMessage([this.ear.level, this.ear.gain]);
    }
    return this.alive;
  }
}
registerProcessor('groove-watch', WatchProcessor);

/** First input: the sound; second: another track to listen to. */
class SqueezeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [...SQUEEZE_KEYS, 'ext'].map((name) => ({ name, defaultValue: 0, minValue: -1e6, maxValue: 1e6, automationRate: 'k-rate' }));
  }
  private box = new Squeezer(sampleRate);
  private p = {} as Record<string, number>;
  private none = new Float32Array(128);
  private alive = true;
  private seen = false;
  private wait = 0;
  private level = -120;
  private cut = 0;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data === 'end') this.alive = false;
      else this.seen = e.data === 'look';
    };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const [l, r] = outputs[0];
    if (this.none.length !== l.length) this.none = new Float32Array(l.length);
    for (const k in params) this.p[k] = params[k][0];
    const a = inputs[0]?.[0] ?? this.none, b = inputs[1]?.[0] ?? this.none;
    this.box.process(a, inputs[0]?.[1] ?? a, b, inputs[1]?.[1] ?? b, l, r ?? l, this.p as unknown as SqueezeParams);
    if (this.seen) {
      this.level = Math.max(this.level, this.box.level);
      this.cut = Math.max(this.cut, this.box.cut);
      if ((this.wait -= l.length) <= 0) {
        this.wait = sampleRate / 50;
        this.port.postMessage([this.level, this.cut]);
        this.level = -120;
        this.cut = 0;
      }
    }
    return this.alive;
  }
}
registerProcessor('groove-squeeze', SqueezeProcessor);

class ShaperProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const range = { defaultValue: 0, minValue: -1e6, maxValue: 1e6 };
    return [{ name: 'at', ...range, automationRate: 'a-rate' }, ...SHAPER_KEYS.map((name) => ({ name, ...range, automationRate: 'k-rate' }))];
  }
  private box: ShaperBox;
  private p = {} as Record<string, number>;
  private none = new Float32Array(128);
  private alive = true;
  private seen = false;
  private wait = 0;
  private peak = 0;
  constructor(o: { processorOptions: { curves: number[][] } }) {
    super();
    this.box = new ShaperBox(sampleRate, o.processorOptions.curves);
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data === 'end') this.alive = false;
      else if (Array.isArray(e.data)) this.box.curves = (e.data as number[][]).map((c) => Float32Array.from(c));
      else this.seen = e.data === 'look';
    };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const [l, r] = outputs[0];
    if (this.none.length !== l.length) this.none = new Float32Array(l.length);
    for (const k of SHAPER_KEYS) this.p[k] = params[k][0];
    const a = inputs[0]?.[0] ?? this.none;
    this.box.process(a, inputs[0]?.[1] ?? a, l, r ?? l, params.at, this.p);
    if (this.seen) {
      for (let i = 0; i < l.length; i++) this.peak = Math.max(this.peak, Math.abs(l[i]), Math.abs((r ?? l)[i]));
      if ((this.wait -= l.length) <= 0) {
        this.wait = sampleRate / 100;
        this.port.postMessage(this.p.run >= 0.5 ? [params.at[0], this.peak] : null);
        this.peak = 0;
      }
    }
    return this.alive;
  }
}
registerProcessor('groove-shaper', ShaperProcessor);
