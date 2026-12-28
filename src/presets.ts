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
  /** modelled only. On a snare: 0 = a snare or a clap, 1 = a tom or a conga. On a hat: 0 = a hat, 1 = a shaker, 2 = a cowbell, 3 = a cymbal */
  type?: number;
  /** 1 = the modelled voice (engine/drums.ts), 0 / unset = the plain synth */
  model?: number;
}
/** Knobs every modelled synth has (engine/synth.ts). All are off when unset, so a sound saved before them stays as it was. */
export interface SynthExtras {
  /** a wave drawn by hand, instead of `osc` (engine/drawn.ts) */
  drawn?: string;
  /** 0..1 how far each note starts from another wave, and which one (`TABLES` in engine/synth.ts) */
  morph?: number; table?: number;
  /** 0..1 the wave keeps travelling between the two while the note lasts */
  scan?: number;
  /** 0..1 pulse width that moves by itself */
  pwm?: number;
  /** 0..1 wavefolder before the filter: opens with the note, then closes */
  fold?: number;
  /** 0..1 frequency modulation by a sine at `ratio` times the note */
  fm?: number; ratio?: number;
  /** 0 = low-pass, 1 = band-pass, 2 = high-pass */
  ftype?: number;
  /** 0..1 old analogue: notes, copies and filters are a little off, each time differently */
  age?: number;
  /** 0..1 a slow two-sided ensemble after everything */
  chorus?: number;
  /** a second oscillator: its level, its wave (`WAVES2` in engine/synth.ts), how many semitones away, and 0..1 how far it rings the first */
  osc2?: number; wave2?: number; semi?: number; ring?: number;
  /** a computed sample under the note: which (`TEXTURES` in engine/textures.ts) and how loud */
  layer?: number; lmix?: number;
  /** seconds: the filter closes in its own time, not with the note */
  fdecay?: number;
  /** movement that starts with each note: speed in Hz, its shape, and how far it reaches pitch, filter and level */
  lfo?: number; lshape?: number; lpitch?: number; lcut?: number; lamp?: number;
}
export interface BassCfg extends SynthExtras {
  kind: 'bass'; osc: 'sine' | 'sawtooth' | 'square' | 'fatsawtooth'; Q: number; base: number; octaves: number; decay: number; sustain: number; release: number;
  /** 1 = the modelled synth (engine/synth.ts), 0 / unset = the plain one. The knobs below belong to it. */
  model?: number;
  /** 1..7 detuned copies, `detune` cents apart at the edges, spread over `width` 0..1 of the stereo field */
  unison?: number; detune?: number; width?: number;
  /** 0..1 tanh drive */
  drive?: number;
  /** 0..1 a sine an octave below */
  sub?: number;
  /** 1 = the overdriven diode filter of an acid machine (engine/acid.ts) */
  acid?: number;
  /** 1 = a plucked string (engine/tones.ts) */
  string?: number;
  attack?: number;
}
export interface LeadCfg extends SynthExtras {
  kind: 'lead'; osc: 'square' | 'sawtooth' | 'triangle'; Q: number; base: number; octaves: number; sustain: number; release: number; portamento: number;
  /** 1 = the modelled synth (engine/synth.ts), 0 / unset = the plain one. The knobs below belong to it. */
  model?: number;
  /** 1..7 detuned copies, `detune` cents apart at the edges, spread over `width` 0..1 of the stereo field */
  unison?: number; detune?: number; width?: number;
  /** 0..1 tanh drive */
  drive?: number;
  /** cents of vibrato, coming in on held notes */
  vibrato?: number;
  /** 1 = a plucked string (engine/tones.ts) */
  string?: number;
  attack?: number; decay?: number;
}
export interface ChordCfg extends SynthExtras {
  kind: 'chord'; osc: 'sawtooth' | 'triangle' | 'square' | 'fatsawtooth'; attack: number; decay: number; sustain: number; release: number; level: number;
  /** 1 = the modelled synth (engine/synth.ts), 0 / unset = the plain one. The knobs below belong to it. */
  model?: number;
  /** 1..7 detuned copies, `detune` cents apart at the edges, spread over `width` 0..1 of the stereo field */
  unison?: number; detune?: number; width?: number;
  /** 0..1 tanh drive */
  drive?: number;
  /** the filter: where it rests (Hz), how far a hit opens it (octaves), its resonance, and its slow drift (octaves) */
  base?: number; octaves?: number; Q?: number; drift?: number;
  /** 0..1 a short bell partial at the start of the note (electric piano) */
  tine?: number;
  /** 1 = a plucked string (engine/tones.ts) */
  string?: number;
}
export interface BellCfg {
  kind: 'bell'; harmonicity: number; modulationIndex: number; decay: number; release: number; modulation: 'square' | 'sine';
  /** 1 = a struck body (engine/tones.ts), 0 / unset = the plain FM synth. The knobs below belong to it. */
  model?: number;
  /** what is struck: 0 = a cast bell, 1 = a wooden bar, 2 = glass, 3 = a metal tongue */
  material?: number;
  /** 0..1 upper partials, the knock of the mallet, and how much the two sides beat against each other */
  bright?: number; strike?: number; shimmer?: number;
}
export interface SamplerCfg { kind: 'sampler' }

export type VoiceConfig = KickCfg | NoiseCfg | BassCfg | LeadCfg | ChordCfg | BellCfg | SamplerCfg;

export interface Preset {
  id: string;
  name: string;
  config: VoiceConfig;
  /** macro values the preset starts with (the rest stay at their defaults) */
  params?: Partial<SoundParams>;
  /** the shelf it stands on; none = the ordinary sounds */
  group?: PresetGroup;
}

/** Shelves of the catalogue after the ordinary sounds, in order. */
export const PRESET_GROUPS = [{ id: 'film', label: 'Cinema' }, { id: 'spooky', label: 'Spooky' }] as const;
export type PresetGroup = (typeof PRESET_GROUPS)[number]['id'];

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
  /** a sound made from a sample: its audio in IndexedDB, shared with the projects that use it, so it outlives this entry */
  sample?: string;
  root?: number;
  loop?: boolean;
}

/** Drum kits swap kick, snare and hat together; the preset ids below match the kit ids. */
export const KITS = [
  { id: '808x', name: '808+' },
  { id: '909x', name: '909+' },
  { id: 'techx', name: 'Techno+' },
  { id: 'lofix', name: 'Lo-fi+' },
  { id: '808', name: '808' },
  { id: '909', name: '909' },
  { id: 'lofi', name: 'Lo-fi' },
  { id: 'tech', name: 'Techno' },
  { id: 'cine', name: 'Cinema' },
  { id: 'spook', name: 'Spooky' },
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
    { id: 'techx', name: 'Techno+', config: { kind: 'kick', base: 31, pitchDecay: 0.03, octaves: 5, decay: 0.34, wave: 'sine', click: 0.6, drive: 0.55, gain: 0.95, model: 1 } },
    { id: 'hardx', name: 'Hard+', config: { kind: 'kick', base: 31, pitchDecay: 0.026, octaves: 6.5, decay: 0.5, wave: 'sine', click: 0.8, drive: 1, gain: 1.05, model: 1 } },
    { id: 'deepx', name: 'Deep+', config: { kind: 'kick', base: 29.5, pitchDecay: 0.045, octaves: 3, decay: 0.6, wave: 'sine', click: 0.08, drive: 0.15, gain: 0.8, model: 1 } },
    { id: 'lofix', name: 'Lo-fi+', config: { kind: 'kick', base: 31, pitchDecay: 0.035, octaves: 3.6, decay: 0.26, wave: 'triangle', click: 0.25, drive: 0.5, gain: 0.85, model: 1 }, params: { tone: 0.6 } },
    // for films (PRESET_GROUPS)
    { id: 'cine', name: 'Trailer hit', group: 'film', config: { kind: 'kick', base: 25, pitchDecay: 0.06, octaves: 5, decay: 1, wave: 'sine', click: 0.7, drive: 0.6, gain: 1, model: 1 } },
    { id: 'spook', name: 'Heartbeat', group: 'spooky', config: { kind: 'kick', base: 30, pitchDecay: 0.03, octaves: 1.6, decay: 0.24, wave: 'sine', click: 0, drive: 0.15, gain: 1, model: 1 } },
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
    { id: 'techx', name: 'Techno+', config: { kind: 'snare', noise: 'white', decay: 0.16, hp: 1400, body: 220, wires: 0.6, gain: 0.66, model: 1 } },
    { id: 'rimx', name: 'Rim+', config: { kind: 'snare', noise: 'white', decay: 0.05, hp: 2000, body: 440, wires: 0.25, gain: 0.5, model: 1 } },
    { id: 'lofix', name: 'Lo-fi+', config: { kind: 'snare', noise: 'white', decay: 0.2, hp: 500, body: 190, wires: 0.6, gain: 0.7, model: 1 }, params: { tone: 0.65 } },
    { id: 'tomx', name: 'Tom', config: { kind: 'snare', noise: 'white', decay: 0.4, hp: 900, body: 105, wires: 0.08, gain: 0.85, type: 1, model: 1 } },
    { id: 'congax', name: 'Conga', config: { kind: 'snare', noise: 'white', decay: 0.22, hp: 1500, body: 285, wires: 0.16, gain: 0.7, type: 1, model: 1 } },
    // for films (PRESET_GROUPS)
    { id: 'cine', name: 'Finger snap', group: 'film', config: { kind: 'snare', noise: 'white', decay: 0.07, hp: 1700, bursts: 2, gain: 0.7, model: 1 } },
    { id: 'spook', name: 'Door knock', group: 'spooky', config: { kind: 'snare', noise: 'brown', decay: 0.13, hp: 500, body: 165, wires: 0.12, gain: 0.85, type: 1, model: 1 } },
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
    { id: 'techx', name: 'Techno+', config: { kind: 'hat', noise: 'white', decay: 0.06, hp: 7500, metal: 1, gain: 0.95, model: 1 } },
    { id: 'lofix', name: 'Lo-fi+', config: { kind: 'hat', noise: 'white', decay: 0.07, hp: 4500, metal: 0, gain: 0.95, model: 1 }, params: { tone: 0.78 } },
    // not hats, but played like them: short noises of their own
    { id: 'shakerx', name: 'Shaker', config: { kind: 'hat', noise: 'white', decay: 0.09, hp: 5200, metal: 0, gain: 0.8, type: 1, model: 1 } },
    { id: 'cowbellx', name: 'Cowbell', config: { kind: 'hat', noise: 'white', decay: 0.3, hp: 3000, metal: 1, gain: 0.6, type: 2, model: 1 } },
    { id: 'ridex', name: 'Ride', config: { kind: 'hat', noise: 'white', decay: 1.1, hp: 4200, metal: 1, gain: 0.7, type: 3, model: 1 } },
    { id: 'crashx', name: 'Crash', config: { kind: 'hat', noise: 'white', decay: 1.9, hp: 3000, metal: 0, gain: 0.7, type: 3, model: 1 } },
    // for films (PRESET_GROUPS)
    { id: 'cine', name: 'Clock tick', group: 'film', config: { kind: 'hat', noise: 'white', decay: 0.03, hp: 5200, metal: 1, gain: 0.6, type: 2, model: 1 } },
    { id: 'spook', name: 'Rattle', group: 'spooky', config: { kind: 'hat', noise: 'white', decay: 0.26, hp: 3400, metal: 0, gain: 0.7, type: 1, model: 1 } },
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
    // modelled (engine/synth.ts): stereo unison, a sub, and a filter that opens with the strength of the hit
    { id: 'sawx', name: 'Saw+', config: { kind: 'bass', osc: 'sawtooth', Q: 1.6, base: 130, octaves: 3.4, decay: 0.26, sustain: 0.3, release: 0.09, model: 1, unison: 3, detune: 9, width: 0.45, drive: 0.35, sub: 0.7 } },
    { id: 'subx', name: 'Sub+', config: { kind: 'bass', osc: 'sine', Q: 0.6, base: 220, octaves: 1.2, decay: 0.4, sustain: 0.8, release: 0.12, model: 1, unison: 1, detune: 5, width: 0, drive: 0.5, sub: 0.8 } },
    { id: 'reesex', name: 'Reese+', config: { kind: 'bass', osc: 'sawtooth', Q: 1.2, base: 260, octaves: 1.6, decay: 0.45, sustain: 0.75, release: 0.16, model: 1, unison: 5, detune: 24, width: 0.8, drive: 0.5, sub: 0.7 } },
    { id: 'acidx', name: 'Acid+', config: { kind: 'bass', osc: 'sawtooth', Q: 11, base: 170, octaves: 4, decay: 0.2, sustain: 0.1, release: 0.06, model: 1, unison: 1, detune: 5, width: 0, drive: 0.75, sub: 0 } },
    { id: '808x', name: '808 bass', config: { kind: 'bass', osc: 'sine', Q: 0.6, base: 400, octaves: 1, decay: 0.5, sustain: 0.45, release: 0.2, model: 1, unison: 1, detune: 5, width: 0, drive: 0.7, sub: 0 } },
    { id: 'offbeatx', name: 'Offbeat+', config: { kind: 'bass', osc: 'sawtooth', Q: 1.5, base: 95, octaves: 1.8, decay: 0.14, sustain: 0.06, release: 0.06, model: 1, unison: 1, detune: 6, width: 0, drive: 0.45, sub: 0.8 } },
    { id: 'ebmx', name: 'EBM+', config: { kind: 'bass', osc: 'square', Q: 4.5, base: 150, octaves: 3.4, decay: 0.11, sustain: 0.15, release: 0.05, model: 1, unison: 2, detune: 8, width: 0.3, drive: 0.8, sub: 0.3 } },
    // the filter drives itself (engine/acid.ts): play it with slides and accents
    { id: 'acid303', name: 'Acid 303', config: { kind: 'bass', osc: 'sawtooth', Q: 10.5, base: 300, octaves: 3.7, decay: 0.32, sustain: 0.1, release: 0.05, model: 1, unison: 1, detune: 5, width: 0, drive: 0.45, sub: 0, acid: 1 } },
    { id: 'acidsq', name: 'Acid square', config: { kind: 'bass', osc: 'square', Q: 9.5, base: 210, octaves: 3.8, decay: 0.24, sustain: 0.1, release: 0.05, model: 1, unison: 1, detune: 5, width: 0, drive: 0.7, sub: 0, acid: 1 } },
    // every note moves from one wave into another
    { id: 'growlx', name: 'Growl', config: { kind: 'bass', osc: 'sawtooth', Q: 1.4, base: 420, octaves: 2.4, decay: 0.34, sustain: 0.5, release: 0.1, model: 1, unison: 2, detune: 10, width: 0.4, drive: 0.6, sub: 0.7, morph: 0.9, table: 0 } },
    { id: 'vowelx', name: 'Vowel', config: { kind: 'bass', osc: 'square', Q: 1.2, base: 600, octaves: 1.8, decay: 0.42, sustain: 0.6, release: 0.12, model: 1, unison: 1, detune: 6, width: 0, drive: 0.4, sub: 0.6, morph: 1, table: 1 } },
    { id: 'pickx', name: 'Picked', config: { kind: 'bass', osc: 'sawtooth', Q: 1, base: 600, octaves: 1.8, decay: 0.4, sustain: 0.3, release: 0.1, model: 1, unison: 1, detune: 5, width: 0, drive: 0, sub: 0, string: 1 } },
    // folding, FM, moving wavetables and filters that are not low-passes (engine/synth.ts)
    { id: 'foldx', name: 'Fold', config: { kind: 'bass', osc: 'sine', Q: 1.6, base: 380, octaves: 3, decay: 0.3, sustain: 0.35, release: 0.1, model: 1, unison: 1, detune: 6, width: 0, drive: 0.3, sub: 0.7, fold: 0.7 } },
    { id: 'fmbassx', name: 'FM bass', config: { kind: 'bass', osc: 'sine', Q: 0.8, base: 500, octaves: 3, decay: 0.24, sustain: 0.3, release: 0.09, model: 1, unison: 1, detune: 6, width: 0, drive: 0.25, sub: 0.6, fm: 0.7, ratio: 2 } },
    { id: 'scanx', name: 'Wave scan', config: { kind: 'bass', osc: 'sawtooth', Q: 2, base: 340, octaves: 2, decay: 0.4, sustain: 0.65, release: 0.14, model: 1, unison: 3, detune: 14, width: 0.6, drive: 0.4, sub: 0.7, morph: 0.7, table: 4, scan: 0.8 } },
    // two oscillators, computed samples and movement in every note (engine/textures.ts)
    { id: 'wobblex', name: 'Wobble', config: { kind: 'bass', osc: 'sawtooth', Q: 5, base: 260, octaves: 1.2, decay: 0.4, sustain: 0.8, release: 0.12, model: 1, unison: 3, detune: 16, width: 0.6, drive: 0.5, sub: 0.7, osc2: 0.6, wave2: 4, semi: 0, lfo: 4.1, lcut: 0.55, lshape: 0 } },
    { id: 'beastx', name: 'Beast', config: { kind: 'bass', osc: 'square', Q: 3, base: 420, octaves: 2.2, decay: 0.35, sustain: 0.6, release: 0.14, model: 1, unison: 2, detune: 12, width: 0.4, drive: 0.6, sub: 0.8, fold: 0.4, layer: 0, lmix: 0.6, osc2: 0.5, wave2: 5, semi: 12, fdecay: 0.5 } },
    { id: 'knockx', name: 'Knock bass', config: { kind: 'bass', osc: 'sine', Q: 1, base: 380, octaves: 2, decay: 0.3, sustain: 0.3, release: 0.1, model: 1, unison: 1, detune: 6, width: 0, drive: 0.2, sub: 0.7, layer: 5, lmix: 0.8, fdecay: 0.12 } },
    // a chorus polysynth of 1984: one oscillator per note, a square an octave below it, and a two-sided chorus after everything
    { id: 'poly106bass', name: '106 bass', config: { kind: 'bass', osc: 'sawtooth', Q: 1.8, base: 170, octaves: 2.8, decay: 0.28, sustain: 0.35, release: 0.1, model: 1, unison: 1, detune: 5, width: 0, drive: 0.25, sub: 0.2, osc2: 0.6, wave2: 1, semi: -12, age: 0.1 } },
    { id: 'poly106wide', name: '106 wide', config: { kind: 'bass', osc: 'sawtooth', Q: 1.2, base: 320, octaves: 1.8, decay: 0.45, sustain: 0.7, release: 0.18, model: 1, unison: 1, detune: 5, width: 0, drive: 0.2, sub: 0.4, pwm: 0.7, age: 0.15, chorus: 0.7 } },
    // for films (PRESET_GROUPS)
    { id: 'cinespy', name: 'Spy bass', group: 'film', config: { kind: 'bass', osc: 'sawtooth', Q: 1, base: 420, octaves: 1.8, decay: 0.34, sustain: 0.2, release: 0.1, model: 1, unison: 1, detune: 5, width: 0, drive: 0, sub: 0, string: 1 } },
    { id: 'cinetoe', name: 'Tiptoe', group: 'film', config: { kind: 'bass', osc: 'sine', Q: 1.2, base: 260, octaves: 2.4, decay: 0.14, sustain: 0.05, release: 0.07, model: 1, unison: 1, detune: 5, width: 0, drive: 0.35, sub: 0.4, layer: 5, lmix: 0.5, osc2: 0.35, wave2: 2, semi: 0 } },
    { id: 'cinechase', name: 'Chase engine', group: 'film', config: { kind: 'bass', osc: 'sawtooth', Q: 3, base: 210, octaves: 2.6, decay: 0.12, sustain: 0.25, release: 0.06, model: 1, unison: 2, detune: 9, width: 0.3, drive: 0.7, sub: 0.6, osc2: 0.5, wave2: 1, semi: -12 } },
    { id: 'cinebraam', name: 'Trailer horn', group: 'film', config: { kind: 'bass', osc: 'sawtooth', Q: 1.4, base: 260, octaves: 3, decay: 0.5, sustain: 0.7, release: 0.4, model: 1, unison: 5, detune: 18, width: 0.8, drive: 0.8, sub: 0.7, attack: 0.04, fold: 0.25, osc2: 0.5, wave2: 0, semi: 7, age: 0.3 } },
    { id: 'spookcellar', name: 'Cellar', group: 'spooky', config: { kind: 'bass', osc: 'sine', Q: 1.6, base: 200, octaves: 1.4, decay: 0.5, sustain: 0.8, release: 0.4, model: 1, unison: 1, detune: 6, width: 0, drive: 0.4, sub: 0.8, attack: 0.05, fold: 0.35, layer: 2, lmix: 0.35, lfo: 0.4, lcut: 0.3, lpitch: 0.12, age: 0.6 } },
    { id: 'spookbeast', name: 'Under the bed', group: 'spooky', config: { kind: 'bass', osc: 'sawtooth', Q: 3, base: 300, octaves: 1.6, decay: 0.5, sustain: 0.7, release: 0.3, model: 1, unison: 3, detune: 22, width: 0.5, drive: 0.6, sub: 0.7, morph: 1, table: 1, scan: 0.6, layer: 0, lmix: 0.4, lfo: 6.5, lamp: 0.35 } },
  ],
  lead: [
    { id: 'square', name: 'Square', config: { kind: 'lead', osc: 'square', Q: 3, base: 500, octaves: 3, sustain: 0.5, release: 0.2, portamento: 0.02 } },
    { id: 'saw', name: 'Saw', config: { kind: 'lead', osc: 'sawtooth', Q: 2, base: 800, octaves: 3, sustain: 0.6, release: 0.25, portamento: 0.03 } },
    { id: 'soft', name: 'Soft', config: { kind: 'lead', osc: 'triangle', Q: 1, base: 1200, octaves: 2, sustain: 0.7, release: 0.3, portamento: 0.05 } },
    { id: 'squarex', name: 'Square+', config: { kind: 'lead', osc: 'square', Q: 1.6, base: 600, octaves: 2.8, sustain: 0.55, release: 0.22, portamento: 0.02, model: 1, unison: 3, detune: 8, width: 0.6, drive: 0.25, vibrato: 14 } },
    { id: 'sawx', name: 'Supersaw', config: { kind: 'lead', osc: 'sawtooth', Q: 0.8, base: 1100, octaves: 2.8, sustain: 0.7, release: 0.35, portamento: 0.01, model: 1, unison: 7, detune: 26, width: 1, drive: 0.1, vibrato: 0 } },
    { id: 'softx', name: 'Soft+', config: { kind: 'lead', osc: 'triangle', Q: 0.8, base: 1300, octaves: 1.8, sustain: 0.75, release: 0.4, portamento: 0.06, model: 1, unison: 3, detune: 7, width: 0.7, drive: 0.3, vibrato: 18 } },
    { id: 'pluckx', name: 'Pluck', config: { kind: 'lead', osc: 'sawtooth', Q: 1, base: 1500, octaves: 2, sustain: 0.2, release: 0.3, portamento: 0, model: 1, unison: 1, detune: 6, width: 0.7, drive: 0, vibrato: 0, string: 1 } },
    { id: 'digitalx', name: 'Digital', config: { kind: 'lead', osc: 'square', Q: 1, base: 1300, octaves: 2, sustain: 0.55, release: 0.25, portamento: 0.01, model: 1, unison: 3, detune: 9, width: 0.7, drive: 0.15, vibrato: 8, morph: 0.8, table: 0 } },
    { id: 'pwmx', name: 'Pulse', config: { kind: 'lead', osc: 'sawtooth', Q: 1.2, base: 1000, octaves: 2.4, sustain: 0.65, release: 0.3, portamento: 0.03, model: 1, unison: 2, detune: 7, width: 0.5, drive: 0.1, vibrato: 10, pwm: 0.9, age: 0.35, chorus: 0.4 } },
    { id: 'brutex', name: 'Brute', config: { kind: 'lead', osc: 'sawtooth', Q: 4, base: 700, octaves: 2.6, sustain: 0.6, release: 0.2, portamento: 0.04, model: 1, unison: 1, detune: 6, width: 0, drive: 0.7, vibrato: 12, fold: 0.45, ftype: 1, age: 0.4 } },
    { id: 'wavex', name: 'Wavetable', config: { kind: 'lead', osc: 'sawtooth', Q: 1, base: 1500, octaves: 2, sustain: 0.7, release: 0.35, portamento: 0.01, model: 1, unison: 5, detune: 16, width: 0.9, drive: 0.15, vibrato: 0, morph: 0.9, table: 2, scan: 0.7 } },
    { id: 'flutex', name: 'Glass flute', config: { kind: 'lead', osc: 'triangle', Q: 0.8, base: 1600, octaves: 1.4, sustain: 0.75, release: 0.3, portamento: 0.04, model: 1, unison: 1, detune: 6, width: 0, drive: 0, vibrato: 16, attack: 0.04, layer: 1, lmix: 0.8, chorus: 0.25 } },
    { id: 'alienx', name: 'Alien', config: { kind: 'lead', osc: 'sawtooth', Q: 2, base: 1300, octaves: 2, sustain: 0.6, release: 0.35, portamento: 0.06, model: 1, unison: 2, detune: 10, width: 0.7, drive: 0.25, vibrato: 0, ring: 0.7, osc2: 0.25, wave2: 3, semi: 19, lfo: 5.5, lpitch: 0.15, lshape: 1, chorus: 0.3 } },
    { id: 'fifthx', name: 'Fifth', config: { kind: 'lead', osc: 'sawtooth', Q: 1.4, base: 900, octaves: 2.6, sustain: 0.6, release: 0.25, portamento: 0.03, model: 1, unison: 3, detune: 13, width: 0.7, drive: 0.3, vibrato: 8, osc2: 0.7, wave2: 1, semi: 7, fdecay: 0.4 } },
    // a chorus polysynth of 1984: one oscillator per note, a square an octave below it, and a two-sided chorus after everything
    { id: 'poly106lead', name: '106 lead', config: { kind: 'lead', osc: 'sawtooth', Q: 1.1, base: 1100, octaves: 1.6, sustain: 0.7, release: 0.3, portamento: 0.04, model: 1, unison: 1, detune: 5, width: 0, drive: 0, vibrato: 12, osc2: 0.3, wave2: 1, semi: -12, age: 0.15, chorus: 0.7 } },
    { id: 'poly106pulse', name: '106 pulse', config: { kind: 'lead', osc: 'sawtooth', Q: 1, base: 1500, octaves: 1.4, sustain: 0.75, release: 0.35, portamento: 0.02, model: 1, unison: 1, detune: 5, width: 0, drive: 0, vibrato: 8, pwm: 0.9, age: 0.15, chorus: 1 } },
    // for films (PRESET_GROUPS)
    { id: 'cinetwang', name: 'Spy guitar', group: 'film', config: { kind: 'lead', osc: 'sawtooth', Q: 1.4, base: 700, octaves: 2.8, sustain: 0.35, release: 0.35, portamento: 0.01, model: 1, unison: 1, detune: 5, width: 0, drive: 0.35, vibrato: 6, decay: 0.5, fdecay: 0.22, osc2: 0.3, wave2: 1, semi: 0, layer: 5, lmix: 0.35, lfo: 6.2, lamp: 0.45 } },
    { id: 'cinewhistle', name: 'Whistle', group: 'film', config: { kind: 'lead', osc: 'triangle', Q: 0.7, base: 2200, octaves: 1, sustain: 0.85, release: 0.25, portamento: 0.06, model: 1, unison: 1, detune: 5, width: 0, drive: 0, vibrato: 24, attack: 0.05, layer: 1, lmix: 0.45 } },
    { id: 'cinehorn', name: 'Space horn', group: 'film', config: { kind: 'lead', osc: 'sawtooth', Q: 0.9, base: 520, octaves: 2.2, sustain: 0.7, release: 0.5, portamento: 0.02, model: 1, unison: 3, detune: 9, width: 0.7, drive: 0.2, vibrato: 8, attack: 0.07, decay: 0.6, osc2: 0.45, wave2: 0, semi: -12, chorus: 0.35 } },
    { id: 'cinesax', name: 'Night reed', group: 'film', config: { kind: 'lead', osc: 'square', Q: 1.8, base: 800, octaves: 1.8, sustain: 0.7, release: 0.3, portamento: 0.05, model: 1, unison: 1, detune: 5, width: 0, drive: 0.45, vibrato: 20, attack: 0.04, decay: 0.4, morph: 0.5, table: 1, layer: 1, lmix: 0.35, age: 0.3 } },
    { id: 'cineneon', name: 'Neon arp', group: 'film', config: { kind: 'lead', osc: 'sawtooth', Q: 2.6, base: 650, octaves: 2.8, sustain: 0.2, release: 0.3, portamento: 0, model: 1, unison: 2, detune: 8, width: 0.6, drive: 0.15, vibrato: 0, decay: 0.22, fdecay: 0.16, osc2: 0.5, wave2: 1, semi: -12, age: 0.2, chorus: 0.7 } },
    { id: 'spooktheremin', name: 'Theremin', group: 'spooky', config: { kind: 'lead', osc: 'triangle', Q: 0.7, base: 1500, octaves: 1, sustain: 0.9, release: 0.5, portamento: 0.15, model: 1, unison: 1, detune: 5, width: 0, drive: 0.25, vibrato: 40, attack: 0.09, age: 0.2 } },
    { id: 'spookghost', name: 'Ghost', group: 'spooky', config: { kind: 'lead', osc: 'triangle', Q: 1.6, base: 1200, octaves: 1.2, sustain: 0.8, release: 0.6, portamento: 0.12, model: 1, unison: 3, detune: 20, width: 1, drive: 0, vibrato: 20, attack: 0.16, layer: 0, lmix: 0.8, lfo: 0.7, lpitch: 0.25, lcut: 0.2, chorus: 0.5 } },
    { id: 'spookscream', name: 'Scraped string', group: 'spooky', config: { kind: 'lead', osc: 'sawtooth', Q: 3.5, base: 1700, octaves: 1.6, sustain: 0.6, release: 0.2, portamento: 0.01, model: 1, unison: 4, detune: 32, width: 0.9, drive: 0.3, vibrato: 0, layer: 2, lmix: 0.8, ftype: 1, lfo: 11, lpitch: 0.18, lamp: 0.3 } },
  ],
  chord: [
    { id: 'pad', name: 'Pad', config: { kind: 'chord', osc: 'sawtooth', attack: 0.02, decay: 0.3, sustain: 0.4, release: 0.5, level: -8 } },
    { id: 'keys', name: 'Keys', config: { kind: 'chord', osc: 'triangle', attack: 0.005, decay: 0.35, sustain: 0.1, release: 0.3, level: -4 } },
    { id: 'organ', name: 'Organ', config: { kind: 'chord', osc: 'square', attack: 0.01, decay: 0.05, sustain: 0.8, release: 0.15, level: -12 } },
    // the dub-techno stab: a soft, short chord meant for a long dark delay
    { id: 'stab', name: 'Dub stab', config: { kind: 'chord', osc: 'fatsawtooth', attack: 0.004, decay: 0.14, sustain: 0, release: 0.12, level: -10 }, params: { tone: 0.42 } },
    { id: 'padx', name: 'Pad+', config: { kind: 'chord', osc: 'sawtooth', attack: 0.06, decay: 0.5, sustain: 0.7, release: 0.7, level: -9, model: 1, unison: 5, detune: 15, width: 0.9, drive: 0.1, base: 650, octaves: 1.7, Q: 0.7, drift: 0.5, tine: 0 } },
    { id: 'stringsx', name: 'Strings+', config: { kind: 'chord', osc: 'sawtooth', attack: 0.22, decay: 0.6, sustain: 0.85, release: 1, level: -10, model: 1, unison: 7, detune: 19, width: 1, drive: 0, base: 1500, octaves: 1.1, Q: 0.6, drift: 0.25, tine: 0 } },
    { id: 'epianox', name: 'E-piano', config: { kind: 'chord', osc: 'triangle', attack: 0.004, decay: 0.6, sustain: 0.12, release: 0.35, level: -4, model: 1, unison: 2, detune: 5, width: 0.6, drive: 0.35, base: 700, octaves: 2, Q: 0.6, drift: 0, tine: 0.4 } },
    { id: 'stabx', name: 'Dub stab+', config: { kind: 'chord', osc: 'sawtooth', attack: 0.003, decay: 0.2, sustain: 0, release: 0.14, level: -4, model: 1, unison: 5, detune: 17, width: 0.8, drive: 0.4, base: 380, octaves: 2.4, Q: 2.2, drift: 0.4, tine: 0 } },
    { id: 'ensemblex', name: 'Ensemble', config: { kind: 'chord', osc: 'sawtooth', attack: 0.12, decay: 0.6, sustain: 0.75, release: 0.8, level: -9, model: 1, unison: 1, detune: 6, width: 0, drive: 0, base: 900, octaves: 1.4, Q: 0.8, drift: 0.2, pwm: 0.8, age: 0.4, chorus: 0.9 } },
    { id: 'brassx', name: 'Analog brass', config: { kind: 'chord', osc: 'sawtooth', attack: 0.045, decay: 0.45, sustain: 0.55, release: 0.25, level: -8, model: 1, unison: 2, detune: 9, width: 0.5, drive: 0.25, base: 500, octaves: 2.6, Q: 1, age: 0.6, chorus: 0.3 } },
    { id: 'wavepadx', name: 'Wave pad', config: { kind: 'chord', osc: 'triangle', attack: 0.2, decay: 0.6, sustain: 0.8, release: 1.1, level: -9, model: 1, unison: 3, detune: 11, width: 1, drive: 0, base: 1600, octaves: 1, Q: 0.7, drift: 0.4, morph: 0.8, table: 5, scan: 0.9, chorus: 0.4 } },
    { id: 'fmkeysx', name: 'FM keys', config: { kind: 'chord', osc: 'triangle', attack: 0.003, decay: 0.5, sustain: 0.15, release: 0.4, level: -5, model: 1, unison: 2, detune: 4, width: 0.6, drive: 0.1, base: 2600, octaves: 1, Q: 0.6, fm: 0.55, ratio: 3, chorus: 0.45 } },
    { id: 'choirx', name: 'Choir', config: { kind: 'chord', osc: 'triangle', attack: 0.16, decay: 0.6, sustain: 0.85, release: 1, level: -9, model: 1, unison: 2, detune: 9, width: 0.8, drive: 0, base: 1800, octaves: 0.8, Q: 0.6, layer: 0, lmix: 1, chorus: 0.4, lfo: 4.6, lpitch: 0.08 } },
    { id: 'bowx', name: 'Bowed metal', config: { kind: 'chord', osc: 'triangle', attack: 0.22, decay: 0.6, sustain: 0.8, release: 1.2, level: -10, model: 1, unison: 1, detune: 6, width: 0, drive: 0.1, base: 1500, octaves: 1.2, Q: 0.8, drift: 0.4, layer: 2, lmix: 0.9, osc2: 0.4, wave2: 6, semi: 12 } },
    { id: 'grainx', name: 'Grain cloud', config: { kind: 'chord', osc: 'sawtooth', attack: 0.12, decay: 0.6, sustain: 0.7, release: 1.1, level: -10, model: 1, unison: 3, detune: 12, width: 1, drive: 0, base: 1100, octaves: 1.2, Q: 0.8, drift: 0.3, layer: 3, lmix: 1, lfo: 3, lamp: 0.35, chorus: 0.3 } },
    { id: 'tapex', name: 'Tape keys', config: { kind: 'chord', osc: 'triangle', attack: 0.004, decay: 0.55, sustain: 0.25, release: 0.5, level: -7, model: 1, unison: 2, detune: 5, width: 0.6, drive: 0.3, base: 1100, octaves: 1.2, Q: 0.7, tine: 0.3, layer: 4, lmix: 0.3, age: 0.8, lfo: 0.7, lpitch: 0.12 } },
    { id: 'reversex', name: 'Reverse stab', config: { kind: 'chord', osc: 'sawtooth', attack: 0.004, decay: 0.3, sustain: 0.35, release: 0.3, level: -8, model: 1, unison: 4, detune: 16, width: 1, drive: 0.2, base: 700, octaves: 2.4, Q: 1.4, layer: 7, lmix: 0.8, osc2: 0.4, wave2: 0, semi: 12, fdecay: 0.2 } },
    // a chorus polysynth of 1984: one oscillator per note, a square an octave below it, and a two-sided chorus after everything
    { id: 'poly106pad', name: '106 pad', config: { kind: 'chord', osc: 'sawtooth', attack: 0.16, decay: 0.6, sustain: 0.85, release: 1.1, level: -9, model: 1, unison: 1, detune: 5, width: 0, drive: 0, base: 850, octaves: 1.2, Q: 0.9, osc2: 0.45, wave2: 1, semi: -12, age: 0.15, chorus: 1 } },
    { id: 'poly106strings', name: '106 strings', config: { kind: 'chord', osc: 'sawtooth', attack: 0.12, decay: 0.6, sustain: 0.9, release: 0.9, level: -10, model: 1, unison: 1, detune: 5, width: 0, drive: 0, base: 2200, octaves: 0.7, Q: 0.6, pwm: 0.75, age: 0.15, chorus: 1 } },
    { id: 'poly106brass', name: '106 brass', config: { kind: 'chord', osc: 'sawtooth', attack: 0.03, decay: 0.5, sustain: 0.7, release: 0.22, level: -8, model: 1, unison: 1, detune: 5, width: 0, drive: 0, base: 600, octaves: 2.4, Q: 1.1, fdecay: 0.7, age: 0.2, chorus: 0.6 } },
    { id: 'poly106keys', name: '106 keys', config: { kind: 'chord', osc: 'square', attack: 0.004, decay: 0.6, sustain: 0.3, release: 0.35, level: -8, model: 1, unison: 1, detune: 5, width: 0, drive: 0.15, base: 900, octaves: 1.8, Q: 0.9, fdecay: 0.35, osc2: 0.3, wave2: 0, semi: 12, age: 0.1, chorus: 0.8 } },
    { id: 'poly106stab', name: '106 stab', config: { kind: 'chord', osc: 'sawtooth', attack: 0.003, decay: 0.24, sustain: 0, release: 0.16, level: -6, model: 1, unison: 1, detune: 5, width: 0, drive: 0.35, base: 480, octaves: 2.8, Q: 1.9, fdecay: 0.18, osc2: 0.5, wave2: 1, semi: -12, age: 0.1, chorus: 0.8 } },
    { id: 'poly106sweep', name: '106 sweep', config: { kind: 'chord', osc: 'sawtooth', attack: 0.08, decay: 0.6, sustain: 0.85, release: 1.2, level: -11.5, model: 1, unison: 1, detune: 5, width: 0, drive: 0, base: 450, octaves: 3, Q: 3.5, fdecay: 1.8, osc2: 0.4, wave2: 1, semi: -12, age: 0.15, chorus: 1 } },
    // plucked strings (engine/tones.ts)
    { id: 'harpx', name: 'Harp', config: { kind: 'chord', osc: 'triangle', attack: 0.004, decay: 0.6, sustain: 0, release: 0.5, level: -8, model: 1, base: 1300, octaves: 1.6, Q: 0.7, width: 0.8, string: 1 } },
    { id: 'guitarx', name: 'Nylon', config: { kind: 'chord', osc: 'triangle', attack: 0.003, decay: 0.4, sustain: 0, release: 0.3, level: -8, model: 1, base: 800, octaves: 1.8, Q: 0.7, width: 0.5, string: 1 } },
    { id: 'pizzx', name: 'Pizzicato', config: { kind: 'chord', osc: 'triangle', attack: 0.003, decay: 0.12, sustain: 0, release: 0.12, level: -6, model: 1, base: 900, octaves: 1.4, Q: 0.7, width: 0.9, string: 1 } },
    // for films (PRESET_GROUPS)
    { id: 'cinebrass', name: 'Spy brass', group: 'film', config: { kind: 'chord', osc: 'sawtooth', attack: 0.018, decay: 0.3, sustain: 0.45, release: 0.18, level: -8, model: 1, unison: 3, detune: 10, width: 0.7, drive: 0.35, base: 520, octaves: 2.8, Q: 1.2, fdecay: 0.25, age: 0.3 } },
    { id: 'cinestrings', name: 'Epic strings', group: 'film', config: { kind: 'chord', osc: 'sawtooth', attack: 0.14, decay: 0.6, sustain: 0.85, release: 1.1, level: -10, model: 1, unison: 7, detune: 17, width: 1, drive: 0.05, base: 1100, octaves: 1.4, Q: 0.6, drift: 0.2, osc2: 0.45, wave2: 0, semi: -12, lfo: 5.2, lpitch: 0.08 } },
    { id: 'cinetremolo', name: 'Tremolo strings', group: 'film', config: { kind: 'chord', osc: 'sawtooth', attack: 0.03, decay: 0.5, sustain: 0.8, release: 0.4, level: -9, model: 1, unison: 5, detune: 15, width: 1, drive: 0.05, base: 1300, octaves: 1, Q: 0.7, lfo: 13, lshape: 1, lamp: 0.7 } },
    { id: 'cineneonpad', name: 'Neon pad', group: 'film', config: { kind: 'chord', osc: 'sawtooth', attack: 0.18, decay: 0.6, sustain: 0.8, release: 1.2, level: -10, model: 1, unison: 2, detune: 9, width: 0.8, drive: 0.1, base: 600, octaves: 2, Q: 1.4, fdecay: 1.4, osc2: 0.5, wave2: 1, semi: -12, pwm: 0.6, age: 0.35, chorus: 0.8 } },
    { id: 'spookchoir', name: 'Dead choir', group: 'spooky', config: { kind: 'chord', osc: 'triangle', attack: 0.25, decay: 0.6, sustain: 0.85, release: 1.2, level: -9, model: 1, unison: 3, detune: 30, width: 1, drive: 0, base: 900, octaves: 0.9, Q: 0.8, drift: 0.6, layer: 0, lmix: 1, lfo: 0.5, lpitch: 0.25, age: 0.5 } },
    { id: 'spookorgan', name: 'Haunted organ', group: 'spooky', config: { kind: 'chord', osc: 'square', attack: 0.02, decay: 0.4, sustain: 0.85, release: 0.35, level: -10, model: 1, unison: 1, detune: 6, width: 0, drive: 0.4, base: 1600, octaves: 0.8, Q: 0.7, morph: 1, table: 3, scan: 0.6, osc2: 0.4, wave2: 7, semi: 12, lfo: 5.8, lamp: 0.35, lpitch: 0.1, age: 0.7 } },
    { id: 'spookmetal', name: 'Rusty gate', group: 'spooky', config: { kind: 'chord', osc: 'triangle', attack: 0.12, decay: 0.6, sustain: 0.7, release: 1.2, level: -10, model: 1, unison: 2, detune: 28, width: 1, drive: 0.25, base: 1300, octaves: 1.6, Q: 2.5, drift: 0.8, ring: 0.5, osc2: 0.3, wave2: 8, semi: -5, layer: 2, lmix: 0.9, lfo: 0.3, lpitch: 0.2 } },
    { id: 'spookstab', name: 'Behind you', group: 'spooky', config: { kind: 'chord', osc: 'sawtooth', attack: 0.004, decay: 0.5, sustain: 0.4, release: 0.3, level: -9, model: 1, unison: 6, detune: 34, width: 1, drive: 0.4, base: 1500, octaves: 2, Q: 1.6, layer: 7, lmix: 0.7, osc2: 0.6, wave2: 0, semi: 12, lfo: 12, lamp: 0.4, lpitch: 0.12 } },
  ],
  bell: [
    { id: 'bell', name: 'Bell', config: { kind: 'bell', harmonicity: 3.01, modulationIndex: 14, decay: 0.8, release: 1.2, modulation: 'square' } },
    { id: 'marimba', name: 'Marimba', config: { kind: 'bell', harmonicity: 5, modulationIndex: 4, decay: 0.35, release: 0.4, modulation: 'sine' } },
    { id: 'glass', name: 'Glass', config: { kind: 'bell', harmonicity: 1.5, modulationIndex: 8, decay: 1.4, release: 1.8, modulation: 'sine' } },
    // struck bodies (engine/tones.ts)
    { id: 'bellx', name: 'Bell+', config: { kind: 'bell', harmonicity: 3.01, modulationIndex: 14, decay: 1.1, release: 1.2, modulation: 'square', model: 1, material: 0, bright: 0.5, strike: 0.25, shimmer: 0.6 } },
    { id: 'marimbax', name: 'Marimba+', config: { kind: 'bell', harmonicity: 5, modulationIndex: 4, decay: 0.42, release: 0.4, modulation: 'sine', model: 1, material: 1, bright: 0.45, strike: 0.45, shimmer: 0.2 } },
    { id: 'glassx', name: 'Glass+', config: { kind: 'bell', harmonicity: 1.5, modulationIndex: 8, decay: 1.3, release: 1.8, modulation: 'sine', model: 1, material: 2, bright: 0.4, strike: 0.1, shimmer: 0.8 } },
    { id: 'kalimbax', name: 'Kalimba', config: { kind: 'bell', harmonicity: 6, modulationIndex: 3, decay: 0.6, release: 0.5, modulation: 'sine', model: 1, material: 3, bright: 0.45, strike: 0.5, shimmer: 0.3 } },
    // for films (PRESET_GROUPS)
    { id: 'cinevibes', name: 'Vibraphone', group: 'film', config: { kind: 'bell', harmonicity: 4, modulationIndex: 3, decay: 1.2, release: 1.2, modulation: 'sine', model: 1, material: 1, bright: 0.2, strike: 0.15, shimmer: 0.9 } },
    { id: 'cinestar', name: 'Starlight', group: 'film', config: { kind: 'bell', harmonicity: 1.5, modulationIndex: 6, decay: 1.8, release: 2.2, modulation: 'sine', model: 1, material: 2, bright: 0.75, strike: 0.1, shimmer: 1 } },
    { id: 'spookbox', name: 'Music box', group: 'spooky', config: { kind: 'bell', harmonicity: 6, modulationIndex: 3, decay: 0.9, release: 0.8, modulation: 'sine', model: 1, material: 3, bright: 0.75, strike: 0.6, shimmer: 0.7 } },
    { id: 'spooktoll', name: 'Graveyard bell', group: 'spooky', config: { kind: 'bell', harmonicity: 3.01, modulationIndex: 14, decay: 2, release: 2.5, modulation: 'square', model: 1, material: 0, bright: 0.35, strike: 0.4, shimmer: 1 } },
  ],
  sampler: [{ id: 'default', name: 'Sampler', config: { kind: 'sampler' } }],
};

/** The sounds of a kind shelf by shelf; the first shelf has no label. */
export const shelvesOf = (kind: TrackKind): { label: string; presets: Preset[] }[] => [
  { label: '', presets: PRESETS[kind].filter((p) => !p.group) },
  ...PRESET_GROUPS.map((g) => ({ label: g.label as string, presets: PRESETS[kind].filter((p) => p.group === g.id) })),
].filter((s) => s.presets.length);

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
  // a struck or plucked note rings to its own end (MAX_TONE in engine/tones.ts)
  if (('string' in cfg && cfg.string) || (cfg.kind === 'bell' && cfg.model)) return 4;
  const s = MAX_DECAY_STRETCH;
  switch (cfg.kind) {
    case 'kick': return cfg.decay * s * DECAY_RING + 0.1;
    case 'snare':
    case 'hat': return cfg.decay * s * DECAY_RING + 0.1;
    case 'bass': return cfg.decay * s * DECAY_RING + cfg.release;
    case 'lead': return (cfg.decay ?? 0.2) * s * DECAY_RING + cfg.release;
    case 'chord': return cfg.decay * s * DECAY_RING + cfg.release * s;
    case 'bell': return cfg.decay * s * DECAY_RING + cfg.release * s;
    case 'sampler': return 0;
  }
}
