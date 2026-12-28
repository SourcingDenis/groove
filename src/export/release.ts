import { arrBars, BAR_STEPS } from '../arrangement';
import type { Project } from '../model';
import { pitchClassName, SCALES } from '../notes';
import { parts, removePart, resizePart, type Part, type SongEdit } from '../parts';
import { checkSound, trimmedLength, type Problem, type Report } from './check';
import { renderOnly, renderSeconds } from './render';
import { stemName, stemTracks } from './stems';
import { wavBytes, type WavBits } from './wav';
import { pack, zipBlob, type PackedEntry } from './zip';

/**
 * Everything a finished track is asked for, made in one go: the full mix, the versions with and without the voice, a
 * short one, the stems — in every wanted format, each file listened to by `checkSound` before it is packed.
 */

export type VersionId = 'master' | 'instrumental' | 'vocals' | 'short' | 'stems';
export const VERSION_IDS: VersionId[] = ['master', 'instrumental', 'vocals', 'short', 'stems'];

export interface Format { id: string; bits: WavBits; rate: number }
export const FORMATS: Format[] = [
  { id: '24-bit 44.1 kHz', bits: 24, rate: 44100 },
  { id: '24-bit 48 kHz', bits: 24, rate: 48000 },
  { id: '16-bit 44.1 kHz', bits: 16, rate: 44100 },
];

export interface ReleaseOptions {
  versions: VersionId[];
  /** ids of FORMATS */
  formats: string[];
  /** tracks that are the voice */
  voice: number[];
  /** the short version is at most this long, seconds */
  shortSeconds: number;
}

/** Ringing out after the last bar; what is silent of it is cut off again. */
const TAIL = 8;

/** Tracks that hold recordings: the first guess at what the voice is. */
export const guessVoice = (p: Project): number[] => p.tracks.flatMap((t, i) => (t.kind === 'sampler' && t.sample ? [i] : []));

const alike = (a: Part, b: Part) => a.clips.join() === b.clips.join();

/**
 * The song in at most `bars` bars. First parts that were heard before go, the last of them first, then long parts are
 * halved, then parts from the middle go. The beginning and the end stay, so it is still the same song.
 */
export function shorten(p: Project, bars: number): Project {
  const q: Project = { ...p, arr: p.arr.map((b) => ({ ...b })), marks: p.marks?.map((m) => ({ ...m })), arrLoop: null };
  const apply = (e: SongEdit | string) => {
    if (typeof e === 'string') return false;
    q.arr = e.arr;
    q.marks = e.marks;
    return true;
  };
  while (arrBars(q.arr) > bars) {
    const list = parts(q);
    const over = arrBars(q.arr) - bars;
    const inside = list.slice(1, -1).map((x, k) => ({ x, i: k + 1 }));
    // a repeat that is about as long as what is too much, not a whole song's worth of it
    const repeat = inside.filter(({ x, i }) => x.bars <= over + 4 && list.slice(0, i).some((y) => alike(x, y))).pop();
    if (repeat && apply(removePart(q, repeat.i))) continue;
    const long = list.map((x, i) => ({ x, i })).filter(({ x }) => x.bars >= 8).sort((a, b) => b.x.bars - a.x.bars)[0];
    if (long && apply(resizePart(q, long.i, Math.max(4, Math.ceil(long.x.bars / 8) * 4, Math.floor((long.x.bars - over) / 4) * 4)))) continue;
    const middle = inside[Math.floor((inside.length - 1) / 2)];
    if (middle && apply(removePart(q, middle.i))) continue;
    const longest = list.reduce((a, x, i) => (x.bars > list[a].bars ? i : a), 0);
    if (!apply(resizePart(q, longest, Math.max(1, list[longest].bars - over)))) break;
  }
  // markers past the end would name silence
  const end = arrBars(q.arr);
  if (q.marks) q.marks = q.marks.filter((m) => m.bar < end);
  return q;
}

export const shortBars = (p: Project, seconds: number) => Math.max(4, Math.floor((seconds * p.bpm) / 60 / (BAR_STEPS / 4)));

export interface Job { version: VersionId; /** the file's name without the format */ name: string; project: Project; tracks: number[]; kind: 'mix' | 'part' }

/** Why a version cannot be made: nobody sings, nothing but the voice, or the song is short already (or no song at all). */
export type Missing = 'no-voice' | 'only-voice' | 'short-already' | 'no-song' | 'empty';
export function missing(p: Project, o: Pick<ReleaseOptions, 'voice' | 'shortSeconds'>, v: VersionId): Missing | null {
  const all = stemTracks(p);
  if (!all.length) return 'empty';
  const sung = all.filter((t) => o.voice.includes(t));
  if ((v === 'instrumental' || v === 'vocals') && !sung.length) return 'no-voice';
  if (v === 'instrumental' && sung.length === all.length) return 'only-voice';
  if (v === 'short') {
    if (!p.arr.length) return 'no-song';
    if (arrBars(p.arr) <= shortBars(p, o.shortSeconds)) return 'short-already';
  }
  return null;
}

/** What has to be rendered, once per sample rate. */
export function jobs(p: Project, name: string, o: ReleaseOptions): Job[] {
  const all = stemTracks(p);
  return VERSION_IDS.filter((v) => o.versions.includes(v) && !missing(p, o, v)).flatMap((version): Job[] => {
    const mix = (label: string, tracks: number[], project = p): Job[] => [{ version, name: `${name} (${label})`, project, tracks, kind: 'mix' }];
    switch (version) {
      case 'master': return mix('Master', all);
      case 'instrumental': return mix('Instrumental', all.filter((t) => !o.voice.includes(t)));
      case 'vocals': return mix('Acapella', all.filter((t) => o.voice.includes(t))).map((j) => ({ ...j, kind: 'part' }));
      case 'short': return mix('Short', all, shorten(p, shortBars(p, o.shortSeconds)));
      case 'stems': return all.map((t) => ({ version, name: `Stems/${stemName(t, p.tracks[t].name).replace(/\.wav$/, '')}`, project: p, tracks: [t], kind: 'part' }));
    }
  });
}

const formatsOf = (o: ReleaseOptions) => FORMATS.filter((f) => o.formats.includes(f.id));

/** About how many bytes the package will take. A ZIP without the 64-bit extension holds 4 GB. */
export const sizeOf = (list: Job[], o: ReleaseOptions): number =>
  list.reduce((n, j) => n + formatsOf(o).reduce((m, f) => m + (renderSeconds(j.project) + TAIL) * f.rate * 2 * (f.bits / 8), 0), 0);
export const MAX_SIZE = 3.9e9;

export interface MadeFile extends Report { name: string; version: VersionId }

const db = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-inf');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** The sheet that goes with the files. `say` puts a problem into words. */
export function sheetText(p: Project, name: string, files: MadeFile[], say: (x: Problem) => string): string {
  const key = p.key.scale === 'chromatic' ? '' : `${pitchClassName(p.key.root)} ${SCALES[p.key.scale].label}`;
  return [
    name, `${p.bpm} BPM${key ? ` · ${key}` : ''}`, '',
    ...files.flatMap((f) => [`${f.name}  ${clock(f.seconds)}  ${db(f.loudness)} LUFS  ${db(f.peak)} dBTP`, ...f.problems.map((x) => `    ! ${say(x)}`)]), '',
  ].join('\r\n');
}

/** Makes the package. `go` is told how far it is and stops it by returning false; null then. */
export async function makeRelease(source: Project, name: string, o: ReleaseOptions, say: (x: Problem) => string, go: (done: number, total: number) => boolean): Promise<{ blob: Blob; files: MadeFile[] } | null> {
  const p: Project = JSON.parse(JSON.stringify(source));
  const list = jobs(p, name, o);
  const formats = formatsOf(o);
  const rates = [...new Set(formats.map((f) => f.rate))];
  const total = list.length * rates.length;
  const files: MadeFile[] = [];
  const packed: PackedEntry[] = [];
  let done = 0;
  for (const rate of rates) {
    for (const job of list) {
      if (!go(done, total)) return null;
      const buf = await renderOnly(job.project, job.tracks, { sampleRate: rate, tail: TAIL });
      let sides = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
      // stems all stay equally long, so they line up; everything else ends when it has rung out
      if (job.version !== 'stems') {
        const end = trimmedLength(sides, Math.ceil(renderSeconds(job.project) * rate));
        sides = sides.map((s) => s.subarray(0, end));
      }
      const report = checkSound(sides, rate, job.kind);
      for (const f of formats.filter((x) => x.rate === rate)) {
        const file = `${formats.length > 1 ? `${f.id}/` : ''}${job.name}.wav`;
        files.push({ ...report, name: file, version: job.version });
        packed.push(pack({ name: `${name}/${file}`, data: new Uint8Array(wavBytes(sides, rate, f.bits)) }));
      }
      done++;
    }
  }
  go(done, total);
  packed.push(pack({ name: `${name}/Info.txt`, data: new TextEncoder().encode(sheetText(p, name, files, say)) }));
  return { blob: zipBlob(packed), files };
}
