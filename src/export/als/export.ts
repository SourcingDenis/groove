import { audibleTracks, clipsOf } from '../../engine/sequencer';
import type { Project } from '../../model';
import { renderClipLoop, renderTrack } from '../render';
import { zip, type ZipEntry } from '../zip';
import { blocksOf, liveSet, loopKey, SAMPLE_DIR, sampleCrc, sampleFile, sceneCount, type LiveAudio, type LiveSample } from './als';
import { cycleSteps } from './notes';

/** The longest loop rendered as audio, in steps: 8 bars. */
const MAX_AUDIO_CYCLE = 128;

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Bytes 40-43 of our own WAVs say how long the data is; four bytes a frame (16-bit stereo), 44.1 kHz. */
function sample(file: string, data: Uint8Array, beats: number): LiveSample {
  const view = new DataView(data.buffer, data.byteOffset);
  return { file, size: data.length, crc: sampleCrc(data), frames: view.getUint32(40, true) / view.getUint16(32, true), rate: view.getUint32(24, true), beats };
}

/** The sound of every audible track as files in `dir`: the arrangement as one file per track and every clip as a loop. */
export async function renderSound(p: Project, dir: string, onProgress?: (done: number, total: number) => void): Promise<{ audio: LiveAudio; files: ZipEntry[] }> {
  const audible = audibleTracks(p);
  const files: ZipEntry[] = [];
  const audio: LiveAudio = { song: new Map(), loops: new Map() };

  const jobs: (() => Promise<void>)[] = [];
  const add = async (file: string, wav: Blob, beats: number) => {
    const data = new Uint8Array(await wav.arrayBuffer());
    files.push({ name: `${dir}/${file}`, data });
    return sample(file, data, beats);
  };
  const scenes = sceneCount(p);
  p.tracks.forEach((_, i) => {
    if (!audible[i]) return;
    const blocks = blocksOf(p, i);
    if (blocks.length) jobs.push(async () => {
      const last = blocks[blocks.length - 1];
      audio.song.set(i, await add(sampleFile(p, i), await renderTrack(p, i), (last.start + last.bars) * 4));
    });
    p.patterns.slice(0, scenes).forEach((pt, s) => {
      if (!clipsOf(pt)[i] || !pt.steps[i].some((st) => st.on)) return;
      jobs.push(async () => {
        const steps = cycleSteps(p, i, s, MAX_AUDIO_CYCLE);
        const { wav } = await renderClipLoop(p, i, s, steps);
        audio.loops.set(loopKey(i, s), await add(sampleFile(p, i, s), wav, steps / 4));
      });
    });
  });
  for (const [k, job] of jobs.entries()) {
    onProgress?.(k, jobs.length);
    await job();
  }
  onProgress?.(jobs.length, jobs.length);
  return { audio, files };
}

/** The project as an Ableton Live project folder in a ZIP: the set and the sound of its tracks. */
export async function exportLive(source: Project, name: string, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const p: Project = JSON.parse(JSON.stringify(source));
  const folder = `${name} Project`;
  const { audio, files } = await renderSound(p, `${folder}/${SAMPLE_DIR}`, onProgress);

  // the empty "Ableton Project Info" folder is what makes a folder a Live project
  return zip([
    { name: `${folder}/Ableton Project Info/`, data: new Uint8Array() },
    { name: `${folder}/${name}.als`, data: await gzip(liveSet(p, audio, folder)) },
    ...files,
  ]);
}
