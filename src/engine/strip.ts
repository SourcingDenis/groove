import * as Tone from 'tone';

/**
 * A mixer strip that keeps stereo. Tone.Channel folds its input to mono before panning, which threw away the
 * width of every device and sound on the track. Here that same mono path carries the middle, and the difference
 * between the sides is added beside it: a mono sound comes out exactly as before at every pan position, and
 * a wide one closes towards the side it is panned to.
 */
export class Strip {
  readonly input: Tone.Gain;
  readonly output: Tone.Volume;
  readonly pan: Tone.Signal<'audioRange'>;
  private nodes: Tone.ToneAudioNode[];

  constructor() {
    this.input = new Tone.Gain(1);
    // a mono sound must reach both sides of the split below, or its difference would not be zero
    this.input.channelCount = 2;
    this.input.channelCountMode = 'explicit';
    this.output = new Tone.Volume(0);
    this.pan = new Tone.Signal({ value: 0, units: 'audioRange' });
    const mid = new Tone.Panner({ pan: 0, channelCount: 1 });
    const side = new Tone.Panner({ pan: 0, channelCount: 2 });
    this.pan.fan(mid.pan, side.pan);
    const split = new Tone.Split(2);
    const merge = new Tone.Merge(2);
    // half the difference, at the level the mono panner gives each side in the centre (-3 dB)
    const level = Math.SQRT1_2 / 2;
    const gains = [0, 1].flatMap((from) => [0, 1].map((to) => {
      const g = new Tone.Gain(from === to ? level : -level);
      split.connect(g, from, 0);
      g.connect(merge, 0, to);
      return g;
    }));
    this.input.fan(mid, split);
    merge.connect(side);
    mid.connect(this.output);
    side.connect(this.output);
    this.nodes = [this.input, this.output, this.pan, mid, side, split, merge, ...gains];
  }

  get volume() { return this.output.volume; }

  dispose() { this.nodes.forEach((n) => n.dispose()); }
}
