import { APP_HASH, MAKE_HASH, START_HASH, TRACK_HASH } from '../ui/site/route';
import { isWaiting, waitForSignIn } from '../ui/site/made';
import type { AuthError, SupabaseClient } from '@supabase/supabase-js';
import { tl } from '../i18n.svelte';
import { signedIn, signInStarted, track } from '../analytics';

/**
 * Optional accounts, on Supabase Auth: Google, or an email with a one-time code / link (no passwords). The site stays
 * static: both values below are public by design. Without them every trace of accounts is hidden. The Supabase code is
 * a chunk of its own, loaded only for someone who is signed in or is signing in.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
export const ACCOUNTS = !!SUPABASE_URL && !!SUPABASE_KEY;

/** where Supabase keeps the session in localStorage */
export const SESSION_KEY = 'groove.account';

/** The email in a stored session; null when there is none. */
export function storedEmail(raw: string | null): string | null {
  try {
    const email: unknown = JSON.parse(raw ?? 'null')?.user?.email;
    return typeof email === 'string' && email ? email : null;
  } catch {
    return null;
  }
}

function readEmail(): string | null {
  try { return storedEmail(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}

/** `email`: who is signed in. `codeFor`: the address a code was just sent to; it outlives the sheet, as people leave it to read their mail. */
export const account = $state<{ email: string | null; codeFor: string | null }>({ email: ACCOUNTS ? readEmail() : null, codeFor: null });

/** The site leads into the app through a sign-in: true until someone is signed in. */
export const signInFirst = () => ACCOUNTS && !account.email;

let client: Promise<SupabaseClient> | null = null;
export function supabase(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: false, storageKey: SESSION_KEY } });
    // the stored session is the truth: offline, an expired one is reported as "none" but is still there to be renewed
    c.auth.onAuthStateChange(() => { account.email = readEmail(); });
    return c;
  }).catch((e) => { client = null; throw e; });
  return client;
}

/** Supabase's error in words for the person. */
export function reason(e: Partial<Pick<AuthError, 'code' | 'name' | 'message'>>): string {
  switch (e.code) {
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return tl('Too many attempts. Wait a little and try again.');
    case 'email_address_invalid':
    case 'validation_failed': return tl('Check the email address.');
    case 'otp_expired': return tl('The code or link is wrong or has expired.');
    // a link opened in another browser: the one that asked for it holds the other half of the key
    case 'flow_state_not_found':
    case 'pkce_code_verifier_not_found':
    case 'bad_code_verifier': return tl('Open the link in the same browser where you asked for it, or type the code.');
    case 'access_denied': return tl('Sign-in was cancelled.');
  }
  if (e.name === 'AuthRetryableFetchError' || e instanceof TypeError) return tl('No connection. Check the internet and try again.');
  return tl('Sign-in failed: {reason}', { reason: e.message || e.code || '?' });
}

/** Runs one request; resolves with what went wrong, or '' when it worked. */
async function run(ask: (auth: SupabaseClient['auth']) => Promise<{ error: AuthError | null }>): Promise<string> {
  try {
    const { error } = await ask((await supabase()).auth);
    return error ? reason(error) : '';
  } catch (e) {
    return reason(e as Error);
  }
}

const AFTER = 'groove.after';
/** Leaves for Google's page and comes back to this one with `?code=`, then on to `after`: the link that was clicked. */
export function signInWithGoogle(after: string = APP_HASH): Promise<string> {
  if (after === TRACK_HASH) waitForSignIn();
  try { sessionStorage.setItem(AFTER, after); } catch { /* no storage: it comes back to the app's own start */ }
  signInStarted('google');
  return google();
}
/**
 * Where a sign-in was going, asked once. Only the app's own addresses count. A link from a letter opens a new tab, which
 * remembers nothing: there a made track that waits for its owner says where to go.
 */
function takeAfter(): string {
  try {
    const to = sessionStorage.getItem(AFTER);
    sessionStorage.removeItem(AFTER);
    if (to === START_HASH || to === TRACK_HASH) return to;
    return to === null && isWaiting() ? TRACK_HASH : APP_HASH;
  } catch { return APP_HASH; }
}
const google = () => run((a) => a.signInWithOAuth({ provider: 'google', options: { redirectTo: home() } }));

/** Sends the letter; a new address becomes a new user. */
export async function sendCode(email: string): Promise<string> {
  signInStarted('email');
  const err = await run((a) => a.signInWithOtp({ email, options: { emailRedirectTo: home() } }));
  if (!err) account.codeFor = email;
  return err;
}

export async function enterCode(code: string): Promise<string> {
  const email = account.codeFor ?? '';
  const err = await run(async (a) => {
    const r = await a.verifyOtp({ email, token: code.replace(/\s/g, ''), type: 'email' });
    if (!r.error) signedIn(r.data.user);
    return r;
  });
  if (!err) account.codeFor = null;
  return err;
}

/** On this device only. */
export const signOut = () => run((a) => a.signOut({ scope: 'local' }));

/** The site's root, also from a beat's page, whose <base> points there: the only address the sign-in may return to. */
const home = () => new URL('.', document.baseURI).href;

export interface AuthReturn { code?: string; error?: { code: string; message: string } }

/** What the sign-in brought back in the address; Supabase repeats errors in the hash. Null for any other address. */
export function parseReturn(search: string, hash: string): AuthReturn | null {
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const code = q.get('code');
  if (code) return { code };
  const from = q.has('error') ? q : h.has('error') ? h : null;
  if (!from) return null;
  return { error: { code: from.get('error_code') || from.get('error') || '', message: from.get('error_description') ?? '' } };
}

let returned: AuthReturn | null = null;

/** Before the first render: takes the answer out of the address and points it at the app instead of the start page. */
export function catchReturn(): void {
  if (!ACCOUNTS) return;
  returned = parseReturn(location.search, location.hash);
  if (!returned) return;
  const to = takeAfter();
  // a sign-in that did not happen leaves the track on the page that made it
  history.replaceState(null, '', `${location.pathname}${returned.error && to === TRACK_HASH ? MAKE_HASH : to}`);
}

/** When the app is up: finishes a sign-in that left for Google or for the mail, or renews the session. Null: nothing to tell. */
export async function resumeAccount(): Promise<{ error: string } | { email: string } | null> {
  const r = returned;
  returned = null;
  if (r) {
    const { code } = r;
    const error = code
      ? await run(async (a) => {
        const done = await a.exchangeCodeForSession(code);
        if (!done.error) signedIn(done.data.user);
        return done;
      })
      : reason(r.error!);
    // the error's code only: its words may name the address
    if (error) track('sign_up_error', { reason: r.error?.code || 'exchange' });
    return error ? { error } : { email: account.email ?? '' };
  }
  if (account.email) void supabase().catch(() => {});
  return null;
}
