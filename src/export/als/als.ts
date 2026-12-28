import { BAR_STEPS } from '../../arrangement';
import { clipsOf } from '../../engine/sequencer';
import type { ArrBlock, Follow, Project, ScaleId } from '../../model';
import { stemName } from '../stems';
import audioTrackXml from './audio-track.xml?raw';
import midiTrackXml from './midi-track.xml?raw';
import { clipNotes, hasIntro, loopNotes, type LiveNote } from './notes';
import setXml from './set.xml?raw';

/**
 * A project as an Ableton Live Set: the XML inside an `.als` file (which is that XML, gzipped).
 *
 * The format is not documented. The three templates are an empty set saved by Live 11.3, with its devices, returns
 * and names taken out; the clips below have the same elements in the same order as clips Live saved itself. Live
 * refuses a set over one unknown element or a repeated id, so add to this only what a real set has. The 11.3 format is
 * on purpose: Live opens sets of older versions, never of newer ones, so this one works in 11.3 and in every Live 12.
 */

/** A rendered WAV in the project folder. */
export interface LiveSample { file: string; size: number; crc: number; frames: number; rate: number; beats: number }

export interface LiveAudio {
  /** the risers over the whole arrangement, on a track of their own */
  risers?: LiveSample;
  /** the whole arrangement of a track */
  song: Map<number, LiveSample>;
  /** one clip as a loop, by `track:scene` */
  loops: Map<string, LiveSample>;
}

export const loopKey = (track: number, scene: number) => `${track}:${scene}`;
/** Where samples live inside a Live project folder. */
export const SAMPLE_DIR = 'Samples/Imported';

const BAR = BAR_STEPS / 4; // beats
/** seconds of ringing out kept after a block that has nothing behind it */
const TAIL = 2;

/** `--clip-N` colours (see app.css) as the nearest of Live's 70 */
const COLORS = [8, 29, 18, 39, 30, 7, 33, 40];
const SCALE: Record<ScaleId, string> = { chromatic: 'Major', major: 'Major', minor: 'Minor', dorian: 'Dorian', phrygian: 'Phrygian', pentaMinor: 'Minor', blues: 'Minor' };
const FOLLOW: Record<Follow['action'], number> = { stop: 1, prev: 3, next: 4, first: 5, random: 7, other: 8 };

const esc = (s: string) => s.replace(/[\x00-\x1f\ufffe\uffff]/g, ' ').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A number Live reads back as the same number: no exponents, no 0.30000000000000004. */
export const num = (x: number) => x.toFixed(9).replace(/\.?0+$/, '').replace(/^-0$/, '0');
const v = (tag: string, value: string | number | boolean) => `<${tag} Value="${typeof value === 'number' ? num(value) : value}"/>`;
const fill = (xml: string, values: Record<string, string>) => xml.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
  if (!(k in values)) throw new Error(`Live set template: no value for ${k}`);
  return values[k];
});

/** Fader position as Live stores it: linear gain, from -70 dB to +6 dB. */
export const liveGain = (db: number) => (db <= -60 ? 0.0003162277571 : Math.min(1.99526238, Math.max(0.0003162277571, 10 ** (db / 20))));

/** The scenes worth exporting: up to the last one that holds a clip. */
export const sceneCount = (p: Project) => Math.max(1, p.patterns.reduce((n, pt, i) => (clipsOf(pt).some(Boolean) ? i + 1 : n), 0));

interface Span { id: number; at: number; end: number; loopStart: number; loopEnd: number; loop: boolean; name: string; color: number; follow?: Follow | null; p: Project }

/** The part every clip starts with, notes and sound alike. */
function clipHead(c: Span): string {
  const f = c.follow;
  const chance = f ? Math.round(Math.min(1, Math.max(0, f.chance)) * 100) : 100;
  return [
    v('LomId', 0), v('LomIdView', 0), v('CurrentStart', c.at), v('CurrentEnd', c.end),
    '<Loop>', v('LoopStart', c.loopStart), v('LoopEnd', c.loopEnd), v('StartRelative', 0), v('LoopOn', c.loop), v('OutMarker', c.loopEnd), v('HiddenLoopStart', c.loopStart), v('HiddenLoopEnd', c.loopEnd), '</Loop>',
    v('Name', esc(c.name)), v('Annotation', ''), v('Color', c.color), v('LaunchMode', 0), v('LaunchQuantisation', 0),
    '<TimeSignature><TimeSignatures><RemoteableTimeSignature Id="0">', v('Numerator', 4), v('Denominator', 4), v('Time', 0), '</RemoteableTimeSignature></TimeSignatures></TimeSignature>',
    '<Envelopes><Envelopes/></Envelopes>',
    '<ScrollerTimePreserver>', v('LeftTime', c.loopStart), v('RightTime', c.loopEnd), '</ScrollerTimePreserver>',
    '<TimeSelection>', v('AnchorTime', 0), v('OtherTime', 0), '</TimeSelection>',
    v('Legato', false), v('Ram', false), '<GrooveSettings>', v('GrooveId', -1), '</GrooveSettings>', v('Disabled', false), v('VelocityAmount', 0),
    '<FollowAction>', v('FollowTime', f ? Math.max(1, Math.round(f.bars)) * BAR : 4), v('IsLinked', !f), v('LoopIterations', 1),
    v('FollowActionA', f ? FOLLOW[f.action] : 4), v('FollowActionB', 0), v('FollowChanceA', chance), v('FollowChanceB', 100 - chance),
    v('JumpIndexA', 1), v('JumpIndexB', 1), v('FollowActionEnabled', !!f), '</FollowAction>',
    '<Grid>', v('FixedNumerator', 1), v('FixedDenominator', 16), v('GridIntervalPixel', 20), v('Ntoles', 2), v('SnapToGrid', true), v('Fixed', false), '</Grid>',
    v('FreezeStart', 0), v('FreezeEnd', 0), v('IsWarped', true), v('TakeId', 0),
  ].join('');
}

const scaleXml = (p: Project) => `<ScaleInformation>${v('RootNote', p.key.scale === 'chromatic' ? 0 : p.key.root)}${v('Name', SCALE[p.key.scale])}</ScaleInformation>`;

function midiClip(c: Span, notes: LiveNote[]): string {
  let id = 0;
  const keys = [...new Set(notes.map((n) => n.key))].sort((a, b) => a - b);
  const tracks = keys.map((key, k) => `<KeyTrack Id="${k}"><Notes>${notes.filter((n) => n.key === key).map((n) =>
    `<MidiNoteEvent Time="${num(n.t + c.loopStart)}" Duration="${num(n.dur)}" Velocity="${n.vel}" VelocityDeviation="0" OffVelocity="64" Probability="${num(n.prob)}" IsEnabled="true" NoteId="${++id}"/>`).join('')}</Notes>${v('MidiKey', key)}</KeyTrack>`);
  return [
    `<MidiClip Id="${c.id}" Time="${num(c.at)}">`, clipHead(c),
    `<Notes><KeyTracks>${tracks.join('')}</KeyTracks><PerNoteEventStore><EventLists/></PerNoteEventStore><NoteIdGenerator>${v('NextId', id + 1)}</NoteIdGenerator></Notes>`,
    v('BankSelectCoarse', -1), v('BankSelectFine', -1), v('ProgramChange', -1),
    v('NoteEditorFoldInZoom', -1), v('NoteEditorFoldInScroll', 0), v('NoteEditorFoldOutZoom', 715), v('NoteEditorFoldOutScroll', -193), v('NoteEditorFoldScaleZoom', -1), v('NoteEditorFoldScaleScroll', 0),
    scaleXml(c.p), v('IsInKey', false), v('NoteSpellingPreference', 3), v('PreferFlatRootNote', false),
    '<ExpressionGrid>', v('FixedNumerator', 1), v('FixedDenominator', 16), v('GridIntervalPixel', 20), v('Ntoles', 2), v('SnapToGrid', false), v('Fixed', false), '</ExpressionGrid>',
    '</MidiClip>',
  ].join('');
}

function audioClip(c: Span, s: LiveSample, folder: string): string {
  const path = `${SAMPLE_DIR}/${s.file}`;
  return [
    `<AudioClip Id="${c.id}" Time="${num(c.at)}">`, clipHead(c),
    // type 3: relative to the project folder, so the set finds its sounds wherever it is unpacked
    '<SampleRef><FileRef>', v('RelativePathType', 3), v('RelativePath', esc(path)), v('Path', esc(`/${folder}/${path}`)), v('Type', 2), v('LivePackName', ''), v('LivePackId', ''),
    v('OriginalFileSize', s.size), v('OriginalCrc', s.crc), '</FileRef>', v('LastModDate', 0), '<SourceContext/>', v('SampleUsageHint', 0), v('DefaultDuration', s.frames), v('DefaultSampleRate', s.rate), '</SampleRef>',
    '<Onsets><UserOnsets/>', v('HasUserOnsets', false), '</Onsets>',
    v('WarpMode', 0), v('GranularityTones', 30), v('GranularityTexture', 65), v('FluctuationTexture', 25), v('TransientResolution', 6), v('TransientLoopMode', 2), v('TransientEnvelope', 100),
    v('ComplexProFormants', 100), v('ComplexProEnvelope', 128), v('Sync', true), v('HiQ', true), v('Fade', true),
    '<Fades>', v('FadeInLength', 0), v('FadeOutLength', 0), v('ClipFadesAreInitialized', true), v('CrossfadeInState', 0), v('FadeInCurveSkew', 0), v('FadeInCurveSlope', 0), v('FadeOutCurveSkew', 0), v('FadeOutCurveSlope', 0), v('IsDefaultFadeIn', true), v('IsDefaultFadeOut', true), '</Fades>',
    v('PitchCoarse', 0), v('PitchFine', 0), v('SampleVolume', 1),
    // the audio was rendered at the song's tempo: two markers say so
    `<WarpMarkers><WarpMarker Id="0" SecTime="0" BeatTime="0"/><WarpMarker Id="1" SecTime="${num((s.beats * 60) / c.p.bpm)}" BeatTime="${num(s.beats)}"/></WarpMarkers>`,
    '<SavedWarpMarkersForStretched/>', v('MarkersGenerated', true), v('IsSongTempoMaster', false),
    '</AudioClip>',
  ].join('');
}

const slot = (id: number, clip = '') => `<ClipSlot Id="${id}">${v('LomId', 0)}<ClipSlot>${clip ? `<Value>${clip}</Value>` : '<Value/>'}</ClipSlot>${v('HasStop', true)}${v('NeedRefreeze', true)}</ClipSlot>`;

const sceneXml = (name: string, id: number, bpm: number) => [
  `<Scene Id="${id}"><FollowAction>`, v('FollowTime', 4), v('IsLinked', true), v('LoopIterations', 1), v('FollowActionA', 4), v('FollowActionB', 0), v('FollowChanceA', 100), v('FollowChanceB', 0), v('JumpIndexA', 0), v('JumpIndexB', 0), v('FollowActionEnabled', false), '</FollowAction>',
  v('Name', esc(name)), v('Annotation', ''), v('Color', -1), v('Tempo', bpm), v('IsTempoEnabled', false), v('TimeSignatureId', 201), v('IsTimeSignatureEnabled', false), v('LomId', 0), '<ClipSlotsListWrapper LomId="0"/></Scene>',
].join('');

/** The blocks of one track that play something, in order. */
export const blocksOf = (p: Project, track: number): ArrBlock[] =>
  p.arr.filter((b) => b.track === track && p.patterns[b.scene] && clipsOf(p.patterns[b.scene])[track]).sort((a, b) => a.start - b.start);

/** The set's XML. `folder` is the project folder the samples lie in. */
export function liveSet(p: Project, audio: LiveAudio, folder: string): string {
  const scenes = sceneCount(p);
  const freeze = Array.from({ length: scenes }, (_, i) => slot(i)).join('');
  const tail = Math.ceil((TAIL * p.bpm) / 60);
  const tracks = p.tracks.map((t, i) => {
    const color = COLORS[t.color % COLORS.length] ?? COLORS[0];
    const span = (id: number, scene: number, s: Pick<Span, 'at' | 'end' | 'loopStart' | 'loopEnd' | 'loop'>, follow?: Follow | null): Span => ({ id, ...s, name: p.patterns[scene].name, color, follow, p });
    const has = p.patterns.slice(0, scenes).map((pt) => clipsOf(pt)[i]);
    const blocks = blocksOf(p, i);

    const midiSlots = has.map((h, s) => {
      if (!h) return slot(s);
      const { notes, beats } = loopNotes(p, i, s);
      return slot(s, midiClip(span(0, s, { at: 0, end: beats, loopStart: 0, loopEnd: beats, loop: true }, p.patterns[s].follow?.[i]), notes));
    });
    const midiEvents = blocks.map((b, k) => {
      const at = b.start * BAR;
      const len = b.bars * BAR;
      // a clip that starts differently from how it goes on cannot be a loop: every bar is written out
      const loop = hasIntro(p, i, b.scene) ? null : loopNotes(p, i, b.scene);
      if (loop) return midiClip(span(k, b.scene, { at, end: at + len, loopStart: 0, loopEnd: loop.beats, loop: true }), loop.notes);
      return midiClip(span(k, b.scene, { at, end: at + len, loopStart: 0, loopEnd: len, loop: false }), clipNotes(p, i, b.scene, 0, b.bars * BAR_STEPS));
    });
    const midi = fill(midiTrackXml, {
      name: esc(`${t.name} MIDI`), note: esc(`Notes of ${t.name}. Add an instrument here, then turn off the audio track ${t.name}.`), color: String(color),
      vol: num(liveGain(t.vol)), pan: num(Math.min(1, Math.max(-1, t.pan))), on: String(!t.muted), slots: midiSlots.join(''), freeze, events: midiEvents.join(''),
    });

    const song = audio.song.get(i);
    const loops = has.map((_, s) => audio.loops.get(loopKey(i, s)));
    if (!song && !loops.some(Boolean)) return midi;
    const audioSlots = loops.map((s, k) => (s ? slot(k, audioClip(span(0, k, { at: 0, end: s.beats, loopStart: 0, loopEnd: s.beats, loop: true }, p.patterns[k].follow?.[i]), s, folder)) : slot(k)));
    const audioEvents = song ? blocks.map((b, k) => {
      const at = b.start * BAR;
      const next = blocks[k + 1] ? blocks[k + 1].start * BAR : Infinity;
      const end = Math.min(at + b.bars * BAR + tail, next, (song.frames / song.rate) * (p.bpm / 60));
      return audioClip(span(k, b.scene, { at, end, loopStart: at, loopEnd: end, loop: false }), song, folder);
    }) : [];
    // its sound went through Groove's fader, effects and master already, so here it stands at 0 dB
    return fill(audioTrackXml, { name: esc(t.name), note: esc(`The sound of ${t.name}, rendered in Groove with its effects and level.`), color: String(color), vol: '1', pan: '0', on: String(!t.muted), slots: audioSlots.join(''), freeze, events: audioEvents.join('') }) + midi;
  });

  const risers = audio.risers;
  const riserTrack = risers ? fill(audioTrackXml, {
    name: 'Risers', note: 'The risers of the arrangement.', color: String(COLORS[0]), vol: '1', pan: '0', on: 'true',
    slots: Array.from({ length: scenes }, (_, i) => slot(i)).join(''), freeze,
    events: audioClip({ id: 0, name: 'Risers', color: COLORS[0], at: 0, end: risers.beats, loopStart: 0, loopEnd: risers.beats, loop: false, p }, risers, folder),
  }) : '';

  const loop = p.arrLoop ?? { start: 0, bars: 4 };
  const xml = fill(setXml, {
    tracks: tracks.join('') + riserTrack,
    scenes: p.patterns.slice(0, scenes).map((pt, i) => sceneXml(pt.name, i, p.bpm)).join(''),
    locators: (p.marks ?? []).map((m, i) => `<Locator Id="${i}">${v('LomId', 0)}${v('Time', m.bar * BAR)}${v('Name', esc(m.label))}${v('Annotation', '')}${v('IsSongStart', false)}</Locator>`).join(''),
    bpm: num(p.bpm), root: String(p.key.scale === 'chromatic' ? 0 : p.key.root), scale: SCALE[p.key.scale],
    loopOn: String(!!p.arrLoop), loopStart: num(loop.start * BAR), loopLength: num(loop.bars * BAR),
    next: '@next',
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + number(xml);
}

/** Gives every automation target and track an id of its own (`@` in the templates), and the set the next free one. */
function number(xml: string): string {
  let next = 16;
  const named = new Map<string, number>();
  const take = (name: string) => {
    if (!name) return next++;
    if (!named.has(name)) named.set(name, next++);
    return named.get(name)!;
  };
  return xml
    .replace(/ (Id)="@(\w*)"/g, (_, a: string, name: string) => ` ${a}="${take(name)}"`)
    .replace(/<PointeeId Value="@(\w+)"\/>/g, (_, name: string) => `<PointeeId Value="${take(name)}"/>`)
    .replace('Value="@next"', () => `Value="${next}"`)
    .replace(/(\S)\/>/g, '$1 />'); // as Live writes it: tools that read sets with patterns count on the space
}

/** The checksum Live keeps of a sample: CRC-16 (polynomial 0x8005) of its first 16 KB. */
export function sampleCrc(data: Uint8Array): number {
  let c = 0;
  for (const b of data.subarray(0, 16384)) {
    c ^= b << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

const clean = (s: string) => s.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim();
/** `01-Kick.wav` for the arrangement, `01-Kick 03-Drop.wav` for a clip. */
export function sampleFile(p: Project, track: number, scene?: number): string {
  const base = stemName(track, p.tracks[track].name);
  if (scene === undefined) return base;
  return base.replace(/\.wav$/, ` ${String(scene + 1).padStart(2, '0')}-${clean(p.patterns[scene].name) || 'Scene'}.wav`);
}
