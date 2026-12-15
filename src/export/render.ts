import * as Tone from 'tone';
import { Engine } from '../engine/engine';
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
  // JSON round-trip: `project` can be a Svelte $state proxy, which structuredClone rejects
  const p: Project = JSON.parse(JSON.stringify(project));
  // `scene`: only the current scene, even when there is an arrangement (ideas keep one loop)
  if (opts.scene) p.arr = [];
  p.mode = p.arr.length > 0 ? 'arrangement' : 'session';
  const loops = opts.loops ?? LOOPS_WITHOUT_ARR;
  const duration = renderSeconds(p, loops) + TAIL_SECONDS;

  const buf = await Tone.Offline(async () => {
    const engine = new Engine(new Store(p), true);
    await engine.ensureBuilt();
    engine.startAt(0);
    // the music ends where the arrangement ends; the tail is only what is still ringing
    Tone.getTransport().stop(renderSeconds(p, loops));
  }, duration, 2, 44100);

  return audioBufferToWav(buf.get() as AudioBuffer);
}

/** Decode a recorded container blob (webm/ogg/mp4) and re-encode it as WAV. */
export async function blobToWav(blob: Blob): Promise<Blob> {
  const data = await blob.arrayBuffer();
  const buf = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
  return audioBufferToWav(buf);
}
