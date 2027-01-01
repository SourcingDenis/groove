import { isLoop, isPitched, makeTexture, textureRoot, type TextureId } from './textures';
import { sliceAt } from '../slices';
import * as Tone from 'tone';
import { defaultParams, NO_ROOT, type SoundParams, type TrackKind } from '../model';
import { acidState, renderAcid, SNAP, type AcidSpec, type AcidState } from './acid';
import { isTone, renderTone, ROOT_STEP, rootOf, TONE_LAYERS, toneLayer, type ToneCfg } from './tones';
import { renderDrum, takesOf, VEL_LAYERS, velLayer, type DrumCfg } from './drums';
import { loopReady, soundStart } from '../lab/root';
import { cutoffs, envAt, harmonics, synthSpec, unisonVoices, type Env, type SynthCfg, type SynthSpec, foldAt, foldDrive, foldMix, lfoReach, travelOf, type Wave } from './synth';
import { getPreset, type VoiceConfig, type BassCfg, type BellCfg, type ChordCfg, type KickCfg, type LeadCfg, type NoiseCfg } from '../presets';

/** How one hit differs from a plain trigger. */
export interface HitOpts {
  /** which of the track's sounds plays the hit, where it has several (bank.ts) */
  timbre?: string;
  /** sound for this hit only (step locks, accent); defaults to the track's macros */
  params?: SoundParams;
  /** glide from the held note instead of a new attack (mono voices) */
  slide?: boolean;
  /** keep the note sounding: the next step slides into it */
  hold?: boolean;
  /** seconds the note sounds before its release (notes longer than a step); unset = one step */
  gate?: number;
}

export interface Voice {
  node: Tone.ToneAudioNode;
  /** `time` is the audio-clock time from the transport callback. */
  trigger(time: number, vel: number, notes: number[], opts?: HitOpts): void;
  /** a key goes down: the note sounds until `lift`. Voices without it (drums, sampler) play their hit whole. */
  press?(time: number, vel: number, notes: number[]): void;
  /** the key that played `notes` comes up */
  lift?(time: number, notes: number[]): void;
  /** end a held (legato) note, and everything still pressed */
  releaseHeld?(time: number): void;
  /** ends what sounds and would go on: a long note, a long sample */
  cut?(time: number): void;
  /** Stop was pressed: hits that could ring for many seconds fade out */
  hush?(time: number): void;
  setParams(p: SoundParams): void;
  /** Takes another patch without being built again; false when it needs a new voice. What sounds goes on. */
  respec?(cfg: VoiceConfig): boolean;
  dispose(): void;
}

interface Single {
  node: Tone.ToneAudioNode;
  trigger(time: number, vel: number, notes: number[]): void;
  setParams(p: SoundParams): void;
  dispose(): void;
  /** mono synths only: start without a scheduled release, move the pitch, release */
  attack?(time: number, vel: number, notes: number[]): void;
  glide?(time: number, notes: number[]): void;
  release?(time: number): void;
}

/** how long a slide takes to reach the new pitch */
const GLIDE = 0.06;

export interface SamplerSource {
  (): { buffer: AudioBuffer | null; slices: number; cuts?: number[]; root?: number; loop?: boolean };
}

/** a 16th at 120 BPM: how long the last note of a slide rings before its release */
const GATE_16TH = 0.125;
const hz = (midi: number) => Tone.Frequency(midi, 'midi').toFrequency();
/** decay 0.5 (the default) -> x1 */
const decayFactor = (d: number) => 0.25 + d * 1.5;
/** tone 0..1 -> 200 Hz .. 18 kHz low-pass */
const toneHz = (t: number) => 200 * Math.pow(90, t);

/**
 * Tone's monophonic synths schedule their stop (duration + release) ahead of time, and
 * starting the same source again before that stop throws. Rotating through a few
 * identical voices means a hit never lands on a voice that is still ringing out.
 */
function pooled(make: () => Single, size: number): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const voices = Array.from({ length: size }, () => {
    const v = make();
    v.node.connect(filter);
    return v;
  });
  let next = 0;
  let base = defaultParams();
  let held: Single | null = null;
  let pressed: number | null = null;
  const releaseHeld = (time: number) => {
    held?.release?.(time);
    held = null;
    pressed = null;
  };
  const voice: Voice = {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      const p = o.params ?? base;
      // every hit sets the filter at its own time, so a locked step's tone ends at the next hit
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (o.slide && held?.glide) {
        held.setParams(p);
        held.glide(time, notes);
        if (!o.hold) releaseHeld(time + (o.gate ?? GATE_16TH));
        return;
      }
      releaseHeld(time);
      const v = voices[next];
      next = (next + 1) % voices.length;
      v.setParams(p);
      if ((o.hold || o.gate) && v.attack) {
        v.attack(time, vel, notes);
        if (o.hold) held = v;
        else v.release?.(time + (o.gate ?? GATE_16TH));
      } else {
        v.trigger(time, vel, notes);
      }
    },
    releaseHeld,
    cut(time) {
      releaseHeld(time);
      voices.forEach((v) => v.release?.(time));
    },
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(p.tone);
      voices.forEach((v) => v.setParams(p));
    },
    dispose() {
      held = null;
      voices.forEach((v) => v.dispose());
      filter.dispose();
    },
  };
  if (voices[0].attack) {
    voice.press = (time, vel, notes) => {
      voice.trigger(time, vel, notes, { hold: true });
      pressed = notes[0] ?? null;
    };
    // one note at a time: a key lifted after the next one was pressed has nothing left to end
    voice.lift = (time, notes) => { if (pressed === (notes[0] ?? null)) releaseHeld(time); };
  }
  return voice;
}

/**
 * Polyphonic voices (chord, bell) don't need a pool: PolySynth hands each note its own
 * voice, so overlapping hits are fine.
 */
function poly(make: () => Tone.PolySynth, apply: (s: Tone.PolySynth, p: SoundParams) => void, gate: Tone.Unit.Time): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const synth = make();
  // Tone drops a note outright once all voices are busy, so leave room for chords that overlap
  // (3-4 notes per hit, each ringing through its release). Voices are only built when needed.
  synth.maxPolyphony = 24;
  synth.connect(filter);
  let base = defaultParams();
  let applied = base;
  /** pressed note -> the pitch it was started at (tune may move while it is held) */
  const down = new Map<number, number>();
  const lift = (time: number, notes: number[]) => {
    for (const n of notes) {
      const f = down.get(n);
      if (f !== undefined) synth.triggerRelease(f, time);
      down.delete(n);
    }
  };
  return {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      if (!notes.length) return;
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (p.decay !== applied.decay) { apply(synth, p); applied = p; }
      synth.triggerAttackRelease(notes.map((n) => hz(n + p.tune)), o.gate ?? gate, time, vel);
    },
    press(time, vel, notes) {
      lift(time, notes);
      filter.frequency.setValueAtTime(toneHz(base.tone), time);
      notes.forEach((n) => down.set(n, hz(n + base.tune)));
      synth.triggerAttack(notes.map((n) => down.get(n)!), time, vel);
    },
    lift,
    releaseHeld: (time) => lift(time, [...down.keys()]),
    cut(time) {
      synth.releaseAll(time);
      down.clear();
    },
    setParams(p) {
      base = p;
      applied = p;
      filter.frequency.value = toneHz(p.tone);
      apply(synth, p);
    },
    dispose() {
      down.clear();
      synth.dispose();
      filter.dispose();
    },
  };
}

function sampler(source: SamplerSource): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  let base = defaultParams();
  const sounding = new Set<Tone.ToneBufferSource>();
  return {
    node: filter,
    cut(time) {
      sounding.forEach((s) => s.stop(time));
      sounding.clear();
    },
    trigger(time, vel, notes, o = {}) {
      const { buffer, ...cut } = source();
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (!buffer) return;
      const [from, to] = sliceAt(cut, notes[0] ?? 0);
      const sliceDur = buffer.duration * (to - from);
      const gate = Math.min(1, 0.1 + p.decay * 1.8) * sliceDur;
      // Tone.Offline restores the global context once rendering starts, so a source created
      // inside a transport callback must be told which context it belongs to.
      const src: Tone.ToneBufferSource = new Tone.ToneBufferSource({
        context: filter.context,
        url: buffer,
        playbackRate: Math.pow(2, p.tune / 12),
        fadeIn: 0.002,
        fadeOut: 0.01,
        // offline the whole song is scheduled before a sample of it is rendered: a source thrown away then is never heard
        onended: () => { sounding.delete(src); if (!filter.context.isOffline) src.dispose(); },
      });
      sounding.add(src);
      src.connect(filter);
      src.start(time, from * buffer.duration, gate, vel);
    },
    setParams(next) {
      base = next;
      filter.frequency.value = toneHz(next.tone);
    },
    dispose: () => filter.dispose(),
  };
}

/** What is worked out once per sample: its loudness evened out, where it begins, and a version that goes round. */
interface Ready { gain: number; start: number; loop?: { buf: AudioBuffer; from: number; to: number } }
const readied = new WeakMap<AudioBuffer, Ready>();
function readySample(buf: AudioBuffer, loop: boolean): Ready {
  let r = readied.get(buf);
  const sides = () => Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  if (!r) {
    let peak = 0;
    let start = Infinity;
    for (const x of sides()) {
      for (const v of x) peak = Math.max(peak, Math.abs(v));
      start = Math.min(start, soundStart(x, buf.sampleRate));
    }
    r = { gain: Math.min(8, 0.7 / Math.max(peak, 0.01)), start };
    readied.set(buf, r);
  }
  if (loop && !r.loop) {
    const l = loopReady(sides(), buf.sampleRate);
    const made = new AudioBuffer({ length: l.sides[0].length, numberOfChannels: l.sides.length, sampleRate: buf.sampleRate });
    l.sides.forEach((x, c) => made.copyToChannel(x, c));
    r.loop = { buf: made, from: l.from, to: l.to };
  }
  return r;
}

/** Notes of one track that may sound together; the oldest gives way. */
const SAMPLED_MAX = 24;

/**
 * A sample as an instrument: a melodic track plays it faster or slower than `root` for every other note, a drum plays it
 * as it is, one hit cutting the one before. A bass and a lead have one note at a time and slide.
 */
export function sampled(kind: TrackKind, source: SamplerSource): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const ctx = filter.context;
  const drum = kind === 'kick' || kind === 'snare' || kind === 'hat';
  const mono = drum || kind === 'bass' || kind === 'lead';
  interface Note { src: AudioBufferSourceNode; gate: GainNode; root: number; level: number }
  const sounding = new Set<Note>();
  const down = new Map<number, Note>();
  let base = defaultParams();
  let held: Note | null = null;

  const end = (n: Note, time: number, seconds: number) => {
    const at = Math.max(time, ctx.currentTime);
    n.gate.gain.setTargetAtTime(0, at, seconds / 4);
    n.src.stop(at + seconds * 1.6);
  };
  const release = (p: SoundParams) => (0.04 + p.decay * p.decay * 1.2) * (kind === 'bell' ? 3 : 1);
  const play = (time: number, vel: number, midi: number, p: SoundParams): Note | null => {
    const { buffer, root = NO_ROOT, loop = false } = source();
    if (!buffer) return null;
    const goes = loop && !drum;
    const r = readySample(buffer, goes);
    const at = Math.max(time, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = goes ? r.loop!.buf : buffer;
    src.playbackRate.value = Math.pow(2, (drum ? p.tune : midi - root) / 12);
    const gate = ctx.createGain();
    const level = r.gain * vel;
    gate.gain.setValueAtTime(0, at);
    gate.gain.linearRampToValueAtTime(level, at + 0.002);
    src.connect(gate);
    Tone.connect(gate, filter);
    if (goes) {
      src.loop = true;
      src.loopStart = r.loop!.from;
      src.loopEnd = r.loop!.to;
      src.start(at);
    } else src.start(at, r.start);
    const n: Note = { src, gate, root, level };
    sounding.add(n);
    src.onended = () => { sounding.delete(n); gate.disconnect(); };
    if (sounding.size > SAMPLED_MAX) { const old = sounding.values().next().value!; sounding.delete(old); end(old, at, 0.02); }
    return n;
  };
  const takeOver = (time: number) => {
    if (!mono) return;
    sounding.forEach((n) => end(n, time, 0.012));
    sounding.clear();
    held = null;
    down.clear();
  };
  const lift = (time: number, notes: number[]) => notes.forEach((m) => {
    const n = down.get(m);
    if (n) end(n, time, release(base));
    down.delete(m);
  });
  const releaseHeld = (time: number) => {
    if (held) end(held, time, release(base));
    held = null;
    lift(time, [...down.keys()]);
  };

  const voice: Voice = {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (drum) {
        takeOver(time);
        const n = play(time, vel, 0, p);
        // the decay knob shortens the hit; from the middle up it plays whole
        if (n && p.decay < 0.5) end(n, time + n.src.buffer!.duration * p.decay * 0.6 / n.src.playbackRate.value, 0.03 + p.decay * 0.3);
        return;
      }
      if (!notes.length) return;
      const gate = o.gate ?? filter.toSeconds(mono ? '16n' : '8n');
      if (mono && o.slide && held) {
        const rate = held.src.playbackRate;
        const to = Math.pow(2, (notes[0] + p.tune - held.root) / 12);
        rate.cancelScheduledValues(time);
        rate.setTargetAtTime(to, time, GLIDE / 4);
        rate.setValueAtTime(to, time + GLIDE * 2);
        if (!o.hold) { end(held, time + (o.gate ?? GATE_16TH), release(p)); held = null; }
        return;
      }
      takeOver(time);
      const made = (mono ? notes.slice(0, 1) : notes).map((n) => play(time, vel, n + p.tune, p));
      if (mono && o.hold) held = made[0];
      else made.forEach((n) => { if (n) end(n, time + gate, release(p)); });
    },
    releaseHeld,
    hush(time) {
      sounding.forEach((n) => end(n, time, 0.4));
      sounding.clear();
    },
    cut(time) {
      sounding.forEach((n) => end(n, time, 0.02));
      sounding.clear();
      held = null;
      down.clear();
    },
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(p.tone);
    },
    dispose() {
      sounding.forEach((n) => { try { n.src.stop(); } catch { /* it has not started */ } n.gate.disconnect(); });
      sounding.clear();
      filter.dispose();
    },
  };
  if (!drum) {
    voice.press = (time, vel, notes) => {
      if (mono) takeOver(time);
      else lift(time, notes);
      filter.frequency.setValueAtTime(toneHz(base.tone), time);
      (mono ? notes.slice(0, 1) : notes).forEach((m) => { const n = play(time, vel, m + base.tune, base); if (n) down.set(m, n); });
    };
    voice.lift = lift;
  }
  return voice;
}

/** Rendered hits by patch, decay, layer, take and rate: shared by the sequencer's voice, the live one and renders. */
const hits = new Map<string, AudioBuffer>();
const HITS_MAX_SAMPLES = 10_000_000; // ~40 MB
let hitSamples = 0;

function drumHit(c: DrumCfg, sig: string, decay: number, layer: number, variant: number, ctx: Tone.BaseContext): AudioBuffer {
  // 20 positions of the decay knob are enough, and an automated one does not render anew on every step
  const d = Math.round(decay * 20) / 20;
  const key = `${sig}|${d}|${layer}|${variant}|${ctx.sampleRate}`;
  return kept(key, ctx, () => [renderDrum(c, decayFactor(d), layer, variant, ctx.sampleRate) as Float32Array<ArrayBuffer>]);
}

/** The buffer for `key`, made by `render` (one array per side) when nobody has asked for it lately. */
function kept(key: string, ctx: Tone.BaseContext, render: () => Float32Array<ArrayBuffer>[]): AudioBuffer {
  let buf = hits.get(key);
  if (buf) hits.delete(key); // put back at the end: the oldest go first
  else {
    const sides = render();
    buf = ctx.createBuffer(sides.length, sides[0].length, ctx.sampleRate);
    sides.forEach((x, ch) => buf!.copyToChannel(x, ch));
    hitSamples += sides[0].length * sides.length;
  }
  hits.set(key, buf);
  for (const [k, b] of hits) {
    if (hitSamples <= HITS_MAX_SAMPLES || k === key) break;
    hits.delete(k);
    hitSamples -= b.length * b.numberOfChannels;
  }
  return buf;
}

/** The modelled drums (drums.ts): ready-made hits, a brighter one for a harder strike and never the same take twice running. */
function modelled(c: DrumCfg): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const sig = JSON.stringify(c);
  let base = defaultParams();
  let take = 0;
  const takes = takesOf(c);
  let last: Tone.ToneBufferSource | null = null;
  let warm: ReturnType<typeof setTimeout> | undefined;
  if (!(filter.context instanceof Tone.OfflineContext)) {
    // render ahead, one hit per task, so that the first bar finds them ready and the screen never waits
    let i = 0;
    const next = () => {
      if (i >= VEL_LAYERS * takes) return;
      drumHit(c, sig, base.decay, VEL_LAYERS - 1 - (i % VEL_LAYERS), Math.floor(i / VEL_LAYERS), filter.context);
      i++;
      warm = setTimeout(next, 4);
    };
    warm = setTimeout(next, 4);
  }
  return {
    node: filter,
    trigger(time, vel, _notes, o = {}) {
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      const buffer = drumHit(c, sig, p.decay, velLayer(vel), take, filter.context);
      take = (take + 1) % takes;
      // a kick is one drum: the next hit takes over from the tail, two lows at once would only cancel or pile up
      if (c.kind === 'kick') last?.stop(time);
      const src: Tone.ToneBufferSource = new Tone.ToneBufferSource({
        context: filter.context,
        url: buffer,
        playbackRate: Math.pow(2, p.tune / 12),
        fadeOut: 0.008,
        onended: () => {
          if (last === src) last = null;
          // freeing nodes inside `Tone.Offline` empties the render, see freeOnStop
          if (!(filter.context instanceof Tone.OfflineContext)) src.dispose();
        },
      });
      src.connect(filter);
      src.start(time, 0, undefined, vel);
      last = src;
    },
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(p.tone);
    },
    dispose() {
      clearTimeout(warm);
      filter.dispose();
    },
  };
}

function kick(c: KickCfg): Voice {
  const drive = Math.min(1, Math.max(0, c.drive ?? 0));
  const click = Math.min(1, Math.max(0, c.click ?? 0));
  // a full 808 tail rings ~1.5 s, so the pool must cover that many hits before a voice is reused
  return pooled(() => {
    const s = new Tone.MembraneSynth({
      pitchDecay: c.pitchDecay,
      octaves: c.octaves,
      oscillator: { type: c.wave },
      envelope: { attack: 0.001, decay: c.decay, sustain: 0, release: 0.1 },
    });
    const owned: Tone.ToneAudioNode[] = [s];
    // the body goes through a tanh shaper: the tail is lifted and the peaks rounded, which is what makes
    // a techno kick fat instead of just loud. Divided by tanh(pre) so a full-velocity hit keeps its level.
    let body: Tone.ToneAudioNode = s;
    if (drive > 0) {
      const preGain = 1 + drive * 5;
      const pre = new Tone.Gain(preGain);
      const shaper = new Tone.WaveShaper((x) => Math.tanh(x) / Math.tanh(preGain), 2048);
      shaper.oversample = '2x';
      s.chain(pre, shaper);
      owned.push(pre, shaper);
      body = shaper;
    }
    const out = new Tone.Gain(1);
    body.connect(out);
    owned.push(out);
    // beater click: a few ms of high-passed noise, added after the drive so it stays sharp
    let tick: Tone.NoiseSynth | null = null;
    if (click > 0) {
      tick = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.0005, decay: 0.012, sustain: 0, release: 0.004 }, volume: -10 + 20 * Math.log10(click) });
      const hp = new Tone.Filter(2200, 'highpass');
      tick.chain(hp, out);
      owned.push(tick, hp);
    }
    let tune = 0;
    let gate = c.decay;
    return {
      node: out,
      trigger: (t, v) => {
        s.triggerAttackRelease(hz(c.base + tune), gate, t, v);
        tick?.triggerAttackRelease(0.004, t, v);
      },
      setParams: (p) => {
        tune = p.tune;
        const d = c.decay * decayFactor(p.decay);
        s.envelope.decay = d;
        // hold for the whole decay: the envelope (sustain 0) is some 45 dB down by then, so the release
        // only rounds off the end. A cap at half a second used to chop long 808 tails off at -25 dB.
        gate = d;
      },
      dispose: () => owned.forEach((n) => n.dispose()),
    };
  }, 12);
}

/** The 808 hat's six square oscillators (Hz): their sum is inharmonic, which is what makes a hat sound like metal. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];

/**
 * A hat or clap made from sources created per hit and freed when they stop, like the sampler's.
 * That keeps it polyphonic (an open hat can ring over the next closed one) and free of Tone's retrigger limits.
 */
function oneShot(c: NoiseCfg, play: (out: Tone.Gain, t: number, v: number, decay: number) => void): Single {
  const out = new Tone.Gain(c.gain ?? 1);
  let decay = c.decay;
  return {
    node: out,
    trigger: (t, v) => play(out, t, v, decay),
    setParams: (p) => { decay = c.decay * decayFactor(p.decay); },
    dispose: () => out.dispose(),
  };
}

/**
 * Frees per-hit nodes when their source ends (live playback only: a Tone oscillator owns running signal nodes,
 * which would pile up). Inside `Tone.Offline` freeing them mid-run empties the whole render, and the graph
 * is thrown away with the context anyway.
 */
const freeOnStop = (src: Tone.Oscillator | Tone.Noise, ...nodes: Tone.ToneAudioNode[]) => {
  if (src.context instanceof Tone.OfflineContext) return;
  src.onstop = () => nodes.forEach((n) => n.dispose());
};

function metalHat(c: NoiseCfg): Voice {
  return pooled(() => oneShot(c, (out, t, v, decay) => {
    const context = out.context;
    const env = new Tone.Gain({ gain: 0, context });
    const band = new Tone.Filter({ frequency: 9500, type: 'bandpass', Q: 0.7, context });
    const hp = new Tone.Filter({ frequency: c.hp, type: 'highpass', context });
    band.chain(hp, env, out);
    const oscs = METAL.map((f) => {
      const o = new Tone.Oscillator({ frequency: f, type: 'square', volume: -16, context });
      o.connect(band);
      return o;
    });
    // a sharp strike, then an exponential fall
    env.gain.setValueAtTime(v, t);
    env.gain.exponentialRampToValueAtTime(0.0008, t + decay * 1.3);
    const end = t + decay * 1.3 + 0.02;
    oscs.forEach((o) => { o.start(t); o.stop(end); });
    freeOnStop(oscs[0], ...oscs, band, hp, env);
  }), 1);
}

function clap(c: NoiseCfg): Voice {
  const bursts = Math.round(c.bursts ?? 3);
  const gap = 0.0105; // seconds between the quick bursts: a few hands not quite together
  return pooled(() => oneShot(c, (out, t, v, decay) => {
    const context = out.context;
    const n = new Tone.Noise({ type: c.noise, context });
    const band = new Tone.Filter({ frequency: c.hp * 1.25, type: 'bandpass', Q: 1.1, context });
    const env = new Tone.Gain({ gain: 0, context });
    n.chain(band, env, out);
    for (let k = 0; k < bursts - 1; k++) {
      const at = t + k * gap;
      env.gain.setValueAtTime(v, at);
      env.gain.exponentialRampToValueAtTime(v * 0.05, at + gap * 0.9);
    }
    const last = t + (bursts - 1) * gap;
    env.gain.setValueAtTime(v, last);
    env.gain.exponentialRampToValueAtTime(0.0008, last + decay);
    n.start(t);
    n.stop(last + decay + 0.02);
    freeOnStop(n, n, band, env);
  }), 1);
}

function noise(c: NoiseCfg): Voice {
  if (c.kind === 'hat' && (c.metal ?? 0) >= 0.5) return metalHat(c);
  if (c.kind === 'snare' && (c.bursts ?? 0) >= 2) return clap(c);
  return pooled(() => {
    const n = new Tone.NoiseSynth({ noise: { type: c.noise }, envelope: { attack: 0.001, decay: c.decay, sustain: 0, release: c.kind === 'hat' ? 0.02 : 0.08 } });
    const hp = new Tone.Filter(c.hp, 'highpass');
    const out = new Tone.Gain(c.gain ?? 1);
    n.chain(hp, out);
    // a snare is a shell as well as wires: a short pitched thump under the noise
    const shell = (c.body ?? 0) >= 60
      ? new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2.5, oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: 0.1, sustain: 0, release: 0.05 } })
      : null;
    shell?.connect(out);
    return {
      node: out,
      trigger: (t, v) => {
        n.triggerAttackRelease(c.kind === 'hat' ? '32n' : '16n', t, v);
        shell?.triggerAttackRelease(c.body!, 0.1, t, v * 0.5);
      },
      setParams: (p) => {
        n.envelope.decay = c.decay * decayFactor(p.decay);
        if (shell) shell.envelope.decay = 0.06 + 0.1 * p.decay;
      },
      dispose: () => { n.dispose(); hp.dispose(); out.dispose(); shell?.dispose(); },
    };
  }, 6);
}

function bass(c: BassCfg): Voice {
  return pooled(() => {
    const s = new Tone.MonoSynth({
      oscillator: (c.osc === 'fatsawtooth' ? { type: c.osc, spread: 35, count: 3 } : { type: c.osc }) as never,
      filter: { Q: c.Q, type: 'lowpass', rolloff: -24 },
      envelope: { attack: 0.005, decay: c.decay, sustain: c.sustain, release: c.release },
      filterEnvelope: { attack: 0.005, decay: c.decay, sustain: 0.1, release: c.release, baseFrequency: c.base, octaves: c.octaves },
    });
    let tune = 0;
    return {
      node: s,
      trigger: (t, v, notes) => s.triggerAttackRelease(hz((notes[0] ?? 36) + tune), '16n', t, v),
      attack: (t, v, notes) => s.triggerAttack(hz((notes[0] ?? 36) + tune), t, v),
      glide: (t, notes) => {
        const port = s.portamento;
        s.portamento = Math.max(port, GLIDE);
        s.setNote(hz((notes[0] ?? 36) + tune), t);
        s.portamento = port;
      },
      release: (t) => s.triggerRelease(t),
      setParams: (p) => { tune = p.tune; s.envelope.decay = c.decay * decayFactor(p.decay); },
      dispose: () => s.dispose(),
    };
  }, 3);
}

function lead(c: LeadCfg): Voice {
  return pooled(() => {
    const s = new Tone.MonoSynth({
      oscillator: { type: c.osc },
      portamento: c.portamento,
      filter: { Q: c.Q, type: 'lowpass', rolloff: -12 },
      envelope: { attack: 0.01, decay: 0.15, sustain: c.sustain, release: c.release },
      filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: c.release, baseFrequency: c.base, octaves: c.octaves },
    });
    let tune = 0;
    return {
      node: s,
      trigger: (t, v, notes) => s.triggerAttackRelease(hz((notes[0] ?? 60) + tune), '16n', t, v),
      attack: (t, v, notes) => s.triggerAttack(hz((notes[0] ?? 60) + tune), t, v),
      glide: (t, notes) => {
        const port = s.portamento;
        s.portamento = Math.max(port, GLIDE);
        s.setNote(hz((notes[0] ?? 60) + tune), t);
        s.portamento = port;
      },
      release: (t) => s.triggerRelease(t),
      setParams: (p) => { tune = p.tune; s.envelope.decay = 0.15 * decayFactor(p.decay); },
      dispose: () => s.dispose(),
    };
  }, 3);
}

function chord(c: ChordCfg): Voice {
  return poly(
    () => {
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: (c.osc === 'fatsawtooth' ? { type: c.osc, spread: 25, count: 3 } : { type: c.osc }) as never,
        envelope: { attack: c.attack, decay: c.decay, sustain: c.sustain, release: c.release },
      });
      s.volume.value = c.level; // three or four saws add up fast
      return s;
    },
    (s, p) => s.set({ envelope: { decay: c.decay * decayFactor(p.decay), release: c.release * decayFactor(p.decay) } }),
    '8n',
  );
}

function bell(c: BellCfg): Voice {
  return poly(
    () =>
      new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: c.harmonicity,
        modulationIndex: c.modulationIndex,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: c.decay, sustain: 0, release: c.release },
        modulation: { type: c.modulation },
        modulationEnvelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.2 },
      }),
    (s, p) => s.set({ envelope: { decay: c.decay * decayFactor(p.decay), release: c.release * decayFactor(p.decay) } }),
    '16n',
  );
}

/** Waveforms are the same for every note: made once per context. */
const waves = new WeakMap<object, Map<string, PeriodicWave>>();
const PHASES = 7;
/** Oscillators whose wave can be changed while they sound. */
type Waving = 'wave' | 'table' | 'wave2';
function wave(ctx: Tone.BaseContext, osc: Wave, phase: number): PeriodicWave {
  let own = waves.get(ctx);
  if (!own) waves.set(ctx, (own = new Map()));
  const key = `${osc}${phase}`;
  let w = own.get(key);
  if (!w) {
    // steps of an irrational fraction: no two starting points fall together
    const { real, imag } = harmonics(osc, (phase * 0.618) % 1);
    // a wave being drawn is another one at every move: only the latest stay
    if (osc.startsWith('~')) {
      const old = [...own.keys()].filter((k) => k.startsWith('~'));
      if (old.length >= 56) own.delete(old[0]);
    }
    own.set(key, (w = ctx.createPeriodicWave(real, imag, { disableNormalization: true })));
  }
  return w;
}

/** A computed sample at the recorded note nearest to `midi`. */
function textureFor(ctx: Tone.BaseContext, id: TextureId, midi: number) {
  const root = isPitched(id) ? textureRoot(midi) : 60;
  return { root, buffer: kept(`texture ${id}|${root}|${ctx.sampleRate}`, ctx, () => makeTexture(id, root, ctx.sampleRate)) };
}

interface SynthNote { midi: number; end: number; /** the cutoff knob moved: this note follows */ tilt(cutoff: number, time: number): void; /** the wave itself changed, and is heard changing */ rewave(next: SynthSpec): void; choke(time: number, seconds: number): void; release(time: number): void; glide(time: number, midi: number, seconds: number): void }

/** Notes one track may ring at once; the oldest makes way. Every note is up to nine oscillators. */
const MAX_NOTES = 12;

/**
 * The modelled bass, lead and chords: every note is its own set of native nodes, made when it is played and
 * dropped when it has faded. Unison copies start at different phases and sit across the stereo field, the filter
 * opens with the strength of the hit, and no two notes are tuned quite alike.
 */
const isRich = (c: VoiceConfig): c is SynthCfg => (c.kind === 'bass' || c.kind === 'lead' || c.kind === 'chord') && (c.model ?? 0) >= 0.5
  && !(c.kind === 'bass' && (c.acid ?? 0) >= 0.5) && (c.string ?? 0) < 0.5;
/** What the notes of a voice share: another value of any of these needs another voice. */
const sharedSig = (s: SynthSpec) => JSON.stringify([s.drive, s.post, s.drift, s.vibrato, s.chorus > 0, s.pwm > 0, s.scan > 0]);
let foldCurve: Float32Array<ArrayBuffer> | null = null;

function rich(c: SynthCfg): Voice {
  let s = synthSpec(c);
  const mono = c.kind !== 'chord';
  const ref = c.kind === 'bass' ? 36 : 60;
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const ctx = filter.context;
  const offline = ctx instanceof Tone.OfflineContext;
  let copies = unisonVoices(s.unison, s.detune, s.width);
  const out = ctx.createGain();
  let shaper: WaveShaperNode | null = null;
  // where the voice ends: its filter, with the ensemble in front of it when it has one
  const ensemble = s.chorus > 0 ? ensembleInto(ctx, filter, s.chorus) : null;
  const toEnd = (n: AudioNode) => (ensemble ? n.connect(ensemble.input) : Tone.connect(n, filter));
  if (s.drive > 0) {
    shaper = ctx.createWaveShaper();
    const pre = 1 + s.drive * 4;
    // unity slope for quiet sounds would make drive a volume knob: scale so that a full note keeps its level
    shaper.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * pre * 1.4) / Math.tanh(pre * 0.7) * 0.5 * s.post);
    shaper.oversample = '2x';
    out.connect(shaper);
    toEnd(shaper);
  } else {
    out.gain.value = s.post;
    toEnd(out);
  }
  // one slow movement for the whole chord, one vibrato clock for every note
  const lfo = (hz: number, depth: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = hz;
    g.gain.value = depth;
    o.connect(g);
    o.start();
    return { o, g };
  };
  const drift = s.drift > 0 ? lfo(0.13, s.drift * 600) : null;
  const vibrato = s.vibrato > 0 ? lfo(5.4, s.vibrato) : null;
  // the depth of these two is each note's own
  const pulse = s.pwm > 0 ? lfo(0.7, 1) : null;
  const scan = s.scan > 0 ? lfo(0.43, 1) : null;

  // computed ahead of the first note
  const ready = () => { if (s.lmix > 0) textureFor(ctx, s.layer, ref); };
  ready();

  let base = defaultParams();
  let count = 0;
  let sounding: SynthNote[] = [];
  let held: SynthNote | null = null;
  let last: { midi: number; time: number } | null = null;
  /** keys that are down, by the note they were pressed as */
  const down = new Map<number, SynthNote>();

  const play = (time: number, vel: number, midi: number, p: SoundParams): SynthNote => {
    count++;
    const wobble = Math.sin(count * 12.9898) * 43758.5453;
    const r = wobble - Math.floor(wobble); // 0..1, the same in every render
    /** another such number for the `i`th part of this note, -1..1 */
    const off = (i: number) => { const x = Math.sin((count + i * 31.7) * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
    const k = decayFactor(p.decay) * (1 + off(1) * 0.2 * s.age);
    const amp: Env = { from: 0, peak: vel, sustain: vel * s.sustain, attack: s.attack, tau: (s.decay * k) / 3 };
    const cut = cutoffs({ ...s, cutoff: s.cutoff * Math.pow(2, off(2) * 0.35 * s.age) }, midi, vel, ref);
    const cutoff = s.cutoff;
    const sweep: Env = { from: cut.low, peak: cut.high * (0.97 + r * 0.06), sustain: cut.low + (cut.high - cut.low) * 0.12, attack: Math.min(0.02, s.attack), tau: (s.fdecay * k) / 3 };
    const fade = (s.release * (c.kind === 'chord' ? k : 1)) / 5;

    const vca = ctx.createGain();
    // a fader of its own for cutting the note short: the envelope may already be on its way down
    const gate = ctx.createGain();
    const trem = s.lamp > 0 ? ctx.createGain() : null;
    if (trem) vca.connect(trem).connect(gate);
    else vca.connect(gate);
    gate.connect(out);
    const lp = [0.6, s.Q].map((q) => {
      const f = ctx.createBiquadFilter();
      f.type = s.ftype;
      // a low-pass and a high-pass take their resonance in dB, a band-pass as it is
      f.Q.value = s.ftype === 'bandpass' ? 0.4 + q * 0.25 : 20 * Math.log10(q);
      drift?.g.connect(f.detune);
      return f;
    });
    lp[0].connect(lp[1]);
    if (s.ftype === 'bandpass') {
      const makeUp = ctx.createGain();
      makeUp.gain.value = 1.8;
      lp[1].connect(makeUp);
      makeUp.connect(vca);
    } else lp[1].connect(vca);
    /** a slow wave shared by all notes, as deep as this one wants it; taken off when the note is over */
    const undo: (() => void)[] = [];
    const swing = (from: { g: GainNode }, depth: number, to: AudioParam[]) => {
      const g = ctx.createGain();
      g.gain.value = depth;
      from.g.connect(g);
      to.forEach((a) => g.connect(a));
      undo.push(() => from.g.disconnect(g));
    };
    // from the oscillators to the filter, last stage first
    let entry: AudioNode = lp[0];
    if (s.fold > 0) {
      foldCurve ??= Float32Array.from({ length: 4097 }, (_, i) => foldAt(i / 2048 - 1));
      const [into, pre, back, wet, dry] = Array.from({ length: 5 }, () => ctx.createGain());
      const ws = ctx.createWaveShaper();
      ws.curve = foldCurve;
      ws.oversample = '2x';
      // the folds open with the hit and close as it decays
      pre.gain.setValueAtTime((foldDrive(s.fold * (0.4 + 0.6 * vel))) / s.level, time);
      pre.gain.setTargetAtTime(foldDrive(s.fold * 0.35) / s.level, time, (s.decay * k) / 1.5);
      back.gain.value = s.level;
      wet.gain.value = foldMix(s.fold);
      dry.gain.value = 1 - foldMix(s.fold);
      into.connect(pre).connect(ws).connect(back).connect(wet).connect(entry);
      into.connect(dry).connect(entry);
      entry = into;
    }
    if (s.pwm > 0) {
      // a saw less a later copy of itself is a pulse, and the delay between them is its width
      const period = 1 / hz(midi);
      const into = ctx.createGain();
      const late = ctx.createDelay(0.1);
      const minus = ctx.createGain();
      into.gain.value = 1 / Math.hypot(1, s.pwm * 0.9);
      minus.gain.value = -s.pwm * 0.9;
      late.delayTime.value = period * 0.5;
      swing(pulse!, period * 0.32, [late.delayTime]);
      into.connect(entry);
      into.connect(late).connect(minus).connect(entry);
      entry = into;
    }
    const freqs = lp.map((f) => f.frequency);
    const start = (e: Env, params: AudioParam[]) => params.forEach((a) => {
      a.setValueAtTime(e.from, time);
      a.linearRampToValueAtTime(e.peak, time + e.attack);
      a.setTargetAtTime(e.sustain, time + e.attack, e.tau);
    });
    start(amp, [vca.gain]);
    start(sweep, freqs);

    // every oscillator's pitch hangs on one value in cents: slides and vibrato move them together
    const pitch = ctx.createConstantSource();
    const cents = (r - 0.5) * 5 * (1 + 4 * s.age);
    const from = s.glide > 0.004 && last && time - last.time < 1 ? (last.midi - midi) * 100 : 0;
    pitch.offset.setValueAtTime(cents + from, time);
    if (from) pitch.offset.linearRampToValueAtTime(cents, time + s.glide);
    pitch.start(time);
    const vib = vibrato ? ctx.createGain() : null;
    if (vib) {
      vibrato!.g.connect(vib);
      vib.gain.setValueAtTime(0, time);
      vib.gain.setValueAtTime(0, time + 0.18);
      vib.gain.linearRampToValueAtTime(1, time + 0.6);
    }
    const sources: AudioScheduledSourceNode[] = [pitch];
    // the movement of this note, from its own start: a wobble falls in the same place every time
    let bendy: GainNode | null = null;
    if (s.lpitch > 0 || s.lcut > 0 || trem) {
      const o = ctx.createOscillator();
      o.type = s.lshape;
      o.frequency.value = s.lfo;
      const reach = lfoReach(s);
      const to = (depth: number) => { const g = ctx.createGain(); g.gain.value = depth; o.connect(g); return g; };
      if (s.lpitch > 0) bendy = to(reach.pitch);
      if (s.lcut > 0) { const g = to(reach.cutoff); lp.forEach((f) => g.connect(f.detune)); }
      if (trem) { trem.gain.value = 1 - s.lamp / 2; to(s.lamp / 2).connect(trem.gain); }
      o.start(time);
      sources.push(o);
    }
    // a sine that shakes the pitch of the others at the speed of sound: strong at the start, then calmer
    let fm: GainNode | null = null;
    if (s.fm > 0) {
      const f = hz(midi) * s.ratio;
      const o = ctx.createOscillator();
      fm = ctx.createGain();
      o.frequency.value = f;
      pitch.connect(o.detune);
      vib?.connect(o.detune);
      bendy?.connect(o.detune);
      const deep = 3.2 * s.fm * s.fm * f;
      fm.gain.setValueAtTime(deep * (0.35 + 0.65 * vel), time);
      fm.gain.setTargetAtTime(deep * 0.25, time, (s.decay * k) / 1.5);
      o.connect(fm);
      o.start(time);
      sources.push(o);
    }
    const waving: { o: OscillatorNode; phase: number; of: Waving }[] = [];
    const osc = (kind: Wave, phase: number, ratio: number, detune: number, outs: [gain: number, to: AudioNode][], of?: Waving) => {
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave(ctx, kind, phase));
      o.frequency.value = hz(midi) * ratio;
      o.detune.value = detune;
      if (of && of !== 'wave2') fm?.connect(o.frequency);
      pitch.connect(o.detune);
      vib?.connect(o.detune);
      bendy?.connect(o.detune);
      const gains = outs.map(([gain, to]) => {
        const g = ctx.createGain();
        g.gain.value = gain;
        o.connect(g);
        g.connect(to);
        return g;
      });
      o.start(time);
      sources.push(o);
      if (of) waving.push({ o, phase, of });
      return gains[0];
    };
    /** the copies of one wave, into `to` */
    const stack = (of: Waving, to: AudioNode) => {
    const kind = s[of];
    if (s.width > 0 && copies.length > 1) {
      // two buses instead of a panner per copy
      const merge = ctx.createChannelMerger(2);
      merge.connect(to);
      const sides = [0, 1].map((ch) => {
        const g = ctx.createGain();
        g.connect(merge, 0, ch);
        return g;
      });
      copies.forEach((u, i) => {
        // constant power, 1 on both sides in the centre
        const at = ((u.pan + 1) * Math.PI) / 4;
        const g = u.gain * s.level * Math.SQRT2;
        osc(kind, (i + count) % PHASES, 1, u.cents + off(i + 3) * 6 * s.age, [[g * Math.cos(at), sides[0]], [g * Math.sin(at), sides[1]]], of);
      });
    } else copies.forEach((u, i) => osc(kind, (i + count) % PHASES, 1, u.cents + off(i + 3) * 6 * s.age, [[u.gain * s.level, to]], of));
    };
    if (s.osc2 > 0 || s.ring > 0) {
      const outs: [number, AudioNode][] = s.osc2 > 0 ? [[s.osc2 * s.level * 0.85, entry]] : [];
      if (s.ring > 0) {
        // the first oscillator times the second: neither is left, only their sums and differences
        const times = ctx.createGain();
        times.gain.value = 1 - s.ring;
        times.connect(entry);
        entry = times;
        const by = ctx.createGain();
        by.gain.value = s.ring * 1.5;
        by.connect(times.gain);
        outs.push([1, by as unknown as AudioNode]);
      }
      osc(s.wave2, (count + 3) % PHASES, Math.pow(2, s.semi / 12), 3 + off(9) * 6 * s.age, outs, 'wave2');
    }
    if (s.lmix > 0) {
      const { buffer, root } = textureFor(ctx, s.layer, midi);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = isLoop(s.layer);
      if (isPitched(s.layer)) {
        src.playbackRate.value = Math.pow(2, (midi - root) / 12);
        // older Safari has no detune here: the layer then keeps its pitch while the rest slides
        if (src.detune) { pitch.connect(src.detune); vib?.connect(src.detune); bendy?.connect(src.detune); }
      }
      const g = ctx.createGain();
      // a swell grows while the note already fades: it has its own way out
      const own = s.layer === 'swell';
      g.gain.value = s.lmix * s.level * 1.4 * (own ? vel : 1);
      // a hit stays bright whatever the filter does, a bed goes through it
      src.connect(g).connect(isLoop(s.layer) ? lp[0] : own ? gate : vca);
      src.start(time, isLoop(s.layer) ? r * buffer.duration : 0);
      sources.push(src);
    }
    if (s.morph > 0 || s.scan > 0) {
      // the note sets out from the other wave and travels to its own, a harder hit from further away
      const [own, other] = [ctx.createGain(), ctx.createGain()];
      const way = travelOf(s, vel);
      const { from: far, to: near } = way;
      ([[own, 1 - far, 1 - near], [other, far, near]] as const).forEach(([g, a, b]) => {
        g.gain.setValueAtTime(a, time);
        g.gain.setTargetAtTime(b, time, (s.decay * k) / 2);
        g.connect(entry);
      });
      if (way.swing > 0) { swing(scan!, way.swing, [other.gain]); swing(scan!, -way.swing, [own.gain]); }
      stack('wave', own);
      stack('table', other);
    } else stack('wave', entry);
    if (s.sub > 0) osc('sine', 0, 0.5, 0, [[s.sub * s.level, vca]]);
    if (s.tine > 0) {
      const g = osc('sine', 0, 7, 0, [[0, vca]]);
      g.gain.setValueAtTime(s.tine * s.level * vel * 0.5, time);
      g.gain.setTargetAtTime(0, time, 0.07);
    }

    const stopAt = (t: number) => { note.end = t; sources.forEach((o) => o.stop(t)); };
    /** leave the curve at `t` and fall to `to` */
    const fall = (e: Env, params: AudioParam[], t: number, to: number, tau: number) => params.forEach((a) => {
      const v = envAt(e, t - time);
      a.cancelScheduledValues(t);
      if (t - time < e.attack) a.linearRampToValueAtTime(v, Math.max(t, time));
      else a.setValueAtTime(v, t);
      a.setTargetAtTime(to, t, tau);
    });
    let ended = false;
    const note: SynthNote = {
      midi,
      end: Infinity,
      tilt(to, t) {
        const by = 1200 * Math.log2(to / cutoff);
        lp.forEach((f) => f.detune.setTargetAtTime(by, t, 0.012));
      },
      rewave(next) { waving.forEach((w) => w.o.setPeriodicWave(wave(ctx, next[w.of], w.phase))); },
      release(t) {
        if (ended) return;
        ended = true;
        const at = Math.max(t, time + 0.001);
        fall(amp, [vca.gain], at, 0, fade);
        fall(sweep, freqs, at, cut.low, fade);
        stopAt(at + fade * 8);
      },
      choke(t, seconds) {
        if (note.end <= t) return;
        const at = Math.max(t, time);
        gate.gain.setValueAtTime(1, at);
        gate.gain.linearRampToValueAtTime(0, at + seconds);
        ended = true;
        stopAt(at + seconds + 0.005);
      },
      glide(t, to, seconds) {
        // from where the last slide left it: `midi` is the note it stands on
        pitch.offset.cancelScheduledValues(t);
        pitch.offset.setValueAtTime(cents + (note.midi - midi) * 100, t);
        pitch.offset.linearRampToValueAtTime(cents + (to - midi) * 100, t + seconds);
        note.midi = to;
      },
    };
    pitch.onended = () => {
      if (offline) return;
      // a note can ring on after its voice was freed (the graph was rebuilt): what fed it is apart already, and saying so again throws
      const unplug = (f: () => void) => { try { f(); } catch { /* not connected any more */ } };
      gate.disconnect();
      lp.forEach((f) => unplug(() => drift?.g.disconnect(f.detune)));
      if (vib) unplug(() => vibrato?.g.disconnect(vib));
      undo.forEach(unplug);
    };
    last = { midi, time };
    sounding = sounding.filter((n) => n.end > time);
    while (sounding.length >= MAX_NOTES) sounding.shift()!.choke(time, 0.01);
    sounding.push(note);
    return note;
  };

  const releaseHeld = (time: number) => {
    held?.release(time);
    held = null;
    down.forEach((n) => n.release(time));
    down.clear();
  };
  const lift = (time: number, notes: number[]) => notes.forEach((n) => {
    down.get(n)?.release(time);
    down.delete(n);
  });
  /** a mono instrument has one note: a new one takes over from whatever still rings */
  const takeOver = (time: number) => {
    if (!mono) return;
    sounding.forEach((n) => n.choke(time, 0.008));
    held = null;
    down.clear();
  };

  return {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      const list = mono ? [notes[0] ?? ref] : notes;
      if (!list.length) return;
      const gate = o.gate ?? filter.toSeconds(mono ? '16n' : '8n');
      if (mono && o.slide && held) {
        held.glide(time, list[0] + p.tune, Math.max(s.glide, GLIDE));
        if (last) last = { midi: list[0] + p.tune, time };
        if (!o.hold) { held.release(time + (o.gate ?? GATE_16TH)); held = null; }
        return;
      }
      takeOver(time);
      const made = list.map((n) => play(time, vel, n + p.tune, p));
      if (mono && o.hold) held = made[0];
      else made.forEach((n) => n.release(time + gate));
    },
    press(time, vel, notes) {
      if (mono) takeOver(time);
      else lift(time, notes);
      filter.frequency.setValueAtTime(toneHz(base.tone), time);
      (mono ? notes.slice(0, 1) : notes).forEach((n) => down.set(n, play(time, vel, n + base.tune, base)));
    },
    lift,
    releaseHeld,
    cut(time) {
      sounding.forEach((n) => n.choke(time, 0.06));
      held = null;
      down.clear();
    },
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(p.tone);
    },
    respec(cfg) {
      if (!isRich(cfg) || cfg.kind !== c.kind) return false;
      const next = synthSpec(cfg);
      if (sharedSig(next) !== sharedSig(s)) return false;
      if (next.cutoff !== s.cutoff) sounding.forEach((n) => n.tilt(next.cutoff, ctx.currentTime));
      if (next.wave !== s.wave || next.table !== s.table || next.wave2 !== s.wave2) {
        sounding = sounding.filter((n) => n.end > ctx.currentTime);
        sounding.forEach((n) => n.rewave(next));
      }
      if (next.chorus !== s.chorus) ensemble?.set(next.chorus);
      s = next;
      ready();
      copies = unisonVoices(s.unison, s.detune, s.width);
      return true;
    },
    dispose() {
      ensemble?.dispose();
      [drift, vibrato, pulse, scan].forEach((l) => { l?.o.stop(); l?.g.disconnect(); });
      sounding.forEach((n) => { if (n.end === Infinity) n.release(ctx.currentTime); });
      out.disconnect();
      shaper?.disconnect();
      filter.dispose();
    },
  };
}

/** Two short delays that lengthen and shorten against each other, one for each side: one oscillator becomes a section of them. */
function ensembleInto(ctx: Tone.BaseContext, to: Tone.ToneAudioNode, amount: number) {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const sides = ctx.createChannelMerger(2);
  const levels = (a: number) => { const all = 1 / Math.hypot(1, a * 0.75); return [all, all * a * 0.85]; };
  [dry.gain.value, wet.gain.value] = levels(amount);
  const lfo = ctx.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.value = 0.55;
  const mono = ctx.createGain();
  mono.channelCount = 1;
  mono.channelCountMode = 'explicit';
  input.connect(mono);
  [0.0042, 0.0061].forEach((seconds, ch) => {
    const d = ctx.createDelay(0.05);
    const depth = ctx.createGain();
    d.delayTime.value = seconds;
    depth.gain.value = ch ? -0.0017 : 0.0017;
    lfo.connect(depth).connect(d.delayTime);
    mono.connect(d);
    d.connect(sides, 0, ch);
  });
  sides.connect(wet);
  input.connect(dry);
  Tone.connect(dry, to);
  Tone.connect(wet, to);
  lfo.start();
  const set = (a: number) => levels(a).forEach((v, i) => (i ? wet : dry).gain.setTargetAtTime(v, ctx.currentTime, 0.02));
  return { input, set, dispose() { lfo.stop(); lfo.disconnect(); input.disconnect(); } };
}

/** A computed buffer on the clock: `start` may lie a little in the past, then it is entered where it would be by now. */
function playBuffer(ctx: Tone.BaseContext, buf: AudioBuffer, at: number, rate: number, to: AudioNode) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const gate = ctx.createGain();
  src.connect(gate);
  gate.connect(to);
  const late = Math.max(0, ctx.currentTime - at);
  src.start(at + late, late * rate);
  if (!(ctx instanceof Tone.OfflineContext)) src.onended = () => gate.disconnect();
  return { src, gate, ends: at + buf.duration / rate };
}

/** Bells, bars and strings (tones.ts): a buffer every few semitones, played at the right speed. */
function struck(c: ToneCfg): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const ctx = filter.context;
  const out = ctx.createGain();
  // evened out against the voices these stand beside
  out.gain.value = c.kind === 'bell' ? 0.36 : c.kind === 'chord' ? 1.15 * Math.pow(10, c.level / 20) : c.kind === 'lead' ? 1.2 : 0.75;
  Tone.connect(out, filter);
  const mono = c.kind === 'bass' || c.kind === 'lead';
  const sig = JSON.stringify(c);
  let base = defaultParams();
  let sounding: ReturnType<typeof playBuffer>[] = [];
  const note = (root: number, layer: number, d: number) => kept(`${sig}|${d}|${root}|${layer}|${ctx.sampleRate}`, ctx, () => renderTone(c, root, layer, decayFactor(d), ctx.sampleRate));
  const near = (decay: number) => Math.round(decay * 20) / 20;
  let warm: ReturnType<typeof setTimeout> | undefined;
  if (!(ctx instanceof Tone.OfflineContext)) {
    // the two octaves this kind mostly plays, ahead of time, one note per task
    const from = rootOf(c.kind === 'bass' ? 28 : c.kind === 'chord' ? 51 : 60);
    let i = 0;
    const next = () => {
      if (i > 24 / ROOT_STEP) return;
      note(from + i * ROOT_STEP, TONE_LAYERS - 1, near(base.decay));
      i++;
      warm = setTimeout(next, 8);
    };
    warm = setTimeout(next, 60);
  }
  const end = (n: ReturnType<typeof playBuffer>, t: number, seconds: number) => {
    n.gate.gain.setTargetAtTime(0, t, seconds / 5);
    n.src.stop(t + seconds * 1.6);
  };
  return {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      const d = near(p.decay);
      sounding = sounding.filter((n) => n.ends > time);
      // a string under one finger: the new note stops the old one
      if (mono) { sounding.forEach((n) => end(n, time, 0.02)); sounding = []; }
      for (const m of mono ? notes.slice(0, 1) : notes) {
        const midi = Math.min(114, Math.max(12, m + p.tune));
        const root = rootOf(midi);
        const buf = note(root, toneLayer(vel), d);
        while (sounding.length >= MAX_NOTES) end(sounding.shift()!, time, 0.03);
        const n = playBuffer(ctx, buf, time, Math.pow(2, (midi - root) / 12), out);
        n.gate.gain.setValueAtTime(vel, time);
        sounding.push(n);
      }
    },
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(p.tone);
    },
    dispose() {
      clearTimeout(warm);
      out.disconnect();
      filter.dispose();
    },
  };
}

/** Seconds an acid note can wait for the slide that ends it, and for the key that is held down. */
const ACID_HOLD = 1;
const ACID_KEY = 2.5;

/** The acid machine (acid.ts). It never starts afresh: a new note, a slide or a release goes on from the state it is in. */
function acid(c: BassCfg): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const ctx = filter.context;
  const sr = ctx.sampleRate;
  const out = ctx.createGain();
  out.gain.value = 0.85;
  Tone.connect(out, filter);
  let base = defaultParams();
  let now: { from: number; states: AcidState[]; node: ReturnType<typeof playBuffer>; midi: number; accent: number; spec: AcidSpec; open: boolean } | null = null;
  let pressed: number | null = null;
  let pressing = false;

  const go = (time: number, midi: number, accent: number, spec: AcidSpec, gate: number, slide: boolean, open = false) => {
    // the last saved state before `time`; what it was playing stops there and this goes on
    let at = time;
    let state = acidState(midi);
    if (now && time > now.from) {
      const i = Math.floor(((time - now.from) * sr) / SNAP + 1e-6);
      if (i < now.states.length) {
        state = now.states[i];
        at = now.from + (i * SNAP) / sr;
        if (!slide) state = { ...state, y: [...state.y], env: 1, pitch: midi };
      }
    }
    if (now && now.node.ends > at) now.node.src.stop(Math.max(at, ctx.currentTime));
    const r = renderAcid(spec, state, midi, accent, Math.round((gate + time - at) * sr), Math.ceil((gate + 0.06 + time - at) * sr), sr);
    const buf = ctx.createBuffer(1, r.out.length, sr);
    buf.copyToChannel(r.out, 0);
    now = { from: at, states: r.states, node: playBuffer(ctx, buf, at, 1, out), midi, accent, spec, open };
  };
  const specOf = (p: SoundParams): AcidSpec => ({
    square: c.osc === 'square',
    // the brightness knob is this machine's cutoff
    cutoff: c.base * Math.pow(2, (p.tone - 1) * 2),
    octaves: c.octaves,
    resonance: Math.min(1.1, c.Q / 11),
    decay: c.decay * decayFactor(p.decay),
    drive: c.drive ?? 0,
  });
  const releaseHeld = (time: number) => {
    if (now?.open) go(time, now.midi, now.accent, now.spec, 0, true);
    pressed = null;
  };
  const voice: Voice = {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(Math.min(1, p.tone + 0.25)), time);
      const midi = Math.min(108, Math.max(12, (notes[0] ?? 36) + p.tune));
      go(time, midi, vel * vel, specOf(p), o.hold ? (o.gate ? o.gate * 1.1 : pressing ? ACID_KEY : ACID_HOLD) : o.gate ?? GATE_16TH, !!o.slide && !!now?.open, o.hold);
    },
    press(time, vel, notes) {
      pressing = true;
      voice.trigger(time, vel, notes, { hold: true });
      pressing = false;
      pressed = notes[0] ?? null;
    },
    lift: (time, notes) => { if (pressed === (notes[0] ?? null)) releaseHeld(time); },
    releaseHeld,
    setParams(p) {
      base = p;
      filter.frequency.value = toneHz(Math.min(1, p.tone + 0.25));
    },
    dispose() {
      out.disconnect();
      filter.dispose();
    },
  };
  return voice;
}

/** `preset` is a built-in preset id, or a ready-made patch (an evolved sound). */
export function createVoice(kind: TrackKind, preset: string | VoiceConfig, source: SamplerSource): Voice {
  const cfg = typeof preset === 'string' ? getPreset(kind, preset).config : preset;
  if ((cfg.kind === 'kick' || cfg.kind === 'snare' || cfg.kind === 'hat') && (cfg.model ?? 0) >= 0.5) return modelled(cfg);
  if (isTone(cfg)) return struck(cfg as ToneCfg);
  if (cfg.kind === 'bass' && (cfg.model ?? 0) >= 0.5 && (cfg.acid ?? 0) >= 0.5) return acid(cfg);
  if ((cfg.kind === 'bass' || cfg.kind === 'lead' || cfg.kind === 'chord') && (cfg.model ?? 0) >= 0.5) return rich(cfg);
  switch (cfg.kind) {
    case 'kick': return kick(cfg);
    case 'snare':
    case 'hat': return noise(cfg);
    case 'bass': return bass(cfg);
    case 'lead': return lead(cfg);
    case 'chord': return chord(cfg);
    case 'bell': return bell(cfg);
    case 'sampler': return sampler(source);
  }
}
