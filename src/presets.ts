import { defaultParams, type SoundParams, type TrackKind } from './model';

export interface KickCfg {
  kind: 'kick'; base: number; pitchDecay: number; octaves: number; decay: number; wave: 'sine' | 'triangle';
  /** 0..1 level of the beater click (a few ms of high-passed noise); unset = none */
  click?: number;
  /** 0..1 tanh drive after the body; 0 / unset = clean */
  drive?: number;
  /** output level, linear; unset = 1 (modelled kicks only) */
  gain?: number;
  /** 1 = the modelled voice (engine/drums.ts), 0 / unset = the plain synth (a number so it can evolve) */
  model?: number;
}
export interface NoiseCfg {
  kind: 'snare' | 'hat'; noise: 'white' | 'pink' | 'brown'; decay: number; hp: number;
  /** snare: pitch in Hz of a tonal shell under the noise (0 / unset = noise only) */
  body?: number;
  /** snare: this many quick noise bursts (2 or more) before the tail makes it a clap */
  bursts?: number;
  /** hat: 1 = six detuned square oscillators (the 808 / 909 recipe) instead of plain noise (a number so it can evolve) */
  metal?: number;
  /** output level, linear (evens out voices built differently); unset = 1 */
  gain?: number;
  /** modelled snare: 0 = all shell, 1 = all wires; unset = 0.5 */
  wires?: number;
  /** 1 = the modelled voice (engine/drums.ts), 0 / unset = the plain synth */
  model?: number;
}
export interface BassCfg { kind: 'bass'; osc: 'sine' | 'sawtooth' | 'square' | 'fatsawtooth'; Q: number; base: number; octaves: number; decay: number; sustain: number; release: number }
export interface LeadCfg { kind: 'lead'; osc: 'square' | 'sawtooth' | 'triangle'; Q: number; base: number; octaves: number; sustain: number; release: number; portamento: number }
export interface ChordCfg { kind: 'chord'; osc: 'sawtooth' | 'triangle' | 'square' | 'fatsawtooth'; attack: number; decay: number; sustain: number; release: number; level: number }
export interface BellCfg { kind: 'bell'; harmonicity: number; modulationIndex: number; decay: number; release: number; modulation: 'square' | 'sine' }
export interface SamplerCfg { kind: 'sampler' }

export type VoiceConfig = KickCfg | NoiseCfg | BassCfg | LeadCfg | ChordCfg | BellCfg | SamplerCfg;

export interface Preset {
  id: string;
  name: string;
  config: VoiceConfig;
  /** macro values the preset starts with (the rest stay at their defaults) */
  params?: Partial<SoundParams>;
}

/** A user-saved sound: a built-in preset plus the macro values and arp it was saved with. */
export interface UserPreset {
  id: string;
  kind: TrackKind;
  name: string;
  preset: string;
  params: SoundParams;
  arp: string;
  /** an evolved patch saved with the sound; replaces `preset`'s voice */
  config?: VoiceConfig;
}

/** Drum kits swap kick, snare and hat together; the preset ids below match the kit ids. */
export const KITS = [
  { id: '808x', name: '808+' },
  { id: '909x', name: '909+' },
  { id: '808', name: '808' },
  { id: '909', name: '909' },
  { id: 'lofi', name: 'Lo-fi' },
  { id: 'tech', name: 'Techno' },
] as const;

export const PRESETS: Record<TrackKind, Preset[]> = {
  kick: [
    { id: '808', name: '808', config: { kind: 'kick', base: 24, pitchDecay: 0.03, octaves: 3, decay: 0.9, wave: 'sine' } },
    { id: '909', name: '909', config: { kind: 'kick', base: 27, pitchDecay: 0.05, octaves: 6, decay: 0.32, wave: 'sine' } },
    { id: 'lofi', name: 'Lo-fi', config: { kind: 'kick', base: 26, pitchDecay: 0.04, octaves: 4, decay: 0.22, wave: 'triangle' }, params: { tone: 0.6 } },
    // a tight techno kick: fast pitch drop, a beater click, a little drive so it survives a club system
    { id: 'tech', name: 'Techno', config: { kind: 'kick', base: 29, pitchDecay: 0.035, octaves: 5, decay: 0.3, wave: 'sine', click: 0.45, drive: 0.35 } },
    // hard techno / industrial: long distorted body, loud click
    { id: 'hard', name: 'Hard', config: { kind: 'kick', base: 31, pitchDecay: 0.028, octaves: 6, decay: 0.42, wave: 'sine', click: 0.7, drive: 0.85 } },
    // a long, low, almost unclipped kick to put under reverb for the rumble
    { id: 'sub', name: 'Sub', config: { kind: 'kick', base: 25, pitchDecay: 0.05, octaves: 3, decay: 0.55, wave: 'sine', click: 0.12, drive: 0.15 } },
    // modelled (engine/drums.ts): a harder hit is brighter, and repeats differ slightly
    { id: '808x', name: '808+', config: { kind: 'kick', base: 30, pitchDecay: 0.022, octaves: 3.6, decay: 0.95, wave: 'sine', click: 0.2, drive: 0.12, gain: 0.78, model: 1 } },
    { id: '909x', name: '909+', config: { kind: 'kick', base: 31.5, pitchDecay: 0.03, octaves: 5.2, decay: 0.4, wave: 'sine', click: 0.45, drive: 0.3, gain: 0.86, model: 1 } },
  ],
  snare: [
    { id: '808', name: '808', config: { kind: 'snare', noise: 'pink', decay: 0.22, hp: 500 } },
    { id: '909', name: '909', config: { kind: 'snare', noise: 'white', decay: 0.16, hp: 900 } },
    { id: 'lofi', name: 'Lo-fi', config: { kind: 'snare', noise: 'brown', decay: 0.2, hp: 250 }, params: { tone: 0.55 } },
    { id: 'tech', name: 'Techno', config: { kind: 'snare', noise: 'white', decay: 0.14, hp: 1100, body: 190, gain: 0.6 } },
    { id: 'clap', name: 'Clap', config: { kind: 'snare', noise: 'white', decay: 0.2, hp: 1000, bursts: 3, gain: 2.1 } },
    { id: 'rim', name: 'Rim', config: { kind: 'snare', noise: 'white', decay: 0.045, hp: 1600, body: 430, gain: 0.65 } },
    { id: '808x', name: '808+', config: { kind: 'snare', noise: 'white', decay: 0.24, hp: 1300, body: 182, wires: 0.42, gain: 0.62, model: 1 } },
    { id: '909x', name: '909+', config: { kind: 'snare', noise: 'white', decay: 0.26, hp: 900, body: 205, wires: 0.66, gain: 0.68, model: 1 } },
    { id: 'clapx', name: 'Clap+', config: { kind: 'snare', noise: 'white', decay: 0.3, hp: 1050, bursts: 4, gain: 0.72, model: 1 } },
  ],
  hat: [
    { id: '808', name: '808', config: { kind: 'hat', noise: 'white', decay: 0.05, hp: 8000 } },
    { id: '909', name: '909', config: { kind: 'hat', noise: 'white', decay: 0.07, hp: 7000 } },
    { id: 'lofi', name: 'Lo-fi', config: { kind: 'hat', noise: 'pink', decay: 0.045, hp: 4500 }, params: { tone: 0.7 } },
    { id: 'tech', name: 'Techno', config: { kind: 'hat', noise: 'white', decay: 0.04, hp: 7500, metal: 1, gain: 2.3 } },
    // put it on its own track on the off-beat (the closed hat keeps the 16ths)
    { id: 'open', name: 'Open', config: { kind: 'hat', noise: 'white', decay: 0.28, hp: 6500, metal: 1, gain: 2.3 } },
    { id: '808x', name: '808+', config: { kind: 'hat', noise: 'white', decay: 0.075, hp: 6500, metal: 1, gain: 0.92, model: 1 } },
    { id: '909x', name: '909+', config: { kind: 'hat', noise: 'white', decay: 0.085, hp: 6000, metal: 0, gain: 0.92, model: 1 } },
    { id: 'openx', name: 'Open+', config: { kind: 'hat', noise: 'white', decay: 0.4, hp: 6000, metal: 0, gain: 0.92, model: 1 } },
  ],
  bass: [
    { id: 'saw', name: 'Saw', config: { kind: 'bass', osc: 'sawtooth', Q: 2, base: 120, octaves: 3, decay: 0.2, sustain: 0.35, release: 0.15 } },
    { id: 'sub', name: 'Sub', config: { kind: 'bass', osc: 'sine', Q: 0.5, base: 400, octaves: 1, decay: 0.3, sustain: 0.8, release: 0.2 } },
    { id: 'reese', name: 'Reese', config: { kind: 'bass', osc: 'fatsawtooth', Q: 3, base: 150, octaves: 2, decay: 0.3, sustain: 0.7, release: 0.2 } },
    { id: 'pluck', name: 'Pluck', config: { kind: 'bass', osc: 'square', Q: 4, base: 200, octaves: 3, decay: 0.12, sustain: 0, release: 0.08 } },
    { id: 'acid', name: 'Acid', config: { kind: 'bass', osc: 'sawtooth', Q: 12, base: 180, octaves: 4, decay: 0.15, sustain: 0.2, release: 0.1 } },
    // the offbeat techno bass: dark, short, almost no filter movement
    { id: 'offbeat', name: 'Offbeat', config: { kind: 'bass', osc: 'sawtooth', Q: 1.5, base: 90, octaves: 1.2, decay: 0.1, sustain: 0.05, release: 0.06 } },
    // industrial / EBM: a square with a hard, resonant bite
    { id: 'ebm', name: 'EBM', config: { kind: 'bass', osc: 'square', Q: 7, base: 140, octaves: 3.5, decay: 0.09, sustain: 0.12, release: 0.05 } },
  ],
  lead: [
    { id: 'square', name: 'Square', config: { kind: 'lead', osc: 'square', Q: 3, base: 500, octaves: 3, sustain: 0.5, release: 0.2, portamento: 0.02 } },
    { id: 'saw', name: 'Saw', config: { kind: 'lead', osc: 'sawtooth', Q: 2, base: 800, octaves: 3, sustain: 0.6, release: 0.25, portamento: 0.03 } },
    { id: 'soft', name: 'Soft', config: { kind: 'lead', osc: 'triangle', Q: 1, base: 1200, octaves: 2, sustain: 0.7, release: 0.3, portamento: 0.05 } },
  ],
  chord: [
    { id: 'pad', name: 'Pad', config: { kind: 'chord', osc: 'sawtooth', attack: 0.02, decay: 0.3, sustain: 0.4, release: 0.5, level: -8 } },
    { id: 'keys', name: 'Keys', config: { kind: 'chord', osc: 'triangle', attack: 0.005, decay: 0.35, sustain: 0.1, release: 0.3, level: -4 } },
    { id: 'organ', name: 'Organ', config: { kind: 'chord', osc: 'square', attack: 0.01, decay: 0.05, sustain: 0.8, release: 0.15, level: -12 } },
    // the dub-techno stab: a soft, short chord meant for a long dark delay
    { id: 'stab', name: 'Dub stab', config: { kind: 'chord', osc: 'fatsawtooth', attack: 0.004, decay: 0.14, sustain: 0, release: 0.12, level: -10 }, params: { tone: 0.42 } },
  ],
  bell: [
    { id: 'bell', name: 'Bell', config: { kind: 'bell', harmonicity: 3.01, modulationIndex: 14, decay: 0.8, release: 1.2, modulation: 'square' } },
    { id: 'marimba', name: 'Marimba', config: { kind: 'bell', harmonicity: 5, modulationIndex: 4, decay: 0.35, release: 0.4, modulation: 'sine' } },
    { id: 'glass', name: 'Glass', config: { kind: 'bell', harmonicity: 1.5, modulationIndex: 8, decay: 1.4, release: 1.8, modulation: 'sine' } },
  ],
  sampler: [{ id: 'default', name: 'Sampler', config: { kind: 'sampler' } }],
};

export function getPreset(kind: TrackKind, id: string): Preset {
  return PRESETS[kind].find((p) => p.id === id) ?? PRESETS[kind][0];
}

/** Macro values a preset starts with. */
/** What the knobs of a track go back to: the settings of its preset. */
export const macroDefaults = (t: { kind: TrackKind; preset: string }): SoundParams => {
  const p = PRESETS[t.kind]?.find((x) => x.id === t.preset);
  return p ? presetParams(p) : defaultParams();
};
export const presetParams = (p: Preset): SoundParams => ({ ...defaultParams(), ...p.params });

/** The slowest-decaying setting of the decay macro stretches a sound this much (`decayFactor` in engine/instruments.ts at 1). */
export const MAX_DECAY_STRETCH = 1.75;
/** A voice's envelope reaches silence about this many times its `decay` setting after it starts. */
export const DECAY_RING = 1.2;

/**
 * Seconds a voice of this patch keeps sounding after its note ends, at the longest decay setting.
 * An old voice is freed only after this, so swapping a preset never cuts the previous sound's tail.
 */
export function ringSeconds(cfg: VoiceConfig): number {
  const s = MAX_DECAY_STRETCH;
  switch (cfg.kind) {
    case 'kick': return cfg.decay * s * DECAY_RING + 0.1;
    case 'snare':
    case 'hat': return cfg.decay * s * DECAY_RING + 0.1;
    case 'bass': return cfg.decay * s * DECAY_RING + cfg.release;
    case 'lead': return 0.15 * s * DECAY_RING + cfg.release;
    case 'chord': return cfg.decay * s * DECAY_RING + cfg.release * s;
    case 'bell': return cfg.decay * s * DECAY_RING + cfg.release * s;
    case 'sampler': return 0;
  }
}
