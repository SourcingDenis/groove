/**
 * What is measured, sent to Google Analytics. Nothing at all without VITE_GA_ID, on a developer's machine or in an
 * automated browser. Consent Mode: until the person says yes, Google gets signals without cookies; advertising is
 * never allowed. No email, no ids, no names of projects, nothing that was written: only which buttons were used.
 */

/** Every event there is, with what it carries. */
export interface Events {
  make_open: { from: string };
  make_step: { step: number; link: string; style: string };
  make_roll: { link: string; style: string };
  make_tool: { action: string };
  make_ready: { style: string };
  made_opened: { style: string };
  sign_up_start: { method: 'google' | 'email'; from: string };
  sign_up: { method: 'google' | 'email'; from: string };
  login: { method: 'google' | 'email'; from: string };
  sign_up_error: { reason: string };
  share_publish: { again: string };
  shared_open: { found: string };
  shared_play: { mode: string };
  remix_open: Record<string, never>;
  remix_publish: Record<string, never>;
  feature_use: { feature: string; action: string };
}

export const GA_ID: string = (import.meta.env?.VITE_GA_ID as string | undefined) ?? '';
const CONSENT_KEY = 'groove.consent';
const FROM_KEY = 'groove.from';
/** one `feature_use` per action in this long: a knob being turned is one use, not hundreds */
export const QUIET_MS = 30_000;

export type Consent = 'granted' | 'denied';

/** Is this a visit to count at all? */
export function measurable(id: string, host: string, webdriver: boolean): boolean {
  return /^G-[A-Z0-9]+$/.test(id) && !webdriver && !/^(localhost|127\.|192\.168\.|10\.|\[::1\])/.test(host) && !host.endsWith('.local');
}

/**
 * The address as Google may have it: a beat travels in the address (`#beat=…`, `#/app/beat/…`), a sign-in brings a
 * code back in it. Only the page's path, a plain route and the campaign tags are left.
 */
export function cleanUrl(href: string): string {
  let u: URL;
  try { u = new URL(href); } catch { return ''; }
  const query = [...u.searchParams].filter(([k]) => /^(utm_[a-z]+|gclid)$/.test(k));
  const search = query.length ? `?${new URLSearchParams(query)}` : '';
  let hash = u.hash.replace(/^(#\/app\/(?:beat|sound|s|link)|#\/s)\/.*$/, '$1');
  if (!/^#\/[a-z0-9/-]*$/.test(hash)) hash = '';
  return u.origin + u.pathname + search + hash;
}

type Gtag = (...args: unknown[]) => void;
let gtag: Gtag | null = null;
let place = 'home';
let before = '';
const last = new Map<string, number>();

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } };

export const active = () => gtag !== null;
export function consent(): Consent | null {
  const v = read(CONSENT_KEY);
  return v === 'granted' || v === 'denied' ? v : null;
}
export function setConsent(c: Consent) {
  write(CONSENT_KEY, c);
  gtag?.('consent', 'update', { analytics_storage: c });
}

/** Called once, after the sign-in's code has been taken out of the address (main.ts). */
export function initAnalytics(id = GA_ID) {
  if (gtag || typeof window === 'undefined' || !measurable(id, location.hostname, !!navigator.webdriver)) return;
  const w = window as unknown as { dataLayer: unknown[] };
  w.dataLayer ??= [];
  // Google's tag reads `arguments` objects, not arrays
  gtag = function () { w.dataLayer.push(arguments); } as Gtag;
  gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  if (consent() === 'granted') gtag('consent', 'update', { analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: cleanUrl(location.href),
    page_referrer: cleanUrl(document.referrer),
  });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(s);
}

export function track<K extends keyof Events>(name: K, params: Events[K]) {
  gtag?.('event', name, params);
}

/** A screen came up. `name` is the route, never the document's title. */
export function page(name: string) {
  if (name !== place) before = place;
  place = name;
  if (!gtag) return;
  const page_location = cleanUrl(location.href);
  gtag('set', { page_location, page_title: name });
  gtag('event', 'page_view', { page_location, page_title: name });
}

/** The screen before this one, '' on the first. */
export const cameFrom = () => before;

/** A feature of the app was used. */
export function used(feature: string, action: string, now = Date.now()) {
  const key = `${feature}:${action}`;
  if (now - (last.get(key) ?? -Infinity) < QUIET_MS) return;
  last.set(key, now);
  track('feature_use', { feature, action });
}

/** A sign-in was asked for: where from is remembered, as the way there leaves the page. */
export function signInStarted(method: 'google' | 'email') {
  write(FROM_KEY, place);
  track('sign_up_start', { method, from: place });
}

/** New account or a return: an account's address is confirmed at its very first sign-in. */
export function isNewAccount(user: { email_confirmed_at?: string | null; last_sign_in_at?: string | null } | null | undefined): boolean {
  const first = Date.parse(user?.email_confirmed_at ?? '');
  const now = Date.parse(user?.last_sign_in_at ?? '');
  return Number.isFinite(first) && Number.isFinite(now) && Math.abs(now - first) < 60_000;
}

export function signedIn(user: (Parameters<typeof isNewAccount>[0] & { app_metadata?: { provider?: string } }) | null | undefined) {
  const method = user?.app_metadata?.provider === 'google' ? 'google' : 'email';
  track(isNewAccount(user) ? 'sign_up' : 'login', { method, from: read(FROM_KEY) ?? place });
}
