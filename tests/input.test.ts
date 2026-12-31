import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { keyAction, noteTarget, notesFor, parseMidi, routeMidi, SHORTCUTS, typing } from '../src/live/input';
import { defaultProject } from '../src/model';
import { plainProject } from './fixtures';

const key = (code: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
  keyAction({ code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe('keyboard', () => {
  it('maps transport, undo and notes by key position', () => {
    expect(key('Space')).toEqual({ type: 'play' });
    expect(key('KeyZ', { ctrlKey: true })).toEqual({ type: 'undo' });
    expect(key('KeyZ', { metaKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(key('KeyY', { metaKey: true })).toEqual({ type: 'redo' });
    expect(key('KeyZ')).toEqual({ type: 'octave', delta: -1 });
    expect(key('KeyW')).toEqual({ type: 'note', semitone: 1 });
    expect(key('Digit3')).toEqual({ type: 'pad', track: 2 });
    expect(key('KeyC')).toEqual({ type: 'capture' });
    expect(key('KeyC', { ctrlKey: true })).toBeNull(); // copy stays copy
    expect(key('Digit9')).toEqual({ type: 'pad', track: 8 });
    expect(key('Digit0')).toEqual({ type: 'mute' });
    expect(key('KeyA', { altKey: true })).toBeNull();
    expect(key('KeyS', { ctrlKey: true })).toEqual({ type: 'save' }); // or the browser offers to save the page
  });

  const mode = (notes: boolean, live: boolean) => (code: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
    keyAction({ code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods }, { notes, live });

  it('letters are notes, and commands with Shift or when the notes are off', () => {
    expect(key('KeyS')).toEqual({ type: 'note', semitone: 2 });
    expect(key('KeyS', { shiftKey: true })).toEqual({ type: 'solo' });
    expect(key('KeyO', { shiftKey: true })).toEqual({ type: 'metro' });
    const off = mode(false, false);
    expect(off('KeyS')).toEqual({ type: 'solo' });
    expect(off('KeyO')).toEqual({ type: 'metro' });
    expect(off('KeyA')).toBeNull();
    expect(off('KeyZ')).toBeNull();
    for (const k of [key, off]) {
      expect(k('KeyM')).toEqual({ type: 'notekeys' });
      expect(k('KeyB')).toEqual({ type: 'draw' });
      expect(k('KeyR')).toEqual({ type: 'rec' });
      expect(k('Digit0')).toEqual({ type: 'mute' });
    }
  });

  it('takes keys from the browser only when they are Live’s', () => {
    const live = mode(true, true);
    const ctrl = { ctrlKey: true };
    const both = { ctrlKey: true, shiftKey: true };
    for (const [code, mods] of [['Tab', {}], ['F1', {}], ['F9', {}], ['F10', {}], ['KeyL', ctrl], ['KeyO', ctrl], ['KeyN', ctrl], ['KeyT', ctrl], ['Digit0', ctrl], ['KeyR', both], ['KeyT', both]] as const) {
      expect(key(code, mods), code).toBeNull();
      expect(live(code, mods), code).not.toBeNull();
    }
    expect(live('F3')).toEqual({ type: 'mute', track: 2 });
    expect(live('Digit9', ctrl)).toEqual({ type: 'launchquant', steps: 16 });
    expect(live('Tab', { shiftKey: true })).toBeNull(); // the way for the keyboard to reach the controls
    expect(live('F5', ctrl)).toBeNull(); // a hard reload stays one
    for (const code of ['KeyC', 'KeyV', 'KeyX', 'KeyD', 'KeyA', 'KeyW', 'KeyF']) expect(live(code, ctrl), code).toBeNull();
  });

  it('the palette opens with either feel, and only without Shift', () => {
    for (const live of [true, false]) expect(mode(true, live)('KeyK', { metaKey: true })).toEqual({ type: 'palette' });
    expect(key('KeyK', { ctrlKey: true, shiftKey: true })).toBeNull();
  });

  it('every shortcut on the sheet is written in both languages', () => {
    for (const g of SHORTCUTS) for (const text of [g.title, ...g.list.map((k) => k.what)]) expect(text in UK, text).toBe(true);
  });

  it('only text fields are typed into: a slider, a list or a button leaves the keys to the app', () => {
    expect(typing({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(typing({ tagName: 'INPUT', type: 'number' })).toBe(true);
    expect(typing({ tagName: 'TEXTAREA' })).toBe(true);
    expect(typing({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    for (const el of [{ tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'SELECT' }, { tagName: 'BUTTON' }, null]) expect(typing(el)).toBe(false);
  });

  it('plays notes on the chosen melodic track, else the first melodic one', () => {
    const p = plainProject();
    expect(noteTarget(p, 4)).toBe(4);
    expect(noteTarget(p, -1)).toBe(3);
    expect(noteTarget(p, 0)).toBe(3); // kick can't take notes
  });

  it('snaps into the key and maps sampler slices', () => {
    const p = plainProject();
    p.key = { root: 9, scale: 'minor' };
    expect(notesFor(p, 3, 61)).toEqual([60]);
    p.tracks[7].slices = 8;
    expect(notesFor(p, 7, 36)).toEqual([0]);
    expect(notesFor(p, 7, 45)).toEqual([1]);
  });
});

describe('MIDI', () => {
  it('parses note on/off; velocity 0 is off', () => {
    expect(parseMidi([0x90, 60, 127])).toEqual({ on: true, note: 60, vel: 1, channel: 1 });
    expect(parseMidi([0x99, 36, 64])).toMatchObject({ on: true, channel: 10 });
    expect(parseMidi([0x90, 60, 0])!.on).toBe(false);
    expect(parseMidi([0x80, 60, 40])!.on).toBe(false);
    expect(parseMidi([0xb0, 1, 40])).toBeNull();
    expect(parseMidi([0xf8])).toBeNull();
  });

  it('routes channel 10 to drum tracks and the rest to the note target', () => {
    const p = plainProject();
    expect(routeMidi(p, -1, { on: true, note: 38, vel: 1, channel: 10 })).toEqual({ track: 1, notes: [] });
    expect(routeMidi(p, -1, { on: true, note: 50, vel: 1, channel: 10 })).toBeNull();
    expect(routeMidi(p, 5, { on: true, note: 64, vel: 1, channel: 1 })).toEqual({ track: 5, notes: [64] });
    expect(routeMidi(p, 5, { on: false, note: 64, vel: 0, channel: 1 })).toBeNull();
  });
});
