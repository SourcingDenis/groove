/**
 * How the desktop behaves under the mouse and the keys. `groove`: a click draws a note and launches a clip, and the browser keeps
 * its own shortcuts. `live`: as in Ableton Live, for hands that already know it. Kept on the device; the project is the same.
 */
export type Feel = 'groove' | 'live';
export const FEEL_KEY = 'groove.feel';
export const DRAW_KEY = 'groove.draw';
export const NOTES_KEY = 'groove.notekeys';

type Read = Pick<Storage, 'getItem'> | null;
/** null: never chosen, so it can still be offered. */
export function readFeel(s: Read): Feel | null {
  try { const v = s?.getItem(FEEL_KEY); return v === 'live' || v === 'groove' ? v : null; } catch { return null; }
}
/** Draw mode starts as the feel has it: a click draws in Groove, a double click adds in Live. */
export function readDraw(s: Read): boolean {
  try { const v = s?.getItem(DRAW_KEY); if (v) return v === 'on'; } catch { /* storage blocked */ }
  return readFeel(s) !== 'live';
}
function readNotes(s: Read): boolean {
  try { return s?.getItem(NOTES_KEY) !== 'off'; } catch { return true; }
}

const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };
const save = (key: string, v: string) => { try { storage()?.setItem(key, v); } catch { /* holds until the page closes */ } };

export const feel = $state({
  live: readFeel(storage()) === 'live',
  chosen: readFeel(storage()) !== null,
  /** the piano roll: a click draws (the pencil), or selects */
  draw: readDraw(storage()),
  /** letters on the computer keyboard play notes; off, they are commands */
  notes: readNotes(storage()),
  /** what was worked on last: arrows, Delete, copy and paste go there */
  pane: 'editor' as 'clips' | 'editor',
  /** what the last copy took: pasting puts that in */
  copied: 'notes' as 'clips' | 'notes',
});

export function setFeel(f: Feel) {
  feel.live = f === 'live';
  feel.chosen = true;
  save(FEEL_KEY, f);
  setDraw(!feel.live);
}
export function setDraw(on: boolean) { feel.draw = on; save(DRAW_KEY, on ? 'on' : 'off'); }
export function setNotes(on: boolean) { feel.notes = on; save(NOTES_KEY, on ? 'on' : 'off'); }

/** Whether an editing key belongs to the clip grid and not to the notes under it. */
export function forClips(e: { code: string; ctrlKey: boolean; metaKey: boolean }): boolean {
  if (feel.pane !== 'clips') return false;
  const mod = e.ctrlKey || e.metaKey;
  // selecting all goes to the notes, and copied notes can be pasted right after another clip was clicked
  return !(mod && e.code === 'KeyA') && !(mod && e.code === 'KeyV' && feel.copied === 'notes');
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
/** The modifier that leaves a copy behind while dragging: Alt/Option everywhere, Ctrl too in Live on Windows and Linux. */
export const copyDrag = (e: { altKey: boolean; ctrlKey: boolean }) => e.altKey || (feel.live && !isMac && e.ctrlKey);
