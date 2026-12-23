/** The landing page's last picture: a beat as a wheel, sixteen steps round and four sounds deep. Geometry, beats and sound; Finale.svelte draws it. */

export const STEPS = 16;
/** seconds of a sixteenth at 120 BPM */
export const STEP = 0.125;
/** from the middle out */
export const SOUNDS = ['kick', 'snare', 'hat', 'bell'] as const;
/** the hole for the button and the outer edge, as parts of the wheel's radius */
export const HOLE = 0.4;

/** The pad under a point `dx`, `dy` px from the middle of a wheel of radius `r`. */
export function padAt(dx: number, dy: number, r: number): { sound: number; step: number } | null {
  const d = Math.hypot(dx, dy) / r;
  if (d < HOLE || d >= 1) return null;
  const turn = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) % 1;
  return { sound: Math.floor(((d - HOLE) / (1 - HOLE)) * SOUNDS.length), step: Math.floor(turn * STEPS) % STEPS };
}

export type Beat = boolean[][];
const beat = (...rows: string[]): Beat => rows.map((r) => [...r].map((c) => c === 'x'));
/** what the wheel plays by itself, one after another, until somebody touches it */
export const BEATS: Beat[] = [
  beat('x...x...x...x...', '....x.......x...', '..x...x...x...x.', 'x.....x...x.....'),
  beat('x...x...x...x.x.', '....x.......x..x', 'x.x.x.x.x.x.x.x.', 'x..x..x...x..x..'),
  beat('x..x..x...x.....', '....x.......x...', 'x.xxx.x.x.xxx.x.', '..x...x..x...x..'),
  beat('x.....x.x.....x.', '....x..x....x...', '..x...x...x...xx', 'x...x..x..x..x.x'),
];

/** the bell's note on each step: A minor pentatonic, so any pads sound together */
const NOTES = [0, 7, 3, 10, 12, 5, 15, 7, 0, 10, 3, 12, 7, 15, 5, 10];

/** Four small synthesised sounds. Made from a tap, because a browser lets a page sound only after one. */
export class Kit {
  readonly ctx = new AudioContext();
  private out: GainNode;
  private noise: AudioBuffer;
  constructor() {
    this.out = new GainNode(this.ctx, { gain: 0.5 });
    this.out.connect(new DynamicsCompressorNode(this.ctx)).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.3, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  mute(off: boolean) { this.out.gain.setTargetAtTime(off ? 0 : 0.5, this.ctx.currentTime, 0.01); }
  private fade(at: number, level: number, length: number) {
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    g.connect(this.out);
    return g;
  }
  private tone(at: number, type: OscillatorType, from: number, to: number, level: number, length: number) {
    const o = new OscillatorNode(this.ctx, { type, frequency: from });
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + 0.09);
    o.connect(this.fade(at, level, length));
    o.start(at);
    o.stop(at + length);
  }
  private hiss(at: number, above: number, level: number, length: number) {
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.noise });
    s.connect(new BiquadFilterNode(this.ctx, { type: 'highpass', frequency: above })).connect(this.fade(at, level, length));
    s.start(at);
    s.stop(at + length);
  }
  play(sound: number, step: number, when = 0) {
    const at = Math.max(when, this.ctx.currentTime);
    if (sound === 0) this.tone(at, 'sine', 160, 46, 1, 0.32);
    else if (sound === 1) { this.hiss(at, 1400, 0.45, 0.18); this.tone(at, 'triangle', 220, 160, 0.4, 0.1); }
    else if (sound === 2) this.hiss(at, 7500, 0.22, 0.05);
    else {
      const f = 440 * 2 ** (NOTES[step] / 12);
      this.tone(at, 'sine', f, f, 0.26, 0.5);
      this.tone(at, 'sine', f * 2.76, f * 2.76, 0.07, 0.16);
    }
  }
}
