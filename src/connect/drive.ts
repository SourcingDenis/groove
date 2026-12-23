import { tl } from '../i18n.svelte';

/**
 * Google Drive as a sample source. The person signs in with Google and picks files in Google's own window; the
 * `drive.file` scope then lets the app read those files and nothing else in the Drive. Google keeps the list of
 * picked files, so they are there again after the next sign-in, on any device. No server and no API key: only the
 * public OAuth client ID. The access token lives in memory for about an hour and is never stored.
 */
export const DRIVE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/** Larger files are refused before the download: 60 s (the sampler's limit) of 96 kHz stereo float is about 46 MB. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

const API = 'https://www.googleapis.com/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const AUDIO_EXT = /\.(wav|wave|mp3|ogg|oga|opus|flac|m4a|aac|aiff?|webm)$/i;
/** What Google's window shows; Drive often stores WAV and FLAC as octet-stream. */
const PICKER_TYPES = [
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/opus', 'audio/flac', 'audio/x-flac',
  'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/aiff', 'audio/x-aiff', 'audio/webm', 'application/octet-stream',
].join(',');

export interface DriveSample { id: string; name: string; bytes: number }

/** The person has to sign in (again): the token is missing, expired or withdrawn. */
export class SignInNeeded extends Error {
  constructor() { super(tl('Sign in with Google again')); }
}

/** Drive often does not recognise WAV and FLAC, so the extension counts too. */
export const isAudio = (name: string, mimeType: string) => mimeType.startsWith('audio/') || AUDIO_EXT.test(name);

/** The Cloud project number, which the picker needs to grant the files to this app: a client ID starts with it. */
export const projectNumber = (clientId: string) => clientId.split('-')[0];

/** Two lists as one, without doubles, by name. */
export function mergeSamples(a: DriveSample[], b: DriveSample[]): DriveSample[] {
  const byId = new Map([...a, ...b].map((s) => [s.id, s]));
  return [...byId.values()].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
}

// --- Google's scripts, loaded only when the Drive sheet opens ---

declare const gapi: { load(name: string, o: { callback: () => void; onerror: () => void }): void };

const scripts = new Map<string, Promise<void>>();
function script(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => { el.remove(); scripts.delete(src); reject(new Error(tl('No connection to Google Drive'))); };
      document.head.append(el);
    });
    scripts.set(src, p);
  }
  return p;
}

/** Must be done before the sign-in tap: a popup opened after waiting for a download is blocked. */
export async function loadGoogle(): Promise<void> {
  await Promise.all([
    script('https://accounts.google.com/gsi/client'),
    script('https://apis.google.com/js/api.js').then(() => new Promise<void>((resolve, reject) =>
      gapi.load('picker', { callback: resolve, onerror: () => reject(new Error(tl('No connection to Google Drive'))) }))),
  ]);
}

// --- sign-in ---

let token: { value: string; until: number } | null = null;

export const signedIn = () => !!token && Date.now() < token.until;

/** Opens Google's sign-in popup: call it straight from a tap. False when the person closed it. */
export function signIn(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: DRIVE_CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error === 'access_denied') return resolve(false);
        if (r.error || !r.access_token) return reject(new Error(tl('Google Drive refused: {reason}', { reason: r.error_description || r.error })));
        // a minute early, so a request never starts with a token about to die
        token = { value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 };
        resolve(true);
      },
      error_callback: (e) => {
        if (e.type === 'popup_closed') resolve(false);
        else reject(new Error(e.type === 'popup_failed_to_open' ? tl('The browser blocked the sign-in window. Allow pop-ups and try again.') : e.message));
      },
    }).requestAccessToken({ prompt: '' });
  });
}

/** Withdraws the app's access to the Drive. */
export function signOut(): void {
  if (token) google.accounts.oauth2.revoke(token.value, () => {});
  token = null;
}

/** Google's file window over the page; resolves with the audio files picked, none when it was cancelled. */
export function pickSamples(locale: string): Promise<DriveSample[]> {
  if (!token || !signedIn()) return Promise.reject(new SignInNeeded());
  const { value } = token;
  return new Promise((resolve) => {
    const P = google.picker;
    const view = (own: boolean) => {
      const v = new P.DocsView(P.ViewId.DOCS);
      v.setIncludeFolders(true).setMode(P.DocsViewMode.LIST);
      if (own) v.setParent('root'); // folders as in Drive itself, from the top
      else v.setOwnedByMe(false);
      v.setMimeTypes(PICKER_TYPES);
      return v;
    };
    const picker = new P.PickerBuilder()
      .setAppId(projectNumber(DRIVE_CLIENT_ID))
      .setOAuthToken(value)
      .setLocale(locale as google.picker.Locales)
      .enableFeature(P.Feature.MULTISELECT_ENABLED)
      .addView(view(true))
      .addView(view(false))
      .setCallback((r) => {
        if (r.action !== P.Action.PICKED && r.action !== P.Action.CANCEL) return;
        picker.dispose();
        const docs = r.action === P.Action.PICKED ? r.docs ?? [] : [];
        resolve(docs.filter((d) => isAudio(d.name ?? '', d.mimeType ?? '')).map((d) => ({ id: d.id, name: d.name ?? '', bytes: Number(d.sizeBytes) || 0 })));
      })
      .build();
    picker.setVisible(true);
  });
}

// --- the files ---

async function request(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  if (!token || !signedIn()) throw new SignInNeeded();
  let res: Response;
  try {
    res = await fetch(`${API}${path}?${new URLSearchParams({ ...params, supportsAllDrives: 'true' })}`, {
      signal, headers: { Authorization: `Bearer ${token.value}` },
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(tl('No connection to Google Drive'));
  }
  if (res.ok) return res;
  if (res.status === 401) { token = null; throw new SignInNeeded(); }
  if (res.status === 404) throw new Error(tl('The file is no longer in Google Drive'));
  const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
  const reason = body?.error?.errors?.[0]?.reason ?? '';
  if (res.status === 429 || /limitExceeded/i.test(reason)) throw new Error(tl('Google Drive is busy. Try again in a minute.'));
  throw new Error(tl('Google Drive refused: {reason}', { reason: body?.error?.message ?? res.status }));
}

/** Every audio file picked so far: with `drive.file` Google lists only those. */
export async function listSamples(signal?: AbortSignal): Promise<DriveSample[]> {
  const out: DriveSample[] = [];
  let pageToken = '';
  do {
    const res = await request('', {
      q: 'trashed = false',
      fields: 'nextPageToken,files(id,name,mimeType,size)',
      pageSize: '1000',
      includeItemsFromAllDrives: 'true',
      ...(pageToken ? { pageToken } : {}),
    }, signal);
    const page = (await res.json()) as { nextPageToken?: string; files?: { id: string; name: string; mimeType: string; size?: string }[] };
    for (const f of page.files ?? []) if (isAudio(f.name, f.mimeType)) out.push({ id: f.id, name: f.name, bytes: Number(f.size) || 0 });
    pageToken = page.nextPageToken ?? '';
  } while (pageToken);
  return mergeSamples(out, []);
}

export async function downloadSample(s: DriveSample, signal?: AbortSignal): Promise<Blob> {
  if (s.bytes > MAX_FILE_BYTES) throw new Error(tl('The file is larger than {n} MB', { n: MAX_FILE_BYTES / 1024 / 1024 }));
  return (await request(`/${s.id}`, { alt: 'media' }, signal)).blob();
}
