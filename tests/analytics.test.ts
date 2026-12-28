import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanUrl, initAnalytics, isNewAccount, measurable, QUIET_MS, used } from '../src/analytics';
import { countStore, STORE_FEATURES } from '../src/analytics/features';
import { Store } from '../src/store/store';

afterEach(() => vi.unstubAllGlobals());

function browser(host = 'groovebox.online') {
  const scripts: { src?: string }[] = [];
  const kept = new Map<string, string>();
  const window: { dataLayer?: IArguments[] } = {};
  vi.stubGlobal('window', window);
  vi.stubGlobal('location', { hostname: host, href: `https://${host}/#/app/beat/secret?code=abc` });
  vi.stubGlobal('navigator', { webdriver: false });
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.stubGlobal('document', { referrer: 'https://groovebox.online/?code=xyz', createElement: () => ({}), head: { append: (s: { src?: string }) => scripts.push(s) } });
  return { window, scripts, sent: () => (window.dataLayer ?? []).map((a) => Array.from(a)) };
}

describe('analytics', () => {
  it('counts only a real visit to the real site', () => {
    expect(measurable('G-ABC123', 'groovebox.online', false)).toBe(true);
    for (const [id, host, bot] of [['', 'groovebox.online', false], ['UA-1', 'groovebox.online', false], ['G-ABC123', 'localhost', false], ['G-ABC123', '192.168.1.4', false], ['G-ABC123', 'studio.local', false], ['G-ABC123', 'groovebox.online', true]] as const) {
      expect(measurable(id, host, bot), `${id} ${host} ${bot}`).toBe(false);
    }
  });

  it('never gives a beat, a code or a letter’s address away with the page’s address', () => {
    expect(cleanUrl('https://groovebox.online/#/app/beat/abc.def')).toBe('https://groovebox.online/#/app/beat');
    expect(cleanUrl('https://groovebox.online/#/app/sound/x/y')).toBe('https://groovebox.online/#/app/sound');
    expect(cleanUrl('https://groovebox.online/?code=1&utm_source=a#beat=zXYZ')).toBe('https://groovebox.online/?utm_source=a');
    expect(cleanUrl('https://groovebox.online/#error=x&email=a@b.co')).toBe('https://groovebox.online/');
    expect(cleanUrl('https://groovebox.online/#/make')).toBe('https://groovebox.online/#/make');
    expect(cleanUrl('')).toBe('');
  });

  it('loads nothing without an id', () => {
    const b = browser();
    initAnalytics('');
    expect(b.scripts).toEqual([]);
    expect(b.window.dataLayer).toBeUndefined();
  });

  it('asks Google for no cookies until the answer, and counts one use of a thing at a time', () => {
    const b = browser();
    initAnalytics('G-TEST123');
    expect(b.scripts[0].src).toContain('G-TEST123');
    expect(b.sent()[0]).toEqual(['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }]);
    expect(JSON.stringify(b.sent())).not.toMatch(/secret|abc|xyz/);
    const uses = () => b.sent().filter((e) => e[1] === 'feature_use').length;
    used('mix', 'setMix', 1000);
    used('mix', 'setMix', 1000 + QUIET_MS - 1);
    used('mix', 'toggleMute', 1001);
    expect(uses()).toBe(2);
    used('mix', 'setMix', 1000 + QUIET_MS);
    expect(uses()).toBe(3);
  });

  it('tells a new account from a return', () => {
    expect(isNewAccount({ email_confirmed_at: '2026-01-01T10:00:00Z', last_sign_in_at: '2026-01-01T10:00:02Z' })).toBe(true);
    expect(isNewAccount({ email_confirmed_at: '2026-01-01T10:00:00Z', last_sign_in_at: '2026-02-01T10:00:00Z' })).toBe(false);
    expect(isNewAccount(null)).toBe(false);
  });

  it('names only methods the store has, each in one feature', () => {
    const all = Object.values(STORE_FEATURES).flat();
    expect(new Set(all).size).toBe(all.length);
    const store = new Store() as unknown as Record<string, unknown>;
    for (const name of all) expect(typeof store[name], name).toBe('function');
  });

  it('counts an edit that changed something, and nothing else', () => {
    const store = new Store();
    const seen: string[] = [];
    countStore(store, (f, a) => seen.push(`${f}:${a}`));
    store.undo();
    store.toggleStep(0, 0, 0);
    store.undo();
    expect(seen).toEqual(['notes:toggleStep', 'history:undo']);
  });
});
