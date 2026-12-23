import { snapToScale } from '../notes';
import { isMelodic, type Project } from '../model';

/** What a computer key does. Keys are matched by position (`code`), so any layout works, Cyrillic included. */
export type KeyAction =
  | { type: 'play' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'rec' }
  | { type: 'capture' }
  | { type: 'octave'; delta: number }
  | { type: 'pad'; track: number }
  | { type: 'note'; semitone: number };

/** A-K row are the white keys, W E T Y U O the black ones, like most music software. */
const PIANO: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
};

export interface KeyLike { code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

/** Whether keys typed at this element are text. A slider is an `<input>` too, but nobody types into it. */
export function typing(el: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'].includes(el.type ?? 'text');
}

export function keyAction(e: KeyLike): KeyAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') return { type: e.shiftKey ? 'redo' : 'undo' };
  if (mod && e.code === 'KeyY') return { type: 'redo' };
  if (mod || e.altKey) return null;
  if (e.code === 'Space') return { type: 'play' };
  if (e.code === 'KeyR') return { type: 'rec' };
  if (e.code === 'KeyC') return { type: 'capture' };
  if (e.code === 'KeyZ') return { type: 'octave', delta: -1 };
  if (e.code === 'KeyX') return { type: 'octave', delta: 1 };
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (digit) return { type: 'pad', track: +digit[1] - 1 };
  if (e.code in PIANO) return { type: 'note', semitone: PIANO[e.code] };
  return null;
}

export const SHORTCUTS: [string, string][] = [
  ['Space', 'play / stop'],
  ['A W S E D F T G Y H U J K', 'notes (like piano keys)'],
  ['Z / X', 'octave down / up'],
  ['1 – 8', 'track pads'],
  ['R', 'record notes (REC)'],
  ['C', 'capture what you just played'],
  ['Ctrl/⌘ + Z', 'undo'],
  ['Ctrl/⌘ + Y', 'redo'],
  ['Ctrl/⌘ + Shift + Z', 'redo'],
  ['Ctrl/⌘ + A C X V', 'notes and steps: select all, copy, cut, paste'],
  ['Ctrl/⌘ + D', 'notes and steps: duplicate'],
  ['2 × click', 'knob, slider, fader: back to default'],
  ['Shift + drag', 'knob, slider, fader: fine moves'],
  ['← → ↑ ↓', 'notes and steps: move (piano roll with Shift: length)'],
  ['Delete', 'delete the selected notes or steps'],
];

/** Track that keyboard and MIDI notes play: the chosen melodic or sampler track, else the first melodic one. */
export function noteTarget(project: Project, target: number): number {
  const t = project.tracks[target];
  if (t && (isMelodic(t.kind) || t.kind === 'sampler')) return target;
  return Math.max(0, project.tracks.findIndex((x) => isMelodic(x.kind)));
}

/** MIDI note -> what to play on `track`: the note itself (snapped into the key) or, on a sampler, a slice. */
export function notesFor(project: Project, track: number, midi: number): number[] {
  const t = project.tracks[track];
  if (!t) return [];
  if (t.kind === 'sampler') return [((midi - 36) % Math.max(1, t.slices) + Math.max(1, t.slices)) % Math.max(1, t.slices)];
  if (isMelodic(t.kind)) return [project.key.scale === 'chromatic' ? midi : snapToScale(midi, project.key)];
  return [];
}

// --- MIDI ---

export interface MidiNote { on: boolean; note: number; vel: number; channel: number }

export type MidiMessage =
  | ({ type: 'note' } & MidiNote)
  | { type: 'cc'; channel: number; cc: number; value: number }
  | { type: 'clock' }
  | { type: 'start' }
  | { type: 'continue' }
  | { type: 'stop' };

/** Note on/off from a raw MIDI message; anything else is null. Note-on with velocity 0 is a note-off. */
export function parseMidi(data: ArrayLike<number>): MidiNote | null {
  const m = parseMessage(data);
  return m?.type === 'note' ? { on: m.on, note: m.note, vel: m.vel, channel: m.channel } : null;
}

/** Notes, controller changes and the realtime clock / start / continue / stop; anything else is null. */
export function parseMessage(data: ArrayLike<number>): MidiMessage | null {
  if (!data.length) return null;
  switch (data[0]) {
    case 0xf8: return { type: 'clock' };
    case 0xfa: return { type: 'start' };
    case 0xfb: return { type: 'continue' };
    case 0xfc: return { type: 'stop' };
  }
  if (data.length < 3) return null;
  const kind = data[0] & 0xf0;
  const channel = (data[0] & 0x0f) + 1;
  if (kind === 0x90) return { type: 'note', on: data[2] > 0, note: data[1], vel: data[2] / 127, channel };
  if (kind === 0x80) return { type: 'note', on: false, note: data[1], vel: 0, channel };
  if (kind === 0xb0) return { type: 'cc', channel, cc: data[1], value: data[2] };
  return null;
}

/** General MIDI drum notes (channel 10, or pads on any channel) -> drum track kinds. */
const GM_DRUMS: Record<number, 'kick' | 'snare' | 'hat'> = { 35: 'kick', 36: 'kick', 37: 'snare', 38: 'snare', 39: 'snare', 40: 'snare', 42: 'hat', 44: 'hat', 46: 'hat' };

/** The other drums of a kit, by the sounds they play. */
const TOM = ['tomx'], CONGA = ['congax'], OPEN = ['openx', 'open'], CRASH = ['crashx'], RIDE = ['ridex'];
const GM_OWN: Record<number, string[]> = {
  37: ['rimx', 'rim'], 39: ['clapx', 'clap'], 41: TOM, 43: TOM, 45: TOM, 47: TOM, 48: TOM, 50: TOM, 46: OPEN,
  49: CRASH, 57: CRASH, 51: RIDE, 53: RIDE, 59: RIDE, 56: ['cowbellx'], 62: CONGA, 63: CONGA, 64: CONGA, 69: ['shakerx'], 70: ['shakerx'], 82: ['shakerx'],
};

/** Which track and notes a MIDI note-on plays. Channel 10 is drums; others go to the note target. */
export function routeMidi(project: Project, target: number, msg: MidiNote): { track: number; notes: number[] } | null {
  if (!msg.on) return null;
  if (msg.channel === 10) {
    const kind = GM_DRUMS[msg.note];
    // a drum with a channel of its own answers its note, else the snare or the hat does
    const own = project.tracks.findIndex((t) => GM_OWN[msg.note]?.includes(t.preset) && (t.kind === 'snare' || t.kind === 'hat'));
    const track = own >= 0 ? own : kind ? project.tracks.findIndex((t) => t.kind === kind) : -1;
    return track >= 0 ? { track, notes: [] } : null;
  }
  const track = noteTarget(project, target);
  return { track, notes: notesFor(project, track, msg.note) };
}
