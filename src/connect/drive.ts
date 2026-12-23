import { tl } from '../i18n.svelte';

/**
 * Google Drive as a sample source: a folder shared as "anyone with the link" is listed and read straight from the
 * browser with an API key. No sign-in and no server; the key only reads what is already public. It ends up in the
 * page, so it must be restricted to this site and to the Drive API (see README).
 */
export const DRIVE_KEY: string = import.meta.env.VITE_GOOGLE_API_KEY ?? '';

/** Larger files are refused before the download: 60 s (the sampler's limit) of 96 kHz stereo float is about 46 MB. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

const API = 'https://www.googleapis.com/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const AUDIO_EXT = /\.(wav|wave|mp3|ogg|oga|opus|flac|m4a|aac|aiff?|webm)$/i;

export interface DriveFolder { id: string; name: string }
export interface DriveSample { id: string; name: string; bytes: number }
export interface DriveListing { folders: DriveFolder[]; samples: DriveSample[] }

/** The folder id in a Drive link (or a bare id); null when the text is neither. */
export function folderId(text: string): string | null {
  const s = text.trim();
  if (/^[\w-]{15,}$/.test(s)) return s;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (url.hostname !== 'drive.google.com') return null;
  const id = url.pathname.match(/\/folders\/([\w-]+)/)?.[1] ?? url.searchParams.get('id');
  return id && /^[\w-]+$/.test(id) ? id : null;
}

async function request(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  const query = new URLSearchParams({ ...params, supportsAllDrives: 'true', key: DRIVE_KEY });
  let res: Response;
  try {
    res = await fetch(`${API}${path}?${query}`, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(tl('No connection to Google Drive'));
  }
  if (res.ok) return res;
  if (res.status === 404) throw new Error(tl('Not found. Share the folder as “Anyone with the link” and try again.'));
  const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
  const reason = body?.error?.errors?.[0]?.reason ?? '';
  if (res.status === 429 || /limitExceeded/i.test(reason)) throw new Error(tl('Google Drive is busy. Try again in a minute.'));
  throw new Error(tl('Google Drive refused: {reason}', { reason: body?.error?.message ?? res.status }));
}

/** Opens a shared folder by its id: checks that it is a folder and gets its name. */
export async function openFolder(id: string, signal?: AbortSignal): Promise<DriveFolder> {
  const f = (await (await request(`/${id}`, { fields: 'id,name,mimeType' }, signal)).json()) as { id: string; name: string; mimeType: string };
  if (f.mimeType !== FOLDER) throw new Error(tl('This link is not a folder'));
  return { id: f.id, name: f.name };
}

/** Subfolders and audio files directly inside a folder, by name. */
export async function listFolder(id: string, signal?: AbortSignal): Promise<DriveListing> {
  const out: DriveListing = { folders: [], samples: [] };
  let pageToken = '';
  do {
    const res = await request('', {
      q: `'${id}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,size)',
      orderBy: 'name_natural',
      pageSize: '1000',
      includeItemsFromAllDrives: 'true',
      ...(pageToken ? { pageToken } : {}),
    }, signal);
    const page = (await res.json()) as { nextPageToken?: string; files?: { id: string; name: string; mimeType: string; size?: string }[] };
    for (const f of page.files ?? []) {
      if (f.mimeType === FOLDER) out.folders.push({ id: f.id, name: f.name });
      // Drive often stores WAV and FLAC as application/octet-stream: the extension counts too
      else if (f.mimeType.startsWith('audio/') || AUDIO_EXT.test(f.name)) out.samples.push({ id: f.id, name: f.name, bytes: Number(f.size) || 0 });
    }
    pageToken = page.nextPageToken ?? '';
  } while (pageToken);
  return out;
}

export async function downloadSample(s: DriveSample, signal?: AbortSignal): Promise<Blob> {
  if (s.bytes > MAX_FILE_BYTES) throw new Error(tl('The file is larger than {n} MB', { n: MAX_FILE_BYTES / 1024 / 1024 }));
  return (await request(`/${s.id}`, { alt: 'media' }, signal)).blob();
}

// --- the connected folder is remembered on this device ---

const STORE_KEY = 'groove.drive';

export function savedFolder(): DriveFolder | null {
  try {
    const f = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as DriveFolder | null;
    return f && folderId(f.id) && typeof f.name === 'string' ? { id: f.id, name: f.name } : null;
  } catch {
    return null;
  }
}

export function saveFolder(f: DriveFolder | null): void {
  try {
    if (f) localStorage.setItem(STORE_KEY, JSON.stringify(f));
    else localStorage.removeItem(STORE_KEY);
  } catch { /* no storage: connected until the page closes */ }
}
