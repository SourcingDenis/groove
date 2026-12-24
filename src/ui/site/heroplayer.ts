/**
 * Plays the start page's beat with the app's own sounds: the drums and the picked bass are computed into buffers
 * (engine/drums.ts, engine/tones.ts), so Web Audio alone is enough and Tone.js stays unloaded. A chunk of its own.
 */
import { renderDrum, VARIANTS, velLayer } from '../../engine/drums';
import { renderTone, rootOf, toneLayer, type ToneCfg } from '../../engine/tones';
import type { DrumCfg } from '../../engine/drums';
import { claimSession } from '../../engine/mic';
import { getPreset } from '../../presets';
import { BASS_LINE, BPM, ROWS, type Grid } from '../../lab/firstgrid';

export const STEP = 60 / BPM / 4;
/** seconds written ahead: rides out a busy main thread */
const AHEAD = 0.15;
/** the engine's level for a picked bass (instruments.ts, `struck`) */
const BASS_LEVEL = 0.75;

export class HeroPlayer {
  private out: DynamicsCompressorNode;
  private strips: GainNode[];
  private buffers = new Map<string, AudioBuffer>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private at = 0;
  /** steps since Play */
  private count = 0;
  private next = 0;
  private take = 0;
  private bass: GainNode | null = null;
  private sounding = new Set<AudioBufferSourceNode>();
  /** steps written ahead, for the picture */
  private queue: { step: number; time: number }[] = [];
  private heard = -1;

  /** `grid` is read as it plays: a pad pressed now sounds on this lap. `onStep` may add notes of its own to every step. */
  constructor(private ctx: AudioContext, private grid: () => Grid, private onStep?: (n: number, time: number) => void) {
    claimSession(); // or the iPhone's silent switch mutes it
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -6;
    this.out.ratio.value = 12;
    this.out.attack.value = 0.002;
    this.out.release.value = 0.12;
    this.out.connect(ctx.destination);
    this.strips = ROWS.map((r) => {
      const g = ctx.createGain();
      g.gain.value = 10 ** (r.vol / 20);
      g.connect(this.out);
      return g;
    });
  }

  private buffer(key: string, render: () => Float32Array[]): AudioBuffer {
    let b = this.buffers.get(key);
    if (!b) {
      const sides = render();
      b = this.ctx.createBuffer(sides.length, sides[0].length, this.ctx.sampleRate);
      sides.forEach((x, ch) => b!.copyToChannel(x as Float32Array<ArrayBuffer>, ch));
      this.buffers.set(key, b);
    }
    return b;
  }

  /** One pad, now or at `time`. */
  hit(row: number, step: number, time = this.ctx.currentTime) {
    const { ctx } = this;
    const r = ROWS[row];
    const cfg = getPreset(r.kind, r.preset).config;
    const src = ctx.createBufferSource();
    const gate = ctx.createGain();
    if (r.kind === 'bass') {
      const midi = BASS_LINE[step];
      const root = rootOf(midi);
      src.buffer = this.buffer(`${row}|${root}`, () => renderTone(cfg as ToneCfg, root, toneLayer(r.vel), 1, ctx.sampleRate));
      src.playbackRate.value = 2 ** ((midi - root) / 12);
      gate.gain.value = r.vel * BASS_LEVEL;
      // one string: a new note stops the last, as in the app
      this.bass?.gain.setTargetAtTime(0, time, 0.004);
      this.bass = gate;
    } else {
      const take = this.take++ % VARIANTS;
      src.buffer = this.buffer(`${row}|${take}`, () => [renderDrum(cfg as DrumCfg, 1, velLayer(r.vel), take, ctx.sampleRate)]);
      gate.gain.value = r.vel;
    }
    src.connect(gate).connect(this.strips[row]);
    src.start(time);
    this.sounding.add(src);
    src.onended = () => { this.sounding.delete(src); gate.disconnect(); };
  }

  get playing() { return this.timer !== undefined; }

  play() {
    if (this.playing) return;
    this.at = this.count = 0;
    this.heard = -1;
    this.queue = [];
    this.next = this.ctx.currentTime + 0.06;
    const write = () => {
      const g = this.grid();
      // the page slept: go on from now instead of catching up all at once
      if (this.next < this.ctx.currentTime - STEP) this.next = this.ctx.currentTime + 0.02;
      while (this.next < this.ctx.currentTime + AHEAD) {
        const step = this.at % g[0].length;
        g.forEach((row, i) => { if (row[step]) this.hit(i, step, this.next); });
        this.onStep?.(this.count++, this.next);
        this.queue.push({ step, time: this.next });
        this.at = step + 1;
        this.next += STEP;
      }
    };
    write();
    this.timer = setInterval(write, 30);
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
