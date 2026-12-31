import { SpaceTank, type SpaceParams } from './spacetank';
import { SPACE_KEYS, SPACE_NODE } from '../space';

/**
 * The audio thread's end of the Space device. No exports, and nothing before the imports, not even a comment: the audio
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
