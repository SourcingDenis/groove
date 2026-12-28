import * as Tone from 'tone';
import { claimSession } from './mic';

let ready = false;
let watching = false;

/**
 * Create the audio context. Must run before any Tone node is built, and `unlock`
 * must be called from a user gesture (iOS / Chrome autoplay rules).
 */
export function setupContext() {
  if (ready) return;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // Stability over instant response on phones: a longer lookahead rides out main-thread hiccups.
  Tone.setContext(new Tone.Context({ latencyHint: 'interactive', lookAhead: coarse ? 0.15 : 0.1 }));
  ready = true;
}

export async function unlock() {
  setupContext();
  // Safari 17+: without this the iPhone silent switch mutes Web Audio.
  claimSession();
  await Tone.start();
  if (typeof document !== 'undefined' && !watching) {
    watching = true;
    const wake = () => {
      const ctx = Tone.getContext();
      if (document.visibilityState === 'visible' && ctx.state !== 'running') void ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', wake);
    // a call or Siri stops the sound of an iPhone without hiding the page, and only a touch may bring it back
    document.addEventListener('pointerup', wake, true);
  }
}
