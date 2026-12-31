import * as Tone from 'tone';
import { Engine } from '../engine/engine';
import { stemName, stemTracks } from './stems';
import { arrBars, BAR_STEPS } from '../arrangement';
import type { Project } from '../model';
import { spaceTail } from '../space';
import { keySources } from '../squeeze';
import { Store } from '../store/store';
import { removeTrack } from '../tracks';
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
    const wav = await renderTrack(base, i);
    out.push({ name: stemName(i, base.tracks[i].name), data: new Uint8Array(await wav.arrayBuffer()) });
  }
  onProgress?.(list.length, list.length);
  return out;
}

/** One track of the arrangement (or, with an empty one, of the current pattern x4), through the same mix. */
export async function renderTrack(project: Project, track: number): Promise<Blob> {
  const p = plain(project);
  // solo alone: the mutes stay, so a kick muted in the mix does not duck the stems either
  p.tracks.forEach((t, j) => { t.solo = j === track; });
  return audioBufferToWav(await renderBuffer(p));
}

/**
 * One clip as a seamless loop, for freezing it into audio: `track` alone in `scene`, rendered through its
 * sound, devices, fader and sends. Two passes are rendered and the second is kept, so what rings over the
 * loop point (a delay, a reverb) is already in its start. `loopSteps` is how much of the clip makes one pass: the
 * scene's length unless given (a shorter track or an a:b cycle takes its own time to come round).
 * Returns the WAV and its length in bars.
 */
export async function renderClipLoop(project: Project, track: number, scene: number, loopSteps?: number): Promise<{ wav: Blob; bars: number }> {
  const p = plain(project);
  p.arr = [];
  p.current = scene;
  p.tracks.forEach((t, j) => { t.solo = j === track; });
  // only this track is heard, and only kicks and the tracks its compressor listens to can move it: without the rest, the graph is built and rendered faster
  const keys = keySources(p.tracks, p.tracks.map((_, j) => j === track));
  for (let j = p.tracks.length - 1; j >= 0; j--) if (j !== track && p.tracks[j].kind !== 'kick' && !keys[j]) removeTrack(p, j);
  // a follow action would move on to another clip in the middle of the render
  p.patterns.forEach((pt) => { pt.follow = undefined; });
  const length = p.patterns[scene]?.length ?? BAR_STEPS;
  const steps = loopSteps ?? length;
  const buf = await renderBuffer(p, (2 * steps) / length);
  const sr = buf.sampleRate;
  const len = Math.round(steps * (60 / p.bpm / 4) * sr);
  const out = new AudioBuffer({ length: len, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(len, 2 * len), c);
  return { wav: audioBufferToWav(out), bars: Math.max(1, Math.round(steps / BAR_STEPS)) };
}

/** The mix with only these tracks in it. A silenced kick goes on ducking the others, so the parts fit the whole. */
export function renderOnly(project: Project, tracks: number[], opts: { sampleRate?: number; tail?: number } = {}): Promise<AudioBuffer> {
  const p = plain(project);
  p.tracks.forEach((t, i) => { t.solo = tracks.includes(i); });
  return renderBuffer(p, undefined, opts);
}

async function renderBuffer(p: Project, loopsIn?: number, { sampleRate = 44100, tail = TAIL_SECONDS } = {}): Promise<AudioBuffer> {
  p.mode = p.arr.length > 0 ? 'arrangement' : 'session';
  const loops = loopsIn ?? LOOPS_WITHOUT_ARR;
  const space = spaceTail(p);
  const duration = renderSeconds(p, loops) + Math.max(tail, space);

  const buf = await Tone.Offline(async () => {
    const engine = new Engine(new Store(p), true);
    await engine.ensureBuilt();
    engine.startAt(0);
    // the music ends where the arrangement ends; the tail is only what is still ringing
    Tone.getTransport().stop(renderSeconds(p, loops));
  }, duration, 2, sampleRate);

  const out = buf.get() as AudioBuffer;
  // a tail longer than the file (a held one never ends) leaves quietly instead of being cut off
  if (space > tail) {
    const n = Math.round(space * 0.25 * out.sampleRate);
    for (let c = 0; c < out.numberOfChannels; c++) {
      const x = out.getChannelData(c);
      for (let i = 0; i < n; i++) x[x.length - 1 - i] *= Math.sin((Math.PI / 2) * (i / n)) ** 2;
    }
  }
  return out;
}

/** Decode a recorded container blob (webm/ogg/mp4) and re-encode it as WAV. */
export async function blobToWav(blob: Blob): Promise<Blob> {
  const data = await blob.arrayBuffer();
  const buf = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
  return audioBufferToWav(buf);
}

/** The scene on screen first, then as few others as it takes to hear every track that has a clip. */
export function scenesToHear(p: Project): number[] {
  const left = new Set(p.tracks.flatMap((_, i) => (p.patterns.some((pt) => pt.has[i]) ? [i] : [])));
  const out: number[] = [];
  let next = p.current;
  while (left.size && next >= 0) {
    const has = p.patterns[next].has;
    const news = [...left].filter((i) => has[i]);
    if (news.length) { out.push(next); news.forEach((i) => left.delete(i)); }
    const count = (s: number) => [...left].filter((i) => p.patterns[s].has[i]).length;
    next = p.patterns.reduce((best, _, s) => (count(s) > (best < 0 ? 0 : count(best)) ? s : best), -1);
  }
  return out;
}

/** Bars of a scene that are listened to at most. */
const HEAR_BARS = 4;

/** Tracks rendered side by side: Web Audio has 32 channels at most. */
export const SPLIT_TRACKS = 16;

/** The groups of tracks to render for a scene: only those where somebody still has to be heard in it. */
export function splitGroups(wanted: boolean[], size = SPLIT_TRACKS): { from: number; count: number }[] {
  const out: { from: number; count: number }[] = [];
  for (let from = 0; from < wanted.length; from += size) {
    const part = wanted.slice(from, from + size);
    if (part.some((w) => w)) out.push({ from, count: part.length });
  }
  return out;
}

/**
 * Every track by itself after its devices, at a fader of 0 dB and with nothing muted: what the automatic mix measures.
 * One pass per scene; a track is heard in the first scene that has it. No sides: no clip anywhere.
 */
export async function renderTracks(project: Project, onProgress?: (done: number, total: number) => void): Promise<{ sides: Float32Array[]; sampleRate: number }[]> {
  const base = plain(project);
  base.arr = [];
  base.mode = 'session';
  base.tracks.forEach((t) => { t.vol = 0; t.muted = t.solo = false; t.sendA = t.sendB = 0; });
  // an automated fader would be measured instead of the sound
  for (const pt of base.patterns) if (pt.auto) pt.auto = pt.auto.filter((a) => a.param !== 'vol');
  const scenes = scenesToHear(base);
  const out: ({ sides: Float32Array[]; sampleRate: number } | null)[] = base.tracks.map(() => null);
  const sr = 44100;
  for (const [k, scene] of scenes.entries()) {
    onProgress?.(k, scenes.length);
    const p = plain(base);
    p.current = scene;
    const seconds = Math.min(renderSeconds(p, 1), (HEAR_BARS * 4 * 60) / p.bpm);
    const wanted = p.patterns[scene].has.map((has, i) => has && !out[i]);
    for (const { from, count } of splitGroups(wanted)) {
      const buf = (await Tone.Offline(async () => {
        const engine = new Engine(new Store(p), true);
        await engine.ensureBuilt();
        engine.splitTracks(from, count);
        engine.startAt(0);
      }, Math.max(1, seconds), count * 2, sr)).get() as AudioBuffer;
      for (let n = 0; n < count; n++) {
        if (wanted[from + n]) out[from + n] = { sides: [buf.getChannelData(n * 2), buf.getChannelData(n * 2 + 1)], sampleRate: sr };
      }
    }
  }
  return out.map((o) => o ?? { sides: [], sampleRate: sr });
}
