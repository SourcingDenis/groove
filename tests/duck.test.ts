import { describe, expect, it } from 'vitest';
import { delaySeconds, SEND_DELAY_TIME } from '../src/devices';
import { audibleTracks, duckSources } from '../src/engine/sequencer';
import { defaultProject } from '../src/model';
import { plainProject } from './fixtures';

describe('duckSources', () => {
  it('only kicks drive the sidechain', () => {
    expect(duckSources(plainProject())).toEqual([true, false, false, false, false, false, false, false]);
  });
  it('a kick silenced by another track\'s solo still drives it', () => {
    const p = plainProject();
    p.tracks[5].solo = true;
    expect(audibleTracks(p)[0]).toBe(false);
    expect(duckSources(p)[0]).toBe(true);
  });
  it('a muted kick does not, with or without a solo elsewhere', () => {
    const p = plainProject();
    p.tracks[0].muted = true;
    expect(duckSources(p)[0]).toBe(false);
    p.tracks[5].solo = true;
    expect(duckSources(p)[0]).toBe(false);
  });
  it('a muted kick that is itself soloed is heard, so it does', () => {
    const p = plainProject();
    Object.assign(p.tracks[0], { muted: true, solo: true });
    expect(duckSources(p)[0]).toBe(true);
  });
});

describe('delaySeconds', () => {
  it('follows the tempo', () => {
    expect(delaySeconds(SEND_DELAY_TIME, 120)).toBeCloseTo(0.375);
    expect(delaySeconds(SEND_DELAY_TIME, 90)).toBeCloseTo(0.5);
    expect(delaySeconds(SEND_DELAY_TIME, 150)).toBeCloseTo(0.3);
    expect(delaySeconds(3, 60)).toBe(1);
  });
  it('the shared delay fits its 2 s buffer at the slowest tempo', () => {
    expect(delaySeconds(SEND_DELAY_TIME, 30)).toBeLessThan(2);
  });
});
