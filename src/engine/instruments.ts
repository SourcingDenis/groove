import * as Tone from 'tone';
import { defaultParams, type SoundParams, type TrackKind } from '../model';
import { renderDrum, VARIANTS, VEL_LAYERS, velLayer, type DrumCfg } from './drums';
import { getPreset, type VoiceConfig, type BassCfg, type BellCfg, type ChordCfg, type KickCfg, type LeadCfg, type NoiseCfg } from '../presets';

/** How one hit differs from a plain trigger. */
export interface HitOpts {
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
  /** ends hits that would ring on by themselves: a long sample */
  cut?(time: number): void;
  setParams(p: SoundParams): void;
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
  (): { buffer: AudioBuffer | null; slices: number };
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
      const { buffer, slices } = source();
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (!buffer) return;
      const n = Math.max(1, slices);
      const idx = Math.min(n - 1, Math.max(0, notes[0] ?? 0));
      const sliceDur = buffer.duration / n;
      const gate = Math.min(1, 0.1 + p.decay * 1.8) * sliceDur;
      // Tone.Offline restores the global context once rendering starts, so a source created
      // inside a transport callback must be told which context it belongs to.
      const src: Tone.ToneBufferSource = new Tone.ToneBufferSource({
        context: filter.context,
        url: buffer,
        playbackRate: Math.pow(2, p.tune / 12),
        fadeIn: 0.002,
        fadeOut: 0.01,
        onended: () => { sounding.delete(src); src.dispose(); },
      });
      sounding.add(src);
      src.connect(filter);
      src.start(time, idx * sliceDur, gate, vel);
    },
    setParams(next) {
      base = next;
      filter.frequency.value = toneHz(next.tone);
    },
    dispose: () => filter.dispose(),
  };
}

/** Rendered hits by patch, decay, layer, take and rate: shared by the sequencer's voice, the live one and renders. */
const hits = new Map<string, AudioBuffer>();
const HITS_MAX_SAMPLES = 6_000_000; // ~24 MB
let hitSamples = 0;

function drumHit(c: DrumCfg, sig: string, decay: number, layer: number, variant: number, ctx: Tone.BaseContext): AudioBuffer {
  // 20 positions of the decay knob are enough, and an automated one does not render anew on every step
  const d = Math.round(decay * 20) / 20;
  const key = `${sig}|${d}|${layer}|${variant}|${ctx.sampleRate}`;
  let buf = hits.get(key);
  if (buf) hits.delete(key); // put back at the end: the oldest go first
  else {
    const data = renderDrum(c, decayFactor(d), layer, variant, ctx.sampleRate);
    buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    hitSamples += data.length;
  }
  hits.set(key, buf);
  for (const [k, b] of hits) {
    if (hitSamples <= HITS_MAX_SAMPLES || k === key) break;
    hits.delete(k);
    hitSamples -= b.length;
  }
  return buf;
}

/** The modelled drums (drums.ts): ready-made hits, a brighter one for a harder strike and never the same take twice running. */
function modelled(c: DrumCfg): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  const sig = JSON.stringify(c);
  let base = defaultParams();
  let take = 0;
  let last: Tone.ToneBufferSource | null = null;
  let warm: ReturnType<typeof setTimeout> | undefined;
  if (!(filter.context instanceof Tone.OfflineContext)) {
    // render ahead, one hit per task, so that the first bar finds them ready and the screen never waits
    let i = 0;
    const next = () => {
      if (i >= VEL_LAYERS * VARIANTS) return;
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
      take = (take + 1) % VARIANTS;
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

/** `preset` is a built-in preset id, or a ready-made patch (an evolved sound). */
export function createVoice(kind: TrackKind, preset: string | VoiceConfig, source: SamplerSource): Voice {
  const cfg = typeof preset === 'string' ? getPreset(kind, preset).config : preset;
  if ((cfg.kind === 'kick' || cfg.kind === 'snare' || cfg.kind === 'hat') && (cfg.model ?? 0) >= 0.5) return modelled(cfg);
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
