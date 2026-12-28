import { used } from '../analytics';
/**
 * The microphone, for everything that records. On an iPhone Groove holds the audio session as `playback`, so that the silent
 * switch does not mute it; Safari refuses the microphone in such a session at once, without asking the person. So the session is
 * `play-and-record` from before the question until the last recording has ended.
 */
type Session = { type: string };
const session = () => (typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { audioSession?: Session }).audioSession);
let users = 0;

/** Puts the session in the mode it should be in now. Also called on every start of playback, which must not end a recording. */
export function claimSession() {
  try {
    const s = session();
    const type = users ? 'play-and-record' : 'playback';
    if (s && s.type !== type) s.type = type;
  } catch { /* an older browser */ }
}

/** blocked: refused for this site, the browser will not ask again. dismissed: it will. */
export type MicProblem = 'blocked' | 'dismissed' | 'missing' | 'busy' | 'unavailable';
export class MicError extends Error {
  constructor(public problem: MicProblem) { super(problem); }
}

async function problemOf(e: unknown): Promise<MicProblem> {
  const name = (e as Error | null)?.name;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  if (name !== 'NotAllowedError' && name !== 'SecurityError') return 'busy';
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return state === 'prompt' ? 'dismissed' : 'blocked';
  } catch { return 'blocked'; }
}

/** Asks for the microphone (the browser shows its question if it has to). `close` lets it go; throws a MicError. */
export async function openMic(audio: MediaTrackConstraints | true = true): Promise<{ stream: MediaStream; close: () => void }> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unavailable');
  used('voice', 'mic');
  users++;
  claimSession();
  let open = true;
  const release = () => { if (open) { open = false; users--; claimSession(); } };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    return { stream, close: () => { stream.getTracks().forEach((t) => t.stop()); release(); } };
  } catch (e) {
    release();
    throw new MicError(await problemOf(e));
  }
}

/** What to tell the person: English source strings, for tl(). */
export const MIC_SAYS: Record<MicProblem, string> = {
  blocked: 'The microphone is blocked for this site, so the browser does not ask. Allow it in the site settings (the icon beside the address), then try again.',
  dismissed: 'Groove needs the microphone for this. Tap again and choose “Allow”.',
  missing: 'No microphone available here.',
  busy: 'The microphone did not start. Close other apps that use it and try again.',
  unavailable: 'This browser gives no access to the microphone. Open Groove in Safari or Chrome.',
};
export const micSays = (e: unknown): string => MIC_SAYS[e instanceof MicError ? e.problem : 'busy'];
