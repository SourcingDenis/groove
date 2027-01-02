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

/** How loud the microphone is at this moment (a peak, 0-1), for a picture of it. Nothing of it reaches the speakers. */
export async function micPeak(stream: MediaStream): Promise<{ read: () => number; close: () => void }> {
  await unlock();
  const ctx = Tone.getContext().rawContext as unknown as AudioContext;
  const node = ctx.createAnalyser();
  node.fftSize = 1024;
  const src = ctx.createMediaStreamSource(stream);
  src.connect(node);
  const d = new Float32Array(node.fftSize);
  return {
    read: () => { node.getFloatTimeDomainData(d); let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); return top; },
    close: () => src.disconnect(),
  };
}
