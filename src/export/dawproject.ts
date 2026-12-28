import { BAR_STEPS } from '../arrangement';
import { clipsOf } from '../engine/sequencer';
import type { Project, Track } from '../model';
import { blocksOf, esc, loopKey, num, sceneCount, TAIL, type LiveAudio, type LiveSample } from './als/als';
import { renderSound } from './als/export';
import { clipNotes, loopNotes, type LiveNote } from './als/notes';
import { songBars } from './midi';
import { zip } from './zip';

/**
 * The project as a `.dawproject` file: the open exchange format (a ZIP with `project.xml`, `metadata.xml` and the audio)
 * that Bitwig Studio, Studio One / Fender Studio Pro and Cubase open as a session.
 *
 * As in the Live set, a Groove track becomes two: its sound and its notes. Programs differ in how well they read loops
 * and few have a clip launcher, so on the timeline every bar is written out; only the clips of the scenes are loops.
 */

const BAR = BAR_STEPS / 4; // beats
const DIR = 'audio';

type Attrs = Record<string, string | number | boolean | undefined>;
const el = (tag: string, attrs: Attrs, ...inside: string[]): string => {
  const a = Object.entries(attrs).flatMap(([k, v]) => (v === undefined ? [] : [` ${k}="${typeof v === 'string' ? esc(v) : typeof v === 'number' ? num(v) : v}"`])).join('');
  const body = inside.join('');
  return body ? `<${tag}${a}>${body}</${tag}>` : `<${tag}${a}/>`;
};

/** Groove's track colours (`--track-N` of the dark theme): a clip colour goes round them, as on the screen. */
const COLORS = ['#67abfe', '#fc8b5d', '#43d792', '#9f7cea', '#ef98d7', '#75eefc', '#b6f77b', '#cccccc'];
const colorOf = (t: Track) => COLORS[t.color % COLORS.length] ?? COLORS[0];

/** With no arrangement the timeline gets the open scene four times over, as in every other export. */
export function withTimeline(p: Project): Project {
  if (p.arr.length) return p;
  const bars = songBars(p);
  return { ...p, arrLoop: null, marks: [], arr: clipsOf(p.patterns[p.current]).flatMap((has, track) => (has ? [{ track, scene: p.current, start: 0, bars }] : [])) };
}

/** `p` has a timeline (`withTimeline`); the samples of `audio` lie in `audio/`. */
export function projectXml(p: Project, audio: LiveAudio): string {
  let next = 0;
  const id = () => `id${next++}`;
  const master = id();
  const fader = (vol: number, pan: number, mute: boolean) => [
    el('Mute', { value: mute, id: id(), name: 'Mute' }),
    el('Pan', { max: 1, min: 0, unit: 'normalized', value: (Math.min(1, Math.max(-1, pan)) + 1) / 2, id: id(), name: 'Pan' }),
    el('Volume', { max: 2, min: 0, unit: 'linear', value: vol <= -60 ? 0 : Math.min(2, 10 ** (vol / 20)), id: id(), name: 'Volume' }),
  ];
  const scenes = sceneCount(p);

  const notes = (list: LiveNote[]) => el('Notes', { id: id() }, ...[...list].sort((a, b) => a.t - b.t || a.key - b.key)
    .map((n) => el('Note', { time: n.t, duration: n.dur, channel: 0, key: n.key, vel: n.vel / 127, rel: 0.5 })));
  /** a stretch of a file, laid on the beats: it follows when the tempo of the project is changed */
  const sound = (s: LiveSample) => {
    const seconds = s.frames / s.rate;
    return el('Warps', { contentTimeUnit: 'seconds', timeUnit: 'beats', id: id() },
      el('Audio', { algorithm: 'stretch', channels: 2, duration: seconds, sampleRate: s.rate, id: id() }, el('File', { path: `${DIR}/${s.file}` })),
      el('Warp', { time: 0, contentTime: 0 }), el('Warp', { time: (seconds * p.bpm) / 60, contentTime: seconds }));
  };

  const lines = p.tracks.map((t, i) => {
    const color = colorOf(t);
    const blocks = blocksOf(p, i);
    const song = audio.song.get(i);
    const loops = Array.from({ length: scenes }, (_, s) => audio.loops.get(loopKey(i, s)));
    const track = (contentType: string, name: string, channel: string[]) => {
      const tid = id();
      return { tid, xml: el('Track', { contentType, loaded: true, id: tid, name, color }, el('Channel', { audioChannels: 2, destination: master, role: 'regular', solo: false, id: id() }, ...channel)) };
    };
    // its sound went through Groove's fader, effects and master already, so here it stands at 0 dB
    const heard = song || loops.some(Boolean) ? track('audio', t.name, fader(0, 0, t.muted)) : null;
    const played = track('notes', `${t.name} MIDI`, fader(t.vol, t.pan, t.muted));
    const name = (scene: number) => p.patterns[scene].name;
    const lane = (tid: string, clips: string[]) => el('Lanes', { track: tid, id: id() }, el('Clips', { id: id() }, ...clips));
    const slot = (tid: string, clip: string) => el('ClipSlot', { hasStop: true, track: tid, id: id() }, clip);
    return {
      tracks: [heard?.xml ?? '', played.xml],
      timeline: [
        heard ? lane(heard.tid, !song ? [] : blocks.map((b, k) => {
          const at = b.start * BAR;
          const end = Math.min(at + b.bars * BAR + (TAIL * p.bpm) / 60, blocks[k + 1] ? blocks[k + 1].start * BAR : Infinity, ((song.frames / song.rate) * p.bpm) / 60);
          return el('Clip', { time: at, duration: end - at, contentTimeUnit: 'beats', playStart: at, name: name(b.scene), color }, sound(song));
        })) : '',
        lane(played.tid, blocks.map((b) => el('Clip', { time: b.start * BAR, duration: b.bars * BAR, playStart: 0, name: name(b.scene), color },
          notes(clipNotes(p, i, b.scene, 0, b.bars * BAR_STEPS))))),
      ],
      slots: (s: number) => {
        const s0 = loops[s];
        const has = clipsOf(p.patterns[s])[i];
        const loop = has ? loopNotes(p, i, s) : null;
        return [
          heard ? slot(heard.tid, s0 ? el('Clip', { time: 0, duration: s0.beats, contentTimeUnit: 'beats', playStart: 0, loopStart: 0, loopEnd: s0.beats, name: name(s), color }, sound(s0)) : '') : '',
          slot(played.tid, loop ? el('Clip', { time: 0, duration: loop.beats, playStart: 0, loopStart: 0, loopEnd: loop.beats, name: name(s), color }, notes(loop.notes)) : ''),
        ];
      },
    };
  });

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + el('Project', { version: '1.0' },
    el('Application', { name: 'Groove', version: '1.0' }),
    el('Transport', {},
      el('Tempo', { max: 666, min: 20, unit: 'bpm', value: p.bpm, id: id(), name: 'Tempo' }),
      el('TimeSignature', { denominator: 4, numerator: 4, id: id() })),
    el('Structure', {}, ...lines.flatMap((l) => l.tracks),
      el('Track', { contentType: 'audio notes', loaded: true, id: id(), name: 'Master' }, el('Channel', { audioChannels: 2, role: 'master', solo: false, id: master }, ...fader(0, 0, false)))),
    el('Arrangement', { id: id() },
      el('Lanes', { timeUnit: 'beats', id: id() }, ...lines.flatMap((l) => l.timeline)),
      p.marks?.length ? el('Markers', { id: id() }, ...p.marks.map((m) => el('Marker', { time: m.bar * BAR, name: m.label }))) : ''),
    el('Scenes', {}, ...Array.from({ length: scenes }, (_, s) =>
      el('Scene', { name: p.patterns[s].name, id: id() }, el('Lanes', { timeUnit: 'beats', id: id() }, ...lines.flatMap((l) => l.slots(s)))))),
  );
}

export const metadataXml = (title: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${el('MetaData', {}, `<Title>${esc(title)}</Title>`)}`;

export async function exportDawproject(source: Project, name: string, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const p = withTimeline(JSON.parse(JSON.stringify(source)) as Project);
  const { audio, files } = await renderSound(p, DIR, onProgress);
  const text = (s: string) => new TextEncoder().encode(s);
  return zip([{ name: 'project.xml', data: text(projectXml(p, audio)) }, { name: 'metadata.xml', data: text(metadataXml(name)) }, ...files]);
}
