export interface Take {
  /** mono samples starting at the first beat of the first bar */
  samples: Float32Array;
  sr: number;
}

export type CaptureError = 'denied' | 'unavailable';

/**
 * Record `bars` bars from the microphone after a one-bar count-in, with a click on every beat.
 * `onBeat(n, countIn)` fires roughly on each click so the UI can show where we are.
 * Use headphones: the click would otherwise leak into the microphone.
 */
export async function recordTake(bpm: number, bars: number, onBeat: (beat: number, countIn: boolean) => void, signal?: AbortSignal): Promise<Take> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable' satisfies CaptureError);
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    throw new Error('denied' satisfies CaptureError);
  }
  // A context of its own: Tone's wrapped context has no ScriptProcessor, and the click and the
  // microphone only need to share one clock, not the engine's.
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  const chunks: Float32Array[] = [];
  proc.onaudioprocess = (e) => chunks.push(Float32Array.from(e.inputBuffer.getChannelData(0)));
  source.connect(proc);
  proc.connect(mute);
  mute.connect(ctx.destination);
  const connected = ctx.currentTime;

  const beat = 60 / bpm;
  const first = connected + 0.15;
  const beats = 4 + bars * 4;
  const timers: ReturnType<typeof setTimeout>[] = [];
  for (let b = 0; b < beats; b++) {
    const at = first + b * beat;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = b % 4 === 0 ? 1500 : 1000;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.3, at + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
    osc.connect(g).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.06);
    timers.push(setTimeout(() => onBeat(b < 4 ? b + 1 : b - 3, b < 4), Math.max(0, (at - ctx.currentTime) * 1000)));
  }
  const endAt = first + beats * beat + 0.25;
  const cleanup = () => {
    timers.forEach(clearTimeout);
    proc.onaudioprocess = null;
    source.disconnect();
    proc.disconnect();
    mute.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  await new Promise<void>((resolve, reject) => {
    const poll = setInterval(() => {
      if (signal?.aborted) { clearInterval(poll); cleanup(); reject(new Error('aborted')); }
      else if (ctx.currentTime >= endAt) { clearInterval(poll); resolve(); }
    }, 30);
  });
  cleanup();
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  const sr = ctx.sampleRate;
  const startSample = Math.round((first + 4 * beat - connected) * sr);
  return { samples: all.subarray(Math.min(startSample, all.length)), sr };
}
