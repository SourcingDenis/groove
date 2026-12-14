import * as Tone from 'tone';
import { defaultParams, type SoundParams, type TrackKind } from '../model';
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
  /** end a held (legato) note, if any */
  releaseHeld?(time: number): void;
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
  const releaseHeld = (time: number) => {
    held?.release?.(time);
    held = null;
  };
  return {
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
      voices.forEach((v) => v.dispose());
      filter.dispose();
    },
  };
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
  return {
    node: filter,
    trigger(time, vel, notes, o = {}) {
      if (!notes.length) return;
      const p = o.params ?? base;
      filter.frequency.setValueAtTime(toneHz(p.tone), time);
      if (p.decay !== applied.decay) { apply(synth, p); applied = p; }
      synth.triggerAttackRelease(notes.map((n) => hz(n + p.tune)), o.gate ?? gate, time, vel);
    },
    setParams(p) {
      base = p;
      applied = p;
      filter.frequency.value = toneHz(p.tone);
      apply(synth, p);
    },
    dispose() {
      synth.dispose();
      filter.dispose();
    },
  };
}

function sampler(source: SamplerSource): Voice {
  const filter = new Tone.Filter(toneHz(1), 'lowpass');
  let base = defaultParams();
  return {
    node: filter,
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
        onended: () => src.dispose(),
      });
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

function kick(c: KickCfg): Voice {
  // a full 808 tail rings ~1.5 s, so the pool must cover that many hits before a voice is reused
  return pooled(() => {
    const s = new Tone.MembraneSynth({
      pitchDecay: c.pitchDecay,
      octaves: c.octaves,
      oscillator: { type: c.wave },
      envelope: { attack: 0.001, decay: c.decay, sustain: 0, release: 0.1 },
    });
    let tune = 0;
    let gate = c.decay;
    return {
      node: s,
      trigger: (t, v) => s.triggerAttackRelease(hz(c.base + tune), gate, t, v),
      setParams: (p) => {
        tune = p.tune;
        const d = c.decay * decayFactor(p.decay);
        s.envelope.decay = d;
        // hold for the whole decay: the envelope (sustain 0) is some 45 dB down by then, so the release
        // only rounds off the end. A cap at half a second used to chop long 808 tails off at -25 dB.
        gate = d;
      },
      dispose: () => s.dispose(),
    };
  }, 12);
}

function noise(c: NoiseCfg): Voice {
  return pooled(() => {
    const n = new Tone.NoiseSynth({ noise: { type: c.noise }, envelope: { attack: 0.001, decay: c.decay, sustain: 0, release: c.kind === 'hat' ? 0.02 : 0.08 } });
    const hp = new Tone.Filter(c.hp, 'highpass');
    n.connect(hp);
    return {
      node: hp,
      trigger: (t, v) => n.triggerAttackRelease(c.kind === 'hat' ? '32n' : '16n', t, v),
      setParams: (p) => { n.envelope.decay = c.decay * decayFactor(p.decay); },
      dispose: () => { n.dispose(); hp.dispose(); },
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
