/**
 * The clock and the desk under the site's small players: steps written a little ahead into plain Web Audio, a strip per
 * instrument, a limiter, and the step that is heard right now for the picture. Tone.js stays unloaded.
 */
import { claimSession } from '../../engine/mic';

/** seconds written ahead: rides out a busy main thread */
const AHEAD = 0.15;

export abstract class StepPlayer {
  private out: DynamicsCompressorNode;
  protected strips: GainNode[];
  private buffers = new Map<string, AudioBuffer>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private at = 0;
  private next = 0;
  private sounding = new Set<AudioBufferSourceNode>();
  /** steps written ahead, for the picture */
  private queue: { step: number; time: number }[] = [];
  private heard = -1;

  /** `vols`: the strips' levels in dB */
  constructor(protected ctx: AudioContext, vols: number[]) {
    claimSession(); // or the iPhone's silent switch mutes it
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -6;
    this.out.ratio.value = 12;
    this.out.attack.value = 0.002;
    this.out.release.value = 0.12;
    this.out.connect(ctx.destination);
    this.strips = vols.map((vol) => {
      const g = ctx.createGain();
      g.gain.value = 10 ** (vol / 20);
      g.connect(this.out);
      return g;
    });
  }

  /** steps in a lap */
  protected abstract length(): number;
  /** seconds in a step */
  protected abstract stepSeconds(): number;
  /** everything that sounds on this step */
  protected abstract write(step: number, time: number): void;

  protected buffer(key: string, render: () => Float32Array[], rate = this.ctx.sampleRate): AudioBuffer {
    let b = this.buffers.get(key);
    if (!b) {
      const sides = render();
      b = this.ctx.createBuffer(sides.length, sides[0].length, rate);
      sides.forEach((x, ch) => b!.copyToChannel(x as Float32Array<ArrayBuffer>, ch));
      this.buffers.set(key, b);
    }
    return b;
  }

  /** Sounds a buffer on a strip. The gain that comes back can cut it short. */
  protected sound(buffer: AudioBuffer, strip: number, time: number, level: number, rate = 1): GainNode {
    const src = this.ctx.createBufferSource();
    const gate = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    gate.gain.value = level;
    src.connect(gate).connect(this.strips[strip]);
    src.start(time);
    this.sounding.add(src);
    src.onended = () => { this.sounding.delete(src); gate.disconnect(); };
    return gate;
  }

  /** Goes on from `step`: what is already written ahead still sounds. */
  seek(step: number) {
    this.at = step;
    this.queue = [];
  }

  get playing() { return this.timer !== undefined; }

  /** `from`: the step it begins on */
  play(from = 0) {
    if (this.playing) return;
    this.at = from;
    this.heard = -1;
    this.queue = [];
    this.next = this.ctx.currentTime + 0.06;
    const ahead = () => {
      const seconds = this.stepSeconds();
      // the page slept: go on from now instead of catching up all at once
      if (this.next < this.ctx.currentTime - seconds) this.next = this.ctx.currentTime + 0.02;
      while (this.next < this.ctx.currentTime + AHEAD) {
        const step = this.at % this.length();
        this.write(step, this.next);
        this.queue.push({ step, time: this.next });
        this.at = step + 1;
        this.next += seconds;
      }
    };
    ahead();
    this.timer = setInterval(ahead, 30);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.queue = [];
    this.heard = -1;
    for (const s of this.sounding) { try { s.stop(); } catch { /* over already */ } }
  }

  /** The step that is heard right now, -1 before the first. */
  step(): number {
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    while (this.queue.length && this.queue[0].time <= now) this.heard = this.queue.shift()!.step;
    return this.heard;
  }
}
