import { afterEach, describe, expect, it, vi } from 'vitest';
import { findCommands, readRecent, remember, withRecent, type Command } from '../src/commands';
import { setLang } from '../src/i18n.svelte';
import { commandsOf, type Doors, type Now } from '../src/ui/desktop/commands';
import { placeMenu } from '../src/ui/menuplace';
import { plainProject } from './fixtures';

const now: Now = { playing: false, loop: false, metro: false, rec: false, notes: true, light: false, canUndo: true, canRedo: false, live: false, busy: false };
const calls: [string, unknown[]][] = [];
const doors = new Proxy({}, { get: (_, name: string) => (name === 'canGenerate' ? () => true : (...a: unknown[]) => void calls.push([name, a])) }) as Doors;
const list = (p = plainProject(), n = now) => commandsOf(p, 3, n, [], { clips: 'Clips and scenes' }, doors);
const names = (l: Command[]) => l.map((c) => c.name);
afterEach(() => { setLang('en', false); calls.length = 0; });

describe('the command palette', () => {
  it('has one command under each id', () => {
    const ids = list().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('shows a short list until something is typed', () => {
    expect(findCommands(list(), '').length).toBeLessThan(40);
    expect(findCommands(list(), ' ').some((c) => c.quiet)).toBe(false);
  });
  it('finds every word in any order, names that begin with them first', () => {
    expect(findCommands(list(), 'mute kick')[0].id).toBe('mute:0');
    expect(findCommands(list(), 'kick mut')[0].id).toBe('mute:0');
    expect(findCommands(list(), 'pla')[0].id).toBe('play');
    expect(findCommands(list(), 'clips')[0].id).toBe('view:create'); // the article comes after
    expect(findCommands(list(), 'zzz')).toEqual([]);
    expect(names(findCommands(list(), 'clips and'))).toContain('Clips and scenes');
  });
  it('is found by the English words in Ukrainian too, and is written in it', () => {
    setLang('uk', false);
    expect(findCommands(list(), 'бас').map((c) => c.id)).toContain('track:3');
    expect(findCommands(list(), 'mixer')[0].id).toBe('view:mix');
    expect(findCommands(list(), 'заглушити').length + findCommands(list(), 'вимкнути').length).toBeGreaterThan(0);
    const latin = list().filter((c) => !/^(track|preset|scene):/.test(c.id) && /^[\x20-\x7e]+$/.test(c.name)).map((c) => c.id);
    expect(latin).toEqual(['help:clips']);
  });
  it('is named by what it will do', () => {
    const p = plainProject();
    p.tracks[0].muted = true;
    const l = list(p, { ...now, playing: true });
    expect(l.find((c) => c.id === 'play')?.name).toBe('Stop');
    expect(l.find((c) => c.id === 'mute:0')?.name).toMatch(/^Unmute/);
    l.find((c) => c.id === 'mute:0')?.run();
    expect(calls).toEqual([['mute', [0]]]);
  });
  it('puts what was used last on top and keeps five', () => {
    const l = withRecent(list(), ['mute:1', 'gone', 'play']);
    expect(l.slice(0, 2).map((c) => c.id)).toEqual(['mute:1', 'play']);
    expect(l.filter((c) => c.id === 'play')).toHaveLength(1);
    expect(remember(['a', 'b', 'c', 'd', 'e'], 'c')).toEqual(['c', 'a', 'b', 'd', 'e']);
    expect(remember(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['f', 'a', 'b', 'c', 'd']);
    const kept = (v: string) => ({ getItem: vi.fn(() => v) });
    expect(readRecent(kept('["a",1,"b"]'))).toEqual(['a', 'b']);
    expect(readRecent(kept('{'))).toEqual([]);
    expect(readRecent(null)).toEqual([]);
  });
});

describe('a menu at the pointer', () => {
  it('stays inside the window, on the other side of the pointer when it must', () => {
    expect(placeMenu(100, 100, 200, 300, 1000, 800)).toEqual({ left: 100, top: 100 });
    expect(placeMenu(950, 700, 200, 300, 1000, 800)).toEqual({ left: 750, top: 400 });
    expect(placeMenu(100, 250, 200, 500, 1000, 600)).toEqual({ left: 100, top: 92 });
    expect(placeMenu(10, 10, 200, 900, 1000, 600).top).toBe(8);
  });
});
