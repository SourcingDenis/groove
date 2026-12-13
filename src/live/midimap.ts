import { findParam } from '../automation';
import { faderToDb } from '../mixer';
import type { Project, SoundParams } from '../model';

/**
 * MIDI controllers: which knob (channel + CC number) moves what, and the clock that follows external gear.
 * Pure: the Web MIDI plumbing is in midi.ts.
 */

export interface CcBinding {
  channel: number;
  cc: number;
  /** xy.x | xy.y | master | sel.<param> | t<track>.<param>; param = vol | pan | sendA | sendB | tone | decay | tune */
  target: string;
}

export type MidiMap = CcBinding[];

const MIX = ['vol', 'pan', 'sendA', 'sendB'] as const;
const MACRO = ['tone', 'decay', 'tune'] as const;
type MixKey = (typeof MIX)[number];
type MacroKey = (typeof MACRO)[number];

export type CcAction =
  | { kind: 'xy'; axis: 'x' | 'y'; v: number }
  | { kind: 'master'; db: number }
  | { kind: 'mix'; track: number; key: MixKey; v: number }
  | { kind: 'param'; track: number; key: keyof SoundParams; v: number };

/** Targets offered for learning, with an English label (the UI translates the parts). */
export function targetList(project: Project): { id: string; what: string; track?: string }[] {
  return [
    { id: 'xy.x', what: 'XY pad: left–right' },
    { id: 'xy.y', what: 'XY pad: down–up' },
    { id: 'master', what: 'Master' },
    { id: 'sel.vol', what: 'Volume', track: 'selected' },
    { id: 'sel.pan', what: 'Panning', track: 'selected' },
    { id: 'sel.sendA', what: 'Delay send', track: 'selected' },
    { id: 'sel.sendB', what: 'Reverb send', track: 'selected' },
    { id: 'sel.tone', what: 'Brightness', track: 'selected' },
    { id: 'sel.decay', what: 'Length', track: 'selected' },
    { id: 'sel.tune', what: 'Tune', track: 'selected' },
    ...project.tracks.map((t, i) => ({ id: `t${i}.vol`, what: 'Volume', track: t.name })),
  ];
}

export const bindingFor = (map: MidiMap, channel: number, cc: number) => map.find((b) => b.channel === channel && b.cc === cc);
export const bindingOf = (map: MidiMap, target: string) => map.find((b) => b.target === target);

/** Binds a knob to a target: the knob leaves whatever it moved before, and the target its old knob. */
export function learn(map: MidiMap, channel: number, cc: number, target: string): MidiMap {
  return [...map.filter((b) => b.target !== target && !(b.channel === channel && b.cc === cc)), { channel, cc, target }];
}

export const unbind = (map: MidiMap, target: string): MidiMap => map.filter((b) => b.target !== target);

/** A CC value (0..127) on `target`, scaled into the parameter's range. `sel` is the selected track. */
export function resolveCC(project: Project, sel: number, target: string, value: number): CcAction | null {
  const u = Math.min(1, Math.max(0, value / 127));
  if (target === 'xy.x' || target === 'xy.y') return { kind: 'xy', axis: target === 'xy.x' ? 'x' : 'y', v: u };
  if (target === 'master') return { kind: 'master', db: faderToDb(u) };
  const m = /^(sel|t(\d+))\.(\w+)$/.exec(target);
  if (!m) return null;
  const track = m[1] === 'sel' ? sel : Number(m[2]);
  const t = project.tracks[track];
  if (!t) return null;
  const key = m[3];
  if (key === 'vol') return { kind: 'mix', track, key, v: Math.round(faderToDb(u) * 2) / 2 };
  if ((MIX as readonly string[]).includes(key)) {
    const p = findParam(t, key)!;
    return { kind: 'mix', track, key: key as MixKey, v: p.min + u * (p.max - p.min) };
  }
  if ((MACRO as readonly string[]).includes(key)) {
    const p = findParam(t, key);
    if (!p) return null; // e.g. hats have no tune
    const v = p.min + u * (p.max - p.min);
    return { kind: 'param', track, key: key as MacroKey, v: p.step >= 1 ? Math.round(v) : v };
  }
  return null;
}

/** MIDI clock: 24 pulses per quarter note. */
export const PPQN = 24;
/** pulses per 16th note */
export const PULSES_PER_STEP = PPQN / 4;

/**
 * Tempo from incoming clock pulses: the mean interval over the last two beats, leaving out gaps far from
 * the median (a lost or doubled pulse), reported only when it moves at least 0.75 BPM away from the last report.
 */
export class ClockFollower {
  private last = -1;
  private gaps: number[] = [];
  bpm: number | null = null;

  constructor(private window = PPQN * 2) {}

  /** A clock pulse at `ms`; returns the new BPM when it changed, else null. */
  pulse(ms: number): number | null {
    if (this.last >= 0) {
      const gap = ms - this.last;
      if (gap > 0 && gap < 250) {
        this.gaps.push(gap);
        if (this.gaps.length > this.window) this.gaps.shift();
      } else this.gaps = []; // a pause: the clock stopped and started again
    }
    this.last = ms;
    if (this.gaps.length < this.window) return null; // two full beats, so timestamp jitter can't move it far
    const sorted = [...this.gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    // the mean of the gaps near the median: jitter in the timestamps averages out, a lost or doubled pulse is left out
    const near = this.gaps.filter((g) => Math.abs(g - median) < median * 0.5);
    const mean = near.reduce((a, b) => a + b, 0) / near.length;
    const raw = 60000 / (mean * PPQN);
    // hysteresis: a tempo between two whole numbers must not flip back and forth
    if (this.bpm !== null && Math.abs(raw - this.bpm) < 0.75) return null;
    const bpm = Math.round(raw);
    if (bpm === this.bpm || bpm < 30 || bpm > 300) return null;
    this.bpm = bpm;
    return bpm;
  }

  reset() {
    this.last = -1;
    this.gaps = [];
    this.bpm = null;
  }
}
