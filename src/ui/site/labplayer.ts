/**
 * Plays the sound made on the start page. The maths is the app's (engine/synth.ts) and the nodes follow `rich` in
 * engine/instruments.ts, only without what this patch leaves off, so it sounds here as it will there. Plain Web Audio.
 */
import { cutoffs, foldAt, foldDrive, foldMix, harmonics, synthSpec, travelOf, unisonVoices, type SynthSpec, type Wave } from '../../engine/synth';
import { PHRASE, PHRASE_VEL, soundPatch, type FirstSound } from '../../lab/firstsound';
import type { Grid } from '../../lab/firstgrid';
import { HeroPlayer, STEP } from './heroplayer';

/** the lead track of a new project */
const VOLUME = 10 ** (-12 / 20);
const ECHO = 0.15;

interface Note { end: number; rewave(s: SynthSpec): void; release(t: number): void }

export class LabPlayer {
  private beat: HeroPlayer;
  private out: GainNode;
  private shaper: WaveShaperNode;
  private fold: Float32Array<ArrayBuffer>;
  private scope: AnalyserNode;
  private trace: Float32Array<ArrayBuffer>;
  private notes: Note[] = [];
  private held: Note | null = null;
  private count = 0;
  /** when notes start, for the picture */
  private starts: number[] = [];
  private waves = new Map<string, PeriodicWave>();

  constructor(private ctx: AudioContext, grid: () => Grid, private sound: () => FirstSound) {
    this.beat = new HeroPlayer(ctx, grid, (n, time) => {
      for (const [step, midi, len] of PHRASE) if (n % 16 === step) this.note(time, midi, PHRASE_VEL).release(time + len * STEP * 0.95);
    });
    const s = this.spec();
    this.out = ctx.createGain();
    this.shaper = ctx.createWaveShaper();
    const pre = 1 + s.drive * 4;
    this.shaper.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * pre * 1.4) / Math.tanh(pre * 0.7) * 0.5 * s.post);
    this.shaper.oversample = '2x';
    this.fold = Float32Array.from({ length: 4097 }, (_, i) => foldAt(i / 2048 - 1));
    this.scope = ctx.createAnalyser();
    this.scope.fftSize = 2048;
    this.trace = new Float32Array(this.scope.fftSize);
    const volume = ctx.createGain();
    volume.gain.value = VOLUME;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -6;
    limit.ratio.value = 12;
    this.out.connect(this.shaper).connect(volume).connect(limit).connect(ctx.destination);
    this.shaper.connect(this.scope);
    // a dotted eighth, as the app's shared delay
    const [send, late, again, dull] = [ctx.createGain(), ctx.createDelay(1), ctx.createGain(), ctx.createBiquadFilter()];
    send.gain.value = ECHO;
    late.delayTime.value = STEP * 3;
    again.gain.value = 0.35;
    dull.frequency.value = 3000;
    volume.connect(send).connect(late).connect(dull).connect(limit);
    dull.connect(again).connect(late);
  }

  private spec() { return synthSpec(soundPatch(this.sound())); }

  private wave(w: Wave, phase: number): PeriodicWave {
    const key = `${w}${phase}`;
    let made = this.waves.get(key);
    if (!made) {
      const { real, imag } = harmonics(w, (phase * 0.618) % 1);
      made = this.ctx.createPeriodicWave(real, imag, { disableNormalization: true });
      // a wave being drawn is another one at every move
      if (this.waves.size > 60) this.waves.clear();
      this.waves.set(key, made);
    }
    return made;
  }

  private note(time: number, midi: number, vel: number): Note {
    const { ctx } = this;
    const s = this.spec();
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    const count = this.count++;
    const vca = ctx.createGain();
    vca.connect(this.out);
    vca.gain.setValueAtTime(0, time);
    vca.gain.linearRampToValueAtTime(vel, time + s.attack);
    vca.gain.setTargetAtTime(vel * s.sustain, time + s.attack, s.decay / 3);
    const cut = cutoffs(s, midi, vel, 60);
    const lp = [0.6, s.Q].map((q) => {
      const f = ctx.createBiquadFilter();
      f.type = s.ftype;
      f.Q.value = 20 * Math.log10(q);
      f.frequency.setValueAtTime(cut.low, time);
      f.frequency.linearRampToValueAtTime(cut.high, time + s.attack);
      f.frequency.setTargetAtTime(cut.low + (cut.high - cut.low) * 0.12, time + s.attack, s.fdecay / 3);
      return f;
    });
    lp[0].connect(lp[1]).connect(vca);

    let entry: AudioNode = lp[0];
    if (s.fold > 0) {
      const [into, pre, back, wet, dry] = Array.from({ length: 5 }, () => ctx.createGain());
      const ws = ctx.createWaveShaper();
      ws.curve = this.fold;
      ws.oversample = '2x';
      pre.gain.setValueAtTime(foldDrive(s.fold * (0.4 + 0.6 * vel)) / s.level, time);
      pre.gain.setTargetAtTime(foldDrive(s.fold * 0.35) / s.level, time, s.decay / 1.5);
      back.gain.value = s.level;
      wet.gain.value = foldMix(s.fold);
      dry.gain.value = 1 - foldMix(s.fold);
      into.connect(pre).connect(ws).connect(back).connect(wet).connect(entry);
      into.connect(dry).connect(entry);
      entry = into;
    }

    const sources: OscillatorNode[] = [];
    let fm: GainNode | null = null;
    if (s.fm > 0) {
      const o = ctx.createOscillator();
      fm = ctx.createGain();
      o.frequency.value = f0 * s.ratio;
      const deep = 3.2 * s.fm * s.fm * f0 * s.ratio;
      fm.gain.setValueAtTime(deep * (0.35 + 0.65 * vel), time);
      fm.gain.setTargetAtTime(deep * 0.25, time, s.decay / 1.5);
      o.connect(fm);
      sources.push(o);
    }
    const own: { o: OscillatorNode; phase: number }[] = [];
    const stack = (of: 'wave' | 'table', to: AudioNode) => {
      const merge = ctx.createChannelMerger(2);
      merge.connect(to);
      unisonVoices(s.unison, s.detune, s.width).forEach((u, i) => {
        const phase = (i + count) % 7;
        const o = ctx.createOscillator();
        o.setPeriodicWave(this.wave(s[of], phase));
        o.frequency.value = f0;
        o.detune.value = u.cents;
        fm?.connect(o.frequency);
        const at = ((u.pan + 1) * Math.PI) / 4;
        [Math.cos(at), Math.sin(at)].forEach((side, ch) => {
          const g = ctx.createGain();
          g.gain.value = u.gain * s.level * Math.SQRT2 * side;
          o.connect(g).connect(merge, 0, ch);
        });
        sources.push(o);
        if (of === 'wave') own.push({ o, phase });
      });
    };
    if (s.morph > 0) {
      const way = travelOf(s, vel);
      ([['wave', 1 - way.from, 1 - way.to], ['table', way.from, way.to]] as const).forEach(([of, a, b]) => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(a, time);
        g.gain.setTargetAtTime(b, time, s.decay / 2);
        g.connect(entry);
        stack(of, g);
      });
    } else stack('wave', entry);
    sources.forEach((o) => o.start(time));
    sources[0].onended = () => vca.disconnect();

    const note: Note = {
      end: Infinity,
      rewave: (next) => own.forEach(({ o, phase }) => o.setPeriodicWave(this.wave(next.wave, phase))),
      release: (t) => {
        if (note.end < Infinity) return;
        const at = Math.max(t, time + s.attack);
        // the level the envelope has by then: Firefox cannot hold a curve where it is
        const v = vel * (s.sustain + (1 - s.sustain) * Math.exp(-(at - time - s.attack) / (s.decay / 3)));
        vca.gain.cancelScheduledValues(at);
        vca.gain.setValueAtTime(v, at);
        vca.gain.setTargetAtTime(0, at, s.release / 5);
        note.end = at + s.release * 1.6;
        sources.forEach((o) => o.stop(note.end));
      },
    };
    this.notes = [...this.notes.filter((n) => n.end > ctx.currentTime), note];
    this.starts.push(time);
    return note;
  }

  /** The wave changed: what sounds follows it. */
  rewave() { const s = this.spec(); this.notes.forEach((n) => n.rewave(s)); }

  /** A note for as long as the finger is down; struck again, it takes what a note takes only at its start. */
  hold() {
    this.lift();
    this.held = this.note(this.ctx.currentTime + 0.005, 57, 0.8);
  }
  lift() {
    this.held?.release(this.ctx.currentTime);
    this.held = null;
  }
  /** A short one, after a press that came before the browser let anything sound. */
  tap() { this.note(this.ctx.currentTime + 0.01, 57, 0.8).release(this.ctx.currentTime + 0.5); }

  play() { this.beat.play(); }
  stop() {
    this.beat.stop();
    this.lift();
    const now = this.ctx.currentTime;
    // written ahead or ringing: gone at once
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, 0.02);
    this.out.gain.setValueAtTime(1, now + 0.35);
  }

  /** Seconds since the last note began, for the picture. */
  since(): number {
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    while (this.starts.length > 1 && this.starts[1] <= now) this.starts.shift();
    return this.starts.length && this.starts[0] <= now ? now - this.starts[0] : Infinity;
  }
  /** What is heard right now. */
  live(): Float32Array {
    this.scope.getFloatTimeDomainData(this.trace);
    return this.trace;
  }
}
