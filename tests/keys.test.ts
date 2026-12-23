import { describe, expect, it } from 'vitest';
import { keyScope } from '../src/ui/keys';

const input = (type: string) => ({ tagName: 'INPUT', type });

describe('who gets a key', () => {
  it('a slider, a button or a box used with the mouse does not hold on to Space', () => {
    for (const el of [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, input('range'), input('checkbox'), { tagName: 'SUMMARY' }]) expect(keyScope(el)).toBe('all');
    expect(keyScope({ tagName: 'SELECT' })).toBe('global');
    expect(keyScope(input('number'))).toBe('space');
  });

  it('typing is left alone', () => {
    for (const el of [input('text'), input('search'), input('email'), { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) expect(keyScope(el)).toBe('none');
  });

  it('with Tab, Space presses what has the focus; sliders have no use for it', () => {
    expect(keyScope(input('checkbox'), true)).toBe('none');
    expect(keyScope({ tagName: 'SELECT' }, true)).toBe('none');
    expect(keyScope({ tagName: 'BUTTON' }, true, true)).toBe('none');
    expect(keyScope({ tagName: 'BUTTON' }, true)).toBe('all');
    expect(keyScope(input('range'), true, true)).toBe('all');
  });
});
