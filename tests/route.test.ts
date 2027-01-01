import { describe, expect, it } from 'vitest';
import { ARTICLE_IDS } from '../src/help';
import { GO_HASH, DEVICES_HASH, helpHash, HOW_SECTIONS, howHash, parseRoute, SHOW_HASH, START_HASH } from '../src/ui/site/route';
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
    expect(parseRoute(START_HASH)).toEqual({ name: 'app' });
    expect(parseRoute('#/app/nope')).toEqual({ name: 'home' });
    expect(parseRoute('#beat=zAb_-')).toEqual({ name: 'shared', id: null, code: 'zAb_-' });
    expect(parseRoute('#/app/link/zAb_-')).toEqual({ name: 'app' });
  });
  it('opens the how-it-works page', () => {
    expect(parseRoute('#/how')).toEqual({ name: 'how' });
    expect(parseRoute('#/how', true)).toEqual({ name: 'how' });
  });
  it('opens a part of the how-it-works page, and the page itself for an unknown part', () => {
    for (const section of HOW_SECTIONS) expect(parseRoute(howHash(section))).toEqual({ name: 'how', section });
    expect(parseRoute('#/how/nope')).toEqual({ name: 'how' });
    expect(parseRoute('#/however')).toEqual({ name: 'home' });
  });
  it('opens the visuals alone, for a second screen', () => {
    expect(parseRoute(SHOW_HASH)).toEqual({ name: 'show' });
    expect(parseRoute(SHOW_HASH, true)).toEqual({ name: 'show' });
  });
  it('opens the page of the Max for Live devices', () => {
    expect(parseRoute(DEVICES_HASH)).toEqual({ name: 'devices' });
    expect(parseRoute(DEVICES_HASH, true)).toEqual({ name: 'devices' });
    expect(parseRoute('#/devices/nope')).toEqual({ name: 'home' });
  });
  it('opens known feature pages and sends unknown ones to the map', () => {
    for (const id of FEATURE_IDS) expect(parseRoute(`#/f/${id}`, false, FEATURE_IDS)).toEqual({ name: 'feature', id });
    expect(parseRoute('#/f/nope', false, FEATURE_IDS)).toEqual({ name: 'home' });
    expect(parseRoute('#/whatever')).toEqual({ name: 'home' });
  });
  it('opens the app on a screen an article leads to', () => {
    expect(parseRoute(`${GO_HASH}muse`)).toEqual({ name: 'app' });
  });
  it('opens the knowledge base, its articles, and its contents for an article it does not have', () => {
    expect(parseRoute(helpHash())).toEqual({ name: 'help' });
    expect(parseRoute(helpHash(), true)).toEqual({ name: 'help' });
    for (const id of ARTICLE_IDS) expect(parseRoute(helpHash(id), false, FEATURE_IDS, ARTICLE_IDS)).toEqual({ name: 'help', id });
    for (const h of ['#/help/', '#/help/nope', '#/help/lfo/x']) expect(parseRoute(h, false, FEATURE_IDS, ARTICLE_IDS)).toEqual({ name: 'help' });
    expect(parseRoute('#/helpful')).toEqual({ name: 'home' });
  });
});
