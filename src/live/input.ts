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
  | { type: 'note'; semitone: number }
  /** play from where the song stopped */
  | { type: 'continue' }
  /** letters play notes, or are commands */
  | { type: 'notekeys' }
  | { type: 'metro' }
  | { type: 'draw' }
  /** of the selected track, or of the track with this number */
  | { type: 'solo' }
  | { type: 'mute'; track?: number }
  | { type: 'keys' }
  | { type: 'save' }
  | { type: 'settings' }
  | { type: 'quantize' }
  // --- the rest only when the keys are Live's: a browser uses them for something else ---
  | { type: 'view' }
  | { type: 'palette' }
  | { type: 'saveas' }
  | { type: 'open' }
  | { type: 'new' }
  | { type: 'export' }
  | { type: 'loop' }
  | { type: 'track'; kind: 'sampler' | 'lead' }
  | { type: 'launchquant'; steps: number }
  | { type: 'recsong' }
  | { type: 'tosong' };

/** `notes`: letters play notes, and a command letter needs Shift; `live`: the keys of Ableton Live that a browser has a use of its own for. */
export interface KeyMode { notes: boolean; live: boolean }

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

/** Single letters that are commands, as in Live: plain when the letters play no notes, else with Shift. */
const LETTERS: Record<string, KeyAction> = { KeyS: { type: 'solo' }, KeyO: { type: 'metro' } };
/** Live's keys with Ctrl/⌘. Tabs and windows (N, T) reach a page only when Groove is installed as an app. */
const LIVE_MOD: Record<string, KeyAction> = {
  KeyO: { type: 'open' }, KeyN: { type: 'new' }, KeyL: { type: 'loop' }, KeyT: { type: 'track', kind: 'sampler' },
  Digit8: { type: 'launchquant', steps: 4 }, Digit9: { type: 'launchquant', steps: 16 }, Digit0: { type: 'launchquant', steps: 1 },
};
const LIVE_MOD_SHIFT: Record<string, KeyAction> = {
  KeyS: { type: 'saveas' }, KeyR: { type: 'export' }, KeyT: { type: 'track', kind: 'lead' }, F9: { type: 'rec' },
};

export function keyAction(e: KeyLike, mode: KeyMode = { notes: true, live: false }): KeyAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') return { type: e.shiftKey ? 'redo' : 'undo' };
  if (mod && e.code === 'KeyY') return { type: 'redo' };
  if (e.altKey) return null;
  if (mod) {
    if (!e.shiftKey && e.code === 'KeyS') return { type: 'save' };
    if (!e.shiftKey && e.code === 'KeyK') return { type: 'palette' };
    if (!e.shiftKey && e.code === 'Comma') return { type: 'settings' };
    if (!e.shiftKey && e.code === 'KeyU') return { type: 'quantize' };
    return (mode.live && (e.shiftKey ? LIVE_MOD_SHIFT : LIVE_MOD)[e.code]) || null;
  }
  if (mode.live) {
    const f = /^F([1-8])$/.exec(e.code);
    if (f && !e.shiftKey) return { type: 'mute', track: +f[1] - 1 };
    if (e.code === 'F9') return { type: 'recsong' };
    if (e.code === 'F10') return { type: 'tosong' };
    if (e.code === 'Tab' && !e.shiftKey) return { type: 'view' };
  }
  if (e.code === 'Space') return { type: e.shiftKey ? 'continue' : 'play' };
  if (e.code === 'Slash' && e.shiftKey) return { type: 'keys' };
  if (e.code === 'KeyM') return { type: 'notekeys' };
  if (e.code === 'KeyB') return { type: 'draw' };
  if (e.code === 'Digit0') return { type: 'mute' };
  if (e.code in LETTERS && (e.shiftKey || !mode.notes)) return LETTERS[e.code];
  if (e.code === 'KeyR') return { type: 'rec' };
  if (e.code === 'KeyC') return { type: 'capture' };
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (digit) return { type: 'pad', track: +digit[1] - 1 };
  if (!mode.notes) return null;
  if (e.code === 'KeyZ') return { type: 'octave', delta: -1 };
  if (e.code === 'KeyX') return { type: 'octave', delta: 1 };
  if (e.code in PIANO) return { type: 'note', semitone: PIANO[e.code] };
  return null;
}

/** `live`: works only when the mouse and keys are set to Ableton Live. `Mod` is ⌘ on a Mac, Ctrl elsewhere. */
export interface Shortcut { keys: string; what: string; live?: true }
export const SHORTCUTS: { title: string; list: Shortcut[] }[] = [
  { title: 'Transport', list: [
    { keys: 'Space', what: 'Play / stop' },
    { keys: 'Shift + Space', what: 'Go on from where the song stopped' },
    { keys: 'R', what: 'Record notes' },
    { keys: 'C', what: 'Capture what you just played' },
    { keys: 'O', what: 'Metronome' },
    { keys: 'F9', what: 'Record launches into the arrangement', live: true },
    { keys: 'F10', what: 'Back to the arrangement', live: true },
    { keys: 'Mod + 8 / 9 / 0', what: 'Clips start on: a beat / a bar / at once', live: true },
  ] },
  { title: 'Playing by hand', list: [
    { keys: 'M', what: 'Letters play notes: on / off' },
    { keys: 'A W S E D F T G Y H U J K', what: 'Notes, like piano keys' },
    { keys: 'Z / X', what: 'Octave down / up' },
    { keys: '1 – 9', what: 'Pad of that track' },
  ] },
  { title: 'Tracks', list: [
    { keys: 'S', what: 'Solo the selected track' },
    { keys: '0', what: 'Mute the selected track' },
    { keys: 'F1 – F8', what: 'Mute tracks 1–8', live: true },
    { keys: 'Mod + R', what: 'Rename the selected track', live: true },
    { keys: 'Mod + Shift + T', what: 'New melodic track (in the installed app)', live: true },
    { keys: 'Mod + T', what: 'New sampler track (in the installed app)', live: true },
  ] },
  { title: 'Clips', list: [
    { keys: '← → ↑ ↓', what: 'Choose a clip or a scene' },
    { keys: 'Enter', what: 'Launch it' },
    { keys: 'Mod + Enter', what: 'Stop its track' },
    { keys: 'Mod + C / X / V', what: 'Copy, cut, paste' },
    { keys: 'Mod + D', what: 'Duplicate' },
    { keys: 'Shift + ← → ↑ ↓', what: 'Select several clips' },
    { keys: 'Delete', what: 'Delete' },
    { keys: 'Mod + Shift + M', what: 'New empty clip', live: true },
    { keys: 'Mod + Shift + I', what: 'What plays now, as a new scene', live: true },
  ] },
  { title: 'Notes and steps', list: [
    { keys: 'B', what: 'Draw mode on / off' },
    { keys: '← → ↑ ↓', what: 'Move' },
    { keys: 'Shift + ↑ ↓', what: 'Move by an octave' },
    { keys: 'Shift + ← →', what: 'Shorter / longer' },
    { keys: 'Mod + ↑ ↓', what: 'Louder / quieter' },
    { keys: 'Mod + A C X V D', what: 'Select all, copy, cut, paste, duplicate' },
    { keys: 'Mod + U', what: 'Quantize' },
    { keys: '+ / −', what: 'Zoom' },
    { keys: 'Delete', what: 'Delete' },
  ] },
  { title: 'Arrangement', list: [
    { keys: '← →', what: 'Move the block' },
    { keys: '↑ ↓', what: 'Choose the block on the next track' },
    { keys: 'Mod + C X V D', what: 'Copy, cut, paste, duplicate' },
    { keys: 'Enter', what: 'Open its notes' },
    { keys: 'Mod + E', what: 'Split the block at the bar you clicked' },
    { keys: 'Mod + L', what: 'Loop the block', live: true },
    { keys: 'Delete', what: 'Delete' },
  ] },
  { title: 'Project', list: [
    { keys: 'Mod + Z', what: 'Undo' },
    { keys: 'Mod + Shift + Z', what: 'Redo' },
    { keys: 'Mod + K', what: 'Find a command, a track, a sound' },
    { keys: 'Mod + S', what: 'Save' },
    { keys: 'Mod + ,', what: 'Settings' },
    { keys: 'Shift + ?', what: 'This list' },
    { keys: 'Tab', what: 'Clips / arrangement', live: true },
    { keys: 'Mod + Shift + S', what: 'Save as a copy', live: true },
    { keys: 'Mod + O', what: 'Projects', live: true },
    { keys: 'Mod + N', what: 'New project (in the installed app)', live: true },
    { keys: 'Mod + Shift + R', what: 'Export to WAV', live: true },
  ] },
  { title: 'Mouse', list: [
    { keys: '2 × click', what: 'knob, slider, fader: back to default' },
    { keys: 'Shift + drag', what: 'knob, slider, fader: fine moves' },
    { keys: 'Right click', what: 'Menu: clips, scenes, tracks, song blocks' },
    { keys: 'Shift + click', what: 'clips: select all up to this one' },
    { keys: 'Mod + click', what: 'clips: add one to the selection' },
    { keys: 'Alt + drag', what: 'clips, notes, blocks: leave a copy' },
  ] },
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
