import * as Tone from 'tone';
import { barrier } from './barrier';

/** What the two sides of `from` do not share, as a stereo signal (L - R on the left, R - L on the right) at `level`. */
export function sideOf(from: Tone.Gain, level: number) {
  // a mono sound must reach both sides of the split, or its difference would not be zero
  const both = new Tone.Gain(1);
  both.channelCount = 2;
  both.channelCountMode = 'explicit';
  from.connect(both);
  const split = new Tone.Split(2);
  const output = new Tone.Merge(2);
  both.connect(split);
  const gains = [0, 1].flatMap((ch) => [0, 1].map((to) => {
    const g = new Tone.Gain(ch === to ? level : -level);
    split.connect(g, ch, 0);
    g.connect(output, 0, to);
    return g;
  }));
  return { output, nodes: [both, split, output, ...gains] as Tone.ToneAudioNode[] };
}

/**
 * A mixer strip that keeps stereo. Tone.Channel folds its input to mono before panning, which threw away the
 * width of every device and sound on the track. Here that same mono path carries the middle, and the difference
 * between the sides is added beside it: a mono sound comes out exactly as before at every pan position, and
 * a wide one closes towards the side it is panned to.
 */
export class Strip {
  readonly input: Tone.Gain;
  readonly output: Tone.ToneAudioNode;
  private level: Tone.Volume;
  readonly pan: Tone.Signal<'audioRange'>;
  private nodes: Tone.ToneAudioNode[];

  constructor() {
    this.input = new Tone.Gain(1);
    this.level = new Tone.Volume(0);
    this.output = barrier();
    this.level.connect(this.output);
    this.pan = new Tone.Signal({ value: 0, units: 'audioRange' });
    const mid = new Tone.Panner({ pan: 0, channelCount: 1 });
    const side = new Tone.Panner({ pan: 0, channelCount: 2 });
    this.pan.fan(mid.pan, side.pan);
    // half the difference, at the level the mono panner gives each side in the centre (-3 dB)
    const diff = sideOf(this.input, Math.SQRT1_2 / 2);
    this.input.connect(mid);
    diff.output.connect(side);
    mid.connect(this.level);
    side.connect(this.level);
    this.nodes = [this.input, this.level, this.output, this.pan, mid, side, ...diff.nodes];
  }

  get volume() { return this.level.volume; }

  dispose() { this.nodes.forEach((n) => n.dispose()); }
}
