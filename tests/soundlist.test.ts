import { describe, expect, it } from 'vitest';
import { defaultParams } from '../src/model';
import { PRESETS, type UserPreset } from '../src/presets';
import { findSounds, MINE, soundsOf, stepSound } from '../src/soundlist';

const own = (id: string, name: string, kind: UserPreset['kind']): UserPreset => ({ id, name, kind, preset: 'saw', params: defaultParams(), arp: 'off' });
const mine = [own('1', 'My growl', 'bass'), own('2', 'Air', 'lead')];
const names = (l: { name: string }[]) => l.map((i) => i.name);

describe('the list of sounds', () => {
  it('holds every preset of the kind and only the own sounds of that kind, last', () => {
    const l = soundsOf('bass', mine);
    expect(l.length).toBe(PRESETS.bass.length + 1);
    expect(l.at(-1)).toMatchObject({ id: 'u:1', shelf: MINE });
    expect(new Set(l.map((i) => i.id)).size).toBe(l.length);
  });
  it('is searched by name and by shelf, in any order and case', () => {
    const l = soundsOf('bass', mine);
    expect(names(findSounds(l, 'GROWL'))).toEqual(['Growl', 'My growl']);
    expect(names(findSounds(l, 'bass 106'))).toEqual(['106 bass']);
    expect(findSounds(l, 'cinema').every((i) => i.shelf === 'Cinema')).toBe(true);
    expect(findSounds(l, 'кіно', (s) => (s === 'Cinema' ? 'Кіно' : s)).length).toBe(findSounds(l, 'cinema').length);
    expect(findSounds(l, 'nothing like it')).toEqual([]);
    expect(findSounds(l, '  ')).toBe(l);
  });
  it('is stepped through round its ends', () => {
    const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(stepSound(l, 'c', 1)?.id).toBe('a');
    expect(stepSound(l, 'a', -1)?.id).toBe('c');
    expect(stepSound(l, 'gone', 1)?.id).toBe('a');
    expect(stepSound(l, 'gone', -1)?.id).toBe('c');
    expect(stepSound([], 'a', 1)).toBeUndefined();
  });
});
