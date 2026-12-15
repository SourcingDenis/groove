import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/ui/site/route';
import { FEATURE_IDS } from '../src/ui/site/content';

describe('site routes', () => {
  it('opens the feature map by default on the web, the app when installed', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
    expect(parseRoute('', true)).toEqual({ name: 'app' });
    expect(parseRoute('#/', true)).toEqual({ name: 'home' });
  });
  it('opens the app for #/app and for beat links', () => {
    expect(parseRoute('#/app')).toEqual({ name: 'app' });
    expect(parseRoute('#beat=abc')).toEqual({ name: 'app' });
  });
  it('opens the how-it-works page', () => {
    expect(parseRoute('#/how')).toEqual({ name: 'how' });
    expect(parseRoute('#/how', true)).toEqual({ name: 'how' });
  });
  it('opens known feature pages and sends unknown ones to the map', () => {
    for (const id of FEATURE_IDS) expect(parseRoute(`#/f/${id}`, false, FEATURE_IDS)).toEqual({ name: 'feature', id });
    expect(parseRoute('#/f/nope', false, FEATURE_IDS)).toEqual({ name: 'home' });
    expect(parseRoute('#/whatever')).toEqual({ name: 'home' });
  });
});
