import * as Tone from 'tone';
import { Engine } from '../engine/engine';
import { stemName, stemTracks } from './stems';
import { arrBars, BAR_STEPS } from '../arrangement';
import type { Project } from '../model';
import { Store } from '../store/store';
import { audioBufferToWav } from './wav';

const TAIL_SECONDS = 2.5;
const LOOPS_WITHOUT_ARR = 4;

/** Seconds of music (without tail) that `renderProject` will produce. */
export function renderSeconds(project: Project, loops = LOOPS_WITHOUT_ARR): number {
  const steps =
    project.arr.length > 0
      ? arrBars(project.arr) * BAR_STEPS
      : (project.patterns[project.current]?.length ?? 16) * loops;
  return steps * (60 / project.bpm / 4);
}

/**
 * Renders the arrangement (or, with an empty one, the current pattern x4) faster than
 * real time, with the same Engine the live view uses.
 */
export async function renderProject(project: Project, opts: { loops?: number; scene?: boolean } = {}): Promise<Blob> {
  const p = plain(project);
  // `scene`: only the current scene, even when there is an arrangement (ideas keep one loop)
  if (opts.scene) p.arr = [];
  return audioBufferToWav(await renderBuffer(p, opts.loops));
}

// JSON round-trip: `project` can be a Svelte $state proxy, which structuredClone rejects
const plain = (project: Project): Project => JSON.parse(JSON.stringify(project));

/**
 * Renders each stem track on its own (soloed) through the same mix, so the stems sum to
 * roughly the full render: the shared delay / reverb returns and the master bus are included.
 */
export async function renderStems(project: Project, onProgress?: (done: number, total: number) => void): Promise<{ name: string; data: Uint8Array }[]> {
  const base = plain(project);
  const list = stemTracks(base);
  const out: { name: string; data: Uint8Array }[] = [];
  for (const [k, i] of list.entries()) {
    onProgress?.(k, list.length);
    const p = plain(base);
    // solo alone: the mutes stay, so a kick muted in the mix does not duck the stems either
    p.tracks.forEach((t, j) => { t.solo = j === i; });
    const wav = audioBufferToWav(await renderBuffer(p));
    out.push({ name: stemName(i, p.tracks[i].name), data: new Uint8Array(await wav.arrayBuffer()) });
  }
  onProgress?.(list.length, list.length);
  return out;
}

/**
 * One clip as a seamless loop, for freezing it into audio: `track` alone in `scene`, rendered through its
 * sound, devices, fader and sends. Two passes are rendered and the second is kept, so what rings over the
 * loop point (a delay, a reverb) is already in its start. Returns the WAV and its length in bars.
 */
export async function renderClipLoop(project: Project, track: number, scene: number): Promise<{ wav: Blob; bars: number }> {
  const p = plain(project);
  p.arr = [];
  p.current = scene;
  p.tracks.forEach((t, j) => { t.solo = j === track; });
  const steps = p.patterns[scene]?.length ?? BAR_STEPS;
  const buf = await renderBuffer(p, 2);
  const sr = buf.sampleRate;
  const len = Math.round(steps * (60 / p.bpm / 4) * sr);
  const out = new AudioBuffer({ length: len, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(len, 2 * len), c);
  return { wav: audioBufferToWav(out), bars: Math.max(1, Math.round(steps / BAR_STEPS)) };
}

async function renderBuffer(p: Project, loopsIn?: number): Promise<AudioBuffer> {
  p.mode = p.arr.length > 0 ? 'arrangement' : 'session';
  const loops = loopsIn ?? LOOPS_WITHOUT_ARR;
  const duration = renderSeconds(p, loops) + TAIL_SECONDS;

  const buf = await Tone.Offline(async () => {
    const engine = new Engine(new Store(p), true);
    await engine.ensureBuilt();
    engine.startAt(0);
    // the music ends where the arrangement ends; the tail is only what is still ringing
    Tone.getTransport().stop(renderSeconds(p, loops));
  }, duration, 2, 44100);

  return buf.get() as AudioBuffer;
}

/** Decode a recorded container blob (webm/ogg/mp4) and re-encode it as WAV. */
export async function blobToWav(blob: Blob): Promise<Blob> {
  const data = await blob.arrayBuffer();
  const buf = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
  return audioBufferToWav(buf);
}
