import * as Tone from 'tone';
import { DELAY_TIMES, FILTER_TYPES } from '../devices';
import type { Device } from '../model';

/** One effect in the audio graph. Bypass is a cross-fade, so switching it never clicks and the effect keeps running. */
export interface BuiltDevice {
  input: Tone.ToneAudioNode;
  output: Tone.ToneAudioNode;
  apply(params: Record<string, number>, at?: number): void;
  setOn(on: boolean): void;
  dispose(): void;
  /** resolves once a convolution reverb has built its impulse response */
  ready?: Promise<unknown>;
}

const RAMP = 0.02;

interface Core {
  /** where the wet path starts and ends */
  head: Tone.ToneAudioNode;
  tail: Tone.ToneAudioNode;
  apply(p: Record<string, number>, at?: number): void;
  nodes: Tone.ToneAudioNode[];
  ready?: Promise<unknown>;
}

function core(d: Device): Core {
  switch (d.kind) {
    case 'eq': {
      const fx = new Tone.EQ3();
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.low.rampTo(p.low, RAMP, at);
          fx.mid.rampTo(p.mid, RAMP, at);
          fx.high.rampTo(p.high, RAMP, at);
          fx.lowFrequency.value = p.lowFreq;
          fx.highFrequency.value = p.highFreq;
        },
      };
    }
    case 'comp': {
      const fx = new Tone.Compressor();
      const makeup = new Tone.Gain(1);
      fx.connect(makeup);
      return {
        head: fx, tail: makeup, nodes: [fx, makeup],
        apply: (p, at) => {
          fx.threshold.rampTo(p.threshold, RAMP, at);
          fx.ratio.value = p.ratio;
          fx.attack.value = p.attack / 1000;
          fx.release.value = p.release / 1000;
          makeup.gain.rampTo(Tone.dbToGain(p.makeup), RAMP, at);
        },
      };
    }
    case 'filter': {
      const fx = new Tone.Filter(2000, 'lowpass');
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.type = FILTER_TYPES[Math.round(p.type)] ?? 'lowpass';
          fx.frequency.rampTo(p.cutoff, RAMP, at);
          fx.Q.rampTo(p.q, RAMP, at);
        },
      };
    }
    case 'sat': {
      const fx = new Tone.Distortion({ distortion: 0.4, oversample: '2x', wet: 1 });
      const out = new Tone.Gain(1);
      fx.connect(out);
      return {
        head: fx, tail: out, nodes: [fx, out],
        apply: (p, at) => {
          fx.distortion = p.drive;
          fx.wet.rampTo(p.mix, RAMP, at);
          out.gain.rampTo(Tone.dbToGain(p.out), RAMP, at);
        },
      };
    }
    case 'delay': {
      // dry + a feedback loop with a low-pass and a high-pass in it: each repeat is darker and thinner than the last
      const head = new Tone.Gain(1);
      const tail = new Tone.Gain(1);
      const dry = new Tone.Gain(0.65);
      const delay = new Tone.Delay({ delayTime: 0.375, maxDelay: 6 });
      const lp = new Tone.Filter({ frequency: 18000, type: 'lowpass', Q: 0.5 });
      const hp = new Tone.Filter({ frequency: 20, type: 'highpass', Q: 0.5 });
      const fb = new Tone.Gain(0.4);
      const wet = new Tone.Gain(0.35);
      // a resonant band in the loop: it is applied again on every repeat, so the colour builds up as the echoes go
      const peak = new Tone.Filter({ frequency: 1200, type: 'peaking', Q: 1.5, gain: 0 });
      const sweep = new Tone.LFO({ frequency: 0.2, min: 1200, max: 1200 }).connect(peak.frequency).start();
      head.connect(dry);
      dry.connect(tail);
      head.connect(delay);
      delay.chain(lp, hp, peak, fb);
      fb.connect(delay);
      peak.connect(wet); // tapped after the filters: even the first repeat is already darker and coloured
      wet.connect(tail);
      return {
        head, tail, nodes: [head, tail, dry, delay, lp, hp, peak, sweep, fb, wet],
        apply: (p, at) => {
          delay.delayTime.value = Tone.Time(DELAY_TIMES[Math.round(p.time)] ?? '8n.').toSeconds();
          fb.gain.rampTo(p.feedback, RAMP, at);
          // the loop gain at the colour is feedback × focus: keep it under 1 or the echoes would run away
          const room = p.feedback > 0 ? 20 * Math.log10(0.95 / p.feedback) : 12;
          peak.gain.rampTo(Math.max(0, Math.min(p.focus, room)), RAMP, at);
          const oct = p.drift ?? 0;
          sweep.min = Math.max(40, p.color / Math.pow(2, oct));
          sweep.max = Math.min(18000, p.color * Math.pow(2, oct));
          lp.frequency.rampTo(p.damp, RAMP, at);
          hp.frequency.rampTo(p.thin, RAMP, at);
          dry.gain.rampTo(1 - p.mix, RAMP, at);
          wet.gain.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'reverb': {
      // dry + a wet path that is shaped like a send EQ: pre-delay, low cut, high damp and one broad band to lift or dip
      const head = new Tone.Gain(1);
      const mixer = new Tone.CrossFade(0.3); // 0 = dry (a), 1 = wet (b): the same equal-power law Tone's own effects use
      const pre = new Tone.Delay({ delayTime: 0.01, maxDelay: 0.5 });
      const fx = new Tone.Reverb({ decay: 2.5, preDelay: 0.01, wet: 1 });
      const hp = new Tone.Filter({ frequency: 20, type: 'highpass', Q: 0.5 });
      const lp = new Tone.Filter({ frequency: 18000, type: 'lowpass', Q: 0.5 });
      const band = new Tone.Filter({ frequency: 1000, type: 'peaking', Q: 0.8, gain: 0 });
      head.connect(mixer.a);
      head.chain(pre, fx, hp, lp, band, mixer.b);
      let decay = 2.5;
      return {
        head, tail: mixer, nodes: [head, mixer, pre, fx, hp, lp, band], ready: fx.ready,
        apply: (p, at) => {
          // a new decay rebuilds the impulse response: only do it when it really changed
          if (Math.abs(p.decay - decay) > 0.04) { decay = p.decay; fx.decay = p.decay; }
          pre.delayTime.rampTo(p.predelay, RAMP, at);
          hp.frequency.rampTo(p.lowcut, RAMP, at);
          lp.frequency.rampTo(p.highcut, RAMP, at);
          band.frequency.rampTo(p.bloom, RAMP, at);
          band.gain.rampTo(p.bloomAmt, RAMP, at);
          mixer.fade.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'chorus': {
      const fx = new Tone.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.5, wet: 0.5 }).start();
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.frequency.value = p.rate;
          fx.depth = p.depth;
          fx.wet.rampTo(p.mix, RAMP, at);
        },
      };
    }
  }
}

export function buildDevice(d: Device): BuiltDevice {
  const c = core(d);
  const input = new Tone.Gain(1);
  const fade = new Tone.CrossFade(d.on ? 1 : 0); // 0 = dry (a), 1 = effect (b)
  input.connect(fade.a);
  input.connect(c.head);
  c.tail.connect(fade.b);
  c.apply(d.params);
  return {
    input,
    output: fade,
    apply: c.apply,
    setOn: (on) => fade.fade.rampTo(on ? 1 : 0, RAMP),
    ready: c.ready,
    dispose() {
      [input, fade, ...c.nodes].forEach((n) => n.dispose());
    },
  };
}
