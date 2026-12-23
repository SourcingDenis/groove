import * as Tone from 'tone';
import { CLIP_RANGE, softClipCurve, tapeCurve } from '../mixer';
import { roomImpulse } from './room';
import { sideOf } from './strip';

const FADE = 0.03;
const ROOM_SECONDS = 2.2;
/** Below this the mix is folded to mono: lows on both sides at once hit harder and survive a club's or a phone's one speaker. */
const MONO_BELOW = 130;
/** Evens the glue path out against the plain one, so that the switch compares sound and not loudness. */
const GLUE_TRIM = 0.76;

/**
 * The master bus: compressor -> soft clipper -> limiter, or with `glue` on, mono lows -> a slower and gentler
 * compressor -> tape saturation -> a little air -> the same clipper and limiter. The plain path is what every
 * project had before the switch existed and must stay as it is.
 */
export class MasterBus {
  readonly input = new Tone.Gain(1);
  readonly output = new Tone.Limiter(-1);
  private plain: Tone.Gain;
  private glued: Tone.Gain;
  private comp: Tone.Compressor;
  private glueComp: Tone.Compressor;
  private nodes: Tone.ToneAudioNode[];

  constructor(private glue: boolean) {
    // peaks above about -6 dBFS are rounded off instead of slamming the limiter. The shaper's curve covers
    // ±CLIP_RANGE, so the signal is scaled down into it first.
    const clipper = new Tone.WaveShaper(softClipCurve()).connect(this.output);
    clipper.oversample = '2x';
    const clipIn = new Tone.Gain(1 / CLIP_RANGE).connect(clipper);

    this.plain = new Tone.Gain(glue ? 0 : 1).connect(clipIn);
    this.comp = new Tone.Compressor({ threshold: -14, ratio: 3, attack: 0.01, release: 0.2 });
    this.input.connect(this.comp);
    this.comp.connect(this.plain);

    const mid = new Tone.Gain(1);
    mid.channelCount = 1;
    mid.channelCountMode = 'explicit';
    const side = sideOf(this.input, 0.5);
    const sideHp = new Tone.Filter({ frequency: MONO_BELOW, type: 'highpass', Q: 0.7 });
    this.glueComp = new Tone.Compressor({ threshold: -18, ratio: 2, knee: 12, attack: 0.03, release: 0.16 });
    this.input.connect(mid);
    side.output.connect(sideHp);
    const tapeIn = new Tone.Gain(1 / CLIP_RANGE);
    const tape = new Tone.WaveShaper(tapeCurve());
    tape.oversample = '2x';
    const air = new Tone.Filter({ frequency: 8000, type: 'highshelf', gain: 1.5 });
    // the saturation is lopsided, which leaves a small offset
    const dc = new Tone.Filter({ frequency: 18, type: 'highpass', Q: 0.5 });
    this.glued = new Tone.Gain(glue ? GLUE_TRIM : 0).connect(clipIn);
    mid.connect(this.glueComp);
    sideHp.connect(this.glueComp);
    this.glueComp.chain(tapeIn, tape, dc, air, this.glued);

    this.nodes = [this.input, this.output, clipper, clipIn, this.plain, this.comp, mid, ...side.nodes, sideHp, this.glueComp, tapeIn, tape, dc, air, this.glued];
  }

  setGlue(on: boolean) {
    if (on === this.glue) return;
    this.glue = on;
    this.plain.gain.rampTo(on ? 0 : 1, FADE);
    this.glued.gain.rampTo(on ? GLUE_TRIM : 0, FADE);
  }

  get reduction(): number { return (this.glue ? this.glueComp : this.comp).reduction; }

  dispose() { this.nodes.forEach((n) => n.dispose()); }
}

/**
 * The shared reverb (send B): the plain fading noise, or the glue's room. The room is built when it is first wanted:
 * a second convolution is not something an old project should pay for.
 */
export class SendReverb {
  readonly input = new Tone.Gain(1);
  readonly output = new Tone.Gain(1);
  private plain = new Tone.Reverb({ decay: 2.5, preDelay: 0.01, wet: 1 });
  private toPlain: Tone.Gain;
  private toRoom: Tone.Gain;
  private room: Tone.Convolver | null = null;
  readonly ready: Promise<unknown>;

  constructor(private glue: boolean) {
    this.toPlain = new Tone.Gain(glue ? 0 : 1);
    this.toRoom = new Tone.Gain(glue ? 1 : 0);
    this.input.chain(this.toPlain, this.plain, this.output);
    this.input.connect(this.toRoom);
    if (glue) this.build();
    this.ready = this.plain.ready;
  }

  private build() {
    if (this.room) return;
    const ctx = this.input.context;
    const sides = roomImpulse(ctx.sampleRate, ROOM_SECONDS);
    const buf = ctx.createBuffer(2, sides[0].length, ctx.sampleRate);
    sides.forEach((x, ch) => buf.copyToChannel(x, ch));
    this.room = new Tone.Convolver({ url: new Tone.ToneAudioBuffer(buf), normalize: true });
    this.toRoom.chain(this.room, this.output);
  }

  /** Only what goes in is switched, so a tail that is ringing rings out. */
  setGlue(on: boolean) {
    if (on === this.glue) return;
    this.glue = on;
    if (on) this.build();
    this.toPlain.gain.rampTo(on ? 0 : 1, FADE);
    this.toRoom.gain.rampTo(on ? 1 : 0, FADE);
  }

  dispose() { [this.input, this.output, this.plain, this.toPlain, this.toRoom, this.room].forEach((n) => n?.dispose()); }
}
