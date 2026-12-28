import * as Tone from 'tone';
import { unlock } from '../engine/context';
import { openMic } from '../engine/mic';
import { Scope, type ScopeRead } from '../engine/scope';

/**
 * Sound from outside Groove for the visuals: what the computer plays (the sound that comes with a shared screen), or an
 * audio input (a microphone, an interface, BlackHole). It is only read here: never sent to the speakers, never recorded.
 */
export type Outside = 'computer' | 'input';

/** The rings of the board, one for each part of the spectrum. */
export const BANDS = [
  { name: 'Sub', from: 25, to: 80 },
  { name: 'Bass', from: 80, to: 200 },
  { name: 'Low mid', from: 200, to: 600 },
  { name: 'Mid', from: 600, to: 2000 },
  { name: 'High', from: 2000, to: 6000 },
  { name: 'Air', from: 6000, to: 16000 },
] as const;

/** The strongest bin of every band, dB. */
export function bandLevels(spectrum: ArrayLike<number>, hz: number): number[] {
  const per = hz / 2 / spectrum.length;
  return BANDS.map(({ from, to }) => {
    const lo = Math.max(1, Math.floor(from / per));
    const hi = Math.min(spectrum.length, Math.max(lo + 1, Math.ceil(to / per)));
    let top = -120;
    for (let k = lo; k < hi; k++) if (spectrum[k] > top) top = spectrum[k];
    return top;
  });
}

/** A kick begins where the lows jump over what they have just been. */
export class Kicks {
  private mean = -100;
  private before = -120;
  private last = -Infinity;
  private at = 0;

  /** `low` in dB at `now` ms; returns the strength 0..1 of a kick that begins here, or 0 */
  hear(low: number, now: number): number {
    const dt = Math.min(0.1, Math.max(0, (now - this.at) / 1000));
    this.at = now;
    const jump = low - this.mean;
    const kick = low > -55 && jump > 6 && low > this.before + 2 && now - this.last > 200;
    this.before = low;
    this.mean += (Math.max(-100, low) - this.mean) * (1 - Math.exp(-dt / 0.4));
    if (!kick) return 0;
    this.last = now;
    return Math.min(1, Math.max(0.35, jump / 18));
  }
}

export interface Heard {
  /** 64 FFT bins in dB, as engine.bins() gives them */
  bins: Float32Array;
  /** 0..1, as engine.master().level */
  level: number;
  /** the six bands, dB */
  bands: number[];
  /** strength of a kick that has just begun; 0 = none */
  kick: number;
}

export interface Listening {
  readonly kind: Outside;
  /** the input's own name; for the computer's sound an English source string */
  readonly label: string;
  readonly deviceId: string;
  /** reads the sound: once a frame */
  poll(now: number): Heard;
  /** for the board's wave and relief */
  scope(): ScopeRead;
  /** the person stopped sharing, or the input was unplugged */
  onEnded: (() => void) | null;
  close(): void;
}

/** What to tell the person: English source strings, for tl(). */
export const SHARE_SAYS = {
  unsupported: 'This browser cannot share the computer’s sound. Use Chrome or Edge.',
  silent: 'No sound came with the share. Share again and turn on “Also share system audio” (on a Mac: Chrome 141 or newer, macOS 14.2 or newer).',
  system: 'The computer does not let the browser record the screen. On a Mac: System Settings → Privacy & Security → Screen & System Audio Recording.',
  cancelled: 'Nothing was shared.',
  failed: 'The sound did not start. Try again.',
} as const;
export class ShareError extends Error {
  constructor(public problem: keyof typeof SHARE_SAYS) { super(problem); }
}

/** A computer's browser can share its sound; a phone or tablet has none to give. */
export const canShare = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  && !(typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches);

async function listen(stream: MediaStream, kind: Outside, label: string, deviceId: string, release: () => void): Promise<Listening> {
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); release(); };
  try {
    await unlock();
    const ctx = Tone.getContext();
    const node = ctx.createMediaStreamSource(stream);
    const hub = new Tone.Gain(1);
    Tone.connect(node, hub);
    const analyser = (size: number, smoothing: number) => { const a = ctx.createAnalyser(); a.fftSize = size; a.smoothingTimeConstant = smoothing; Tone.connect(hub, a); return a; };
    // one for the bands and the kicks, quick; one like the engine's own for the pictures that follow the sound
    const quick = analyser(2048, 0);
    const soft = analyser(128, 0.8);
    const bins = new Float32Array(soft.frequencyBinCount);
    const spectrum = new Float32Array(quick.frequencyBinCount);
    const wave = new Float32Array(quick.fftSize);
    const kicks = new Kicks();
    let scope: Scope | null = null;
    let rms = 0;
    let closed = false;
    const me: Listening = {
      kind, label, deviceId,
      onEnded: null,
      poll(now) {
        soft.getFloatFrequencyData(bins);
        quick.getFloatFrequencyData(spectrum);
        quick.getFloatTimeDomainData(wave);
        let sum = 0;
        for (const v of wave) sum += v * v;
        rms = Math.max(Math.sqrt(sum / wave.length), rms * 0.8);
        const db = 20 * Math.log10(rms || 1e-6);
        const bands = bandLevels(spectrum, ctx.sampleRate);
        return { bins, level: Math.min(1, Math.max(0, (db + 60) / 60)), bands, kick: kicks.hear(Math.max(bands[0], bands[1]), now) };
      },
      scope: () => (scope ??= new Scope(hub)).read(),
      close() {
        if (closed) return;
        closed = true;
        stop();
        scope?.dispose();
        node.disconnect();
        hub.dispose();
        quick.disconnect();
        soft.disconnect();
      },
    };
    stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => { if (!closed) me.onEnded?.(); }));
    return me;
  } catch (e) {
    stop();
    throw e;
  }
}

/** The sound of the computer, through the browser's "share your screen": throws a ShareError. */
export async function openComputer(): Promise<Listening> {
  if (!canShare()) throw new ShareError('unsupported');
  let stream: MediaStream;
  try {
    // a picture must be asked for too; it is not looked at, so a small slow one
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: 320, frameRate: 1 },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
    } as DisplayMediaStreamOptions);
  } catch (e) {
    const { name, message } = e as Error;
    throw new ShareError(name !== 'NotAllowedError' ? 'failed' : /system/i.test(message) ? 'system' : 'cancelled');
  }
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((t) => t.stop());
    throw new ShareError('silent');
  }
  return listen(stream, 'computer', 'Computer sound', '', () => {});
}

/** An audio input, as it is: no echo cancelling or gain of the browser's own. Throws a MicError. */
export async function openInput(deviceId = ''): Promise<Listening> {
  const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  // the chosen one may have been unplugged since: then the usual one
  const mic = await openMic(deviceId ? { ...plain, deviceId: { exact: deviceId } } : plain).catch((e) => { if (deviceId) return openMic(plain); throw e; });
  const track = mic.stream.getAudioTracks()[0];
  return listen(mic.stream, 'input', track?.label || 'Audio input', track?.getSettings().deviceId ?? '', mic.close);
}

/** The audio inputs; their names are known only once one has been allowed. */
export async function inputs(): Promise<{ id: string; label: string }[]> {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  return all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.label).map((d) => ({ id: d.deviceId, label: d.label }));
}
