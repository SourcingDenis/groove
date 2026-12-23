/**
 * A sound from a description, made by ElevenLabs with the person's own key. The key stays in this browser: it is
 * never part of a project, a link, an export or the sync. A request goes out only when it is asked for by hand, since
 * every one costs credits.
 */
export const SOUND_HOST = 'https://api.elevenlabs.io';
export const SOUND_MODEL = 'eleven_text_to_sound_v3';
export const KEY_PAGE = 'https://elevenlabs.io/app/settings/api-keys';
export const MIN_SECONDS = 0.5;
export const MAX_SECONDS = 30;
export const MAX_TEXT = 450;
/** what the service's price list says for a sound of a chosen length */
const CREDITS_PER_SECOND = 40;
export const creditsFor = (seconds: number) => Math.ceil(seconds * CREDITS_PER_SECOND);

/** What the sound is for: a note to be played at other pitches, a single hit, or anything at all. */
export type SoundUse = 'note' | 'hit' | 'any';
export interface SoundAsk { text: string; seconds: number; loop: boolean; use: SoundUse }

const CONTEXT: Record<SoundUse, string> = {
  note: 'single sustained musical note at one steady pitch, dry, isolated instrument sample, no melody, no chords, no background',
  hit: 'single one-shot drum hit, dry, isolated sample, starts immediately, no rhythm, no background',
  any: 'dry, isolated sample, no background noise',
};
export const promptFor = (a: Pick<SoundAsk, 'text' | 'use'>) => `${a.text.trim().slice(0, MAX_TEXT)}. ${CONTEXT[a.use]}`;

export function soundRequest(key: string, a: SoundAsk): { url: string; init: RequestInit } {
  const seconds = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.round(a.seconds * 10) / 10));
  return {
    url: `${SOUND_HOST}/v1/sound-generation?output_format=mp3_44100_128`,
    init: {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: promptFor(a), duration_seconds: seconds, loop: a.loop, prompt_influence: 0.5, model_id: SOUND_MODEL }),
    },
  };
}

export type SoundFault = 'key' | 'rights' | 'credits' | 'text' | 'busy' | 'offline' | 'other';
export class SoundError extends Error {
  readonly fault: SoundFault;
  constructor(fault: SoundFault, detail = '') {
    super(detail || fault);
    this.fault = fault;
  }
}

/** The service answers out of credits with the same 401 as a bad key: only the body tells them apart. */
export function faultOf(status: number, body: string): SoundFault {
  const said = body.toLowerCase();
  if (status === 402 || said.includes('quota') || said.includes('credit')) return 'credits';
  if (status === 403 || said.includes('missing_permissions')) return 'rights';
  if (status === 401) return 'key';
  if (status === 400 || status === 422) return 'text';
  if (status === 429 || status === 503) return 'busy';
  return 'other';
}

/** One request, one sound. Never tried again by itself. */
export async function createSound(key: string, a: SoundAsk, signal?: AbortSignal, send: typeof fetch = fetch): Promise<Blob> {
  const { url, init } = soundRequest(key, a);
  let res: Response;
  try {
    res = await send(url, { ...init, signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new SoundError('offline');
  }
  if (!res.ok) throw new SoundError(faultOf(res.status, await res.text().catch(() => '')), String(res.status));
  const blob = await res.blob();
  if (!blob.size) throw new SoundError('other', 'empty');
  return blob;
}

// --- the key ---
const KEY = 'groove.soundKey';
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const box = (): Box | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);
export function loadSoundKey(s: Box | undefined = box()): string {
  try { return s?.getItem(KEY) ?? ''; } catch { return ''; }
}
export function saveSoundKey(key: string, s: Box | undefined = box()): void {
  try { if (key.trim()) s?.setItem(KEY, key.trim()); else s?.removeItem(KEY); } catch { /* private mode: it lasts until the page closes */ }
}
