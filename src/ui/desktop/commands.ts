import type { Command } from '../../commands';
import { ARTICLES } from '../../help';
import { tl } from '../../i18n.svelte';
import type { Project } from '../../model';
import { soundsOf, type SoundItem } from '../../soundlist';
import type { UserPreset } from '../../presets';
import { KIND_LABEL, MAX_TRACKS, NEW_TRACKS, type NewTrack } from '../../tracks';
import type { IconName } from '../Icon.svelte';
import type { ViewId } from '../Nav.svelte';
import type { SoundTab } from '../soundtab.svelte';

/** What is on now: a command is named by what it will do. */
export interface Now { playing: boolean; loop: boolean; metro: boolean; rec: boolean; notes: boolean; light: boolean; canUndo: boolean; canRedo: boolean; live: boolean; busy: boolean }

/** What the app can do. The list says how it is called, App.svelte how it is done. */
export interface Doors {
  view: (v: ViewId) => void; notes: () => void; sound: (tab: SoundTab, track?: number) => void; visuals: () => void;
  toggle: () => void; goOn: () => void; fromStart: () => void; loop: () => void; metro: () => void; rec: () => void; capture: () => void; stopClips: () => void;
  undo: () => void; redo: () => void; save: () => void; saveCopy: () => void; newProject: () => void; projects: () => void; history: () => void; settings: () => void; keys: () => void; theme: () => void; noteKeys: () => void;
  wav: () => void; stems: () => void; release: () => void; ableton: () => void; share: () => void;
  pick: (track: number) => void; mute: (track: number) => void; solo: (track: number) => void; generate: (track: number) => void; canGenerate: (track: number) => boolean; develop: (track: number) => void; quantize: () => void; addTrack: (kind: NewTrack) => void;
  scene: (scene: number) => void; take: (sound: SoundItem) => void; help: (id: string) => void;
}

/** The titles of the articles, once their texts are loaded. */
export type Titles = Partial<Record<string, string>>;

/** Everything the palette finds. Names are written with `tl`, and the English ones are found as well. */
export function commandsOf(p: Project, track: number, now: Now, mine: UserPreset[], titles: Titles, d: Doors): Command[] {
  const out: Command[] = [];
  let group = '';
  let also = '';
  const put = (id: string, name: string, run: () => void, o: Partial<Command> = {}) => out.push({ id, name, group, run, ...o, also: `${also} ${o.also ?? ''}` });
  const on = (title: string, english: string) => { group = title; also = english; };
  const t = p.tracks[track];
  const live = (keys: string) => (now.live ? { keys } : {});
  const letter = (k: string) => (now.notes ? `Shift + ${k}` : k);

  on(tl('Transport'), 'Transport');
  put('play', now.playing ? tl('Stop') : tl('Play'), d.toggle, { icon: now.playing ? 'stop' : 'play', keys: 'Space', also: 'play stop' });
  put('from-start', tl('Play the song from the start'), d.fromStart, { icon: 'to-top', also: 'play the song from the start' });
  put('go-on', tl('Go on from where the song stopped'), d.goOn, { icon: 'play', keys: 'Shift + Space', also: 'continue', quiet: true });
  put('rec', now.rec ? tl('Stop recording notes') : tl('Record notes'), d.rec, { icon: 'record', keys: 'R', also: 'record notes' });
  put('capture', tl('Capture what you just played'), d.capture, { icon: 'keys', keys: 'C', also: 'capture' });
  put('loop', now.loop ? tl('Loop off') : tl('Loop on'), d.loop, { icon: 'loop', ...live('Mod + L'), also: 'loop' });
  put('metro', now.metro ? tl('Metronome off') : tl('Metronome on'), d.metro, { icon: 'metronome', keys: letter('O'), also: 'metronome click' });
  put('stop-clips', tl('Stop all clips'), d.stopClips, { icon: 'stop', also: 'stop all clips', quiet: true });

  on(tl('Go to'), 'Go to');
  const views: [ViewId, string, IconName, string][] = [
    ['create', tl('Clips'), 'nav-create', 'clips session'], ['map', tl('Map'), 'nav-map', 'map places route journey'], ['arrange', tl('Song'), 'nav-arrange', 'song arrangement timeline'], ['mix', tl('Mix'), 'nav-mix', 'mix mixer'],
    ['perform', tl('Pads'), 'pads', 'pads perform'], ['ideas', tl('Ideas'), 'nav-ideas', 'ideas'], ['muse', tl('Muse'), 'nav-muse', 'muse'], ['rack', tl('Rack'), 'nav-rack', 'rack devices'],
  ];
  for (const [id, name, icon, words] of views) put(`view:${id}`, name, () => d.view(id), { icon, also: words });
  put('notes', tl('Notes'), d.notes, { icon: 'notes', also: 'notes editor steps roll' });
  put('sound', tl('Sound'), () => d.sound('sound'), { icon: 'wave', also: 'sound presets synth' });
  put('effects', tl('Effects'), () => d.sound('effects'), { icon: 'wave', also: 'effects devices sidechain lfo' });
  put('visuals', tl('Visuals'), d.visuals, { icon: 'spark', also: 'visuals' });

  if (t) {
    on(t.name, 'track');
    if (d.canGenerate(track)) put('generate', tl('Generate notes'), () => d.generate(track), { icon: 'dice', also: 'generate notes' });
    put('develop', tl('Develop the clip'), () => d.develop(track), { icon: 'spark', also: 'develop the clip variation' });
    put('quantize', tl('Quantize the clip'), d.quantize, { icon: 'nav-create', keys: 'Mod + U', also: 'quantize the clip' });
  }

  on(tl('Project'), 'Project');
  put('undo', tl('Undo'), d.undo, { icon: 'undo', keys: 'Mod + Z', also: 'undo', quiet: !now.canUndo });
  put('redo', tl('Redo'), d.redo, { icon: 'redo', keys: 'Mod + Shift + Z', also: 'redo', quiet: true });
  put('history', tl('History'), d.history, { icon: 'history', also: 'history versions' });
  put('save', tl('Save'), d.save, { icon: 'folder', keys: 'Mod + S', also: 'save', quiet: true });
  put('save-copy', tl('Save as a copy'), d.saveCopy, { icon: 'copy', ...live('Mod + Shift + S'), also: 'save as a copy duplicate project', quiet: true });
  put('new', tl('New project'), d.newProject, { icon: 'folder', also: 'new project', quiet: true });
  put('projects', tl('Projects'), d.projects, { icon: 'folder', ...live('Mod + O'), also: 'projects open' });
  if (!now.busy) {
    put('wav', tl('Export to WAV'), d.wav, { icon: 'export', ...live('Mod + Shift + R'), also: 'export wav render bounce' });
    put('stems', tl('Export the stems'), d.stems, { icon: 'export', also: 'export stems zip', quiet: true });
    put('ableton', tl('Export to Ableton Live'), d.ableton, { icon: 'export', also: 'export ableton live als', quiet: true });
    put('release', tl('Release package'), d.release, { icon: 'export', also: 'release package master', quiet: true });
  }
  put('share', tl('Share the beat'), d.share, { icon: 'export', also: 'share link publish' });
  put('settings', tl('Settings'), d.settings, { icon: 'settings', keys: 'Mod + ,', also: 'settings midi latency language' });
  put('theme', now.light ? tl('Dark theme') : tl('Light theme'), d.theme, { icon: 'settings', also: 'dark light theme' });
  put('keys', tl('Keyboard shortcuts'), d.keys, { icon: 'keys', keys: 'Shift + ?', also: 'keyboard shortcuts' });
  put('note-keys', now.notes ? tl('Letters are commands') : tl('Letters play notes'), d.noteKeys, { icon: 'keys', keys: 'M', also: 'letters play notes keyboard', quiet: true });

  on(tl('Tracks'), 'Tracks');
  p.tracks.forEach((x, i) => {
    // a track is found by what it is, too: its name may be anything
    const kind = `${KIND_LABEL[x.kind]} ${tl(KIND_LABEL[x.kind])}`;
    put(`track:${i}`, x.name, () => d.pick(i), { icon: 'dot', also: `select track ${kind}`, quiet: true });
    put(`mute:${i}`, x.muted ? tl('Unmute {name}', { name: x.name }) : tl('Mute {name}', { name: x.name }), () => d.mute(i), { also: `mute unmute ${x.name} ${kind}`, quiet: true });
    put(`solo:${i}`, x.solo ? tl('Solo off: {name}', { name: x.name }) : tl('Solo {name}', { name: x.name }), () => d.solo(i), { also: `solo ${x.name} ${kind}`, quiet: true });
  });
  if (p.tracks.length < MAX_TRACKS) for (const k of NEW_TRACKS) put(`add:${k.id}`, tl('New track: {kind}', { kind: tl(k.label) }), () => d.addTrack(k.id), { icon: 'nav-create', also: `new add track ${k.label}`, quiet: true });

  on(tl('Scenes'), 'Scenes');
  p.patterns.forEach((s, i) => {
    if (s.has.some(Boolean)) put(`scene:${i}`, tl('Launch scene {n}: {name}', { n: i + 1, name: s.name }), () => d.scene(i), { icon: 'play', also: `launch scene ${i + 1}`, quiet: true });
  });

  if (t) {
    on(tl('Sounds for {name}', { name: t.name }), 'sound preset');
    for (const s of soundsOf(t.kind, mine)) put(`preset:${t.kind}:${s.id}`, s.name, () => d.take(s), { icon: 'wave', also: s.shelf ? `${s.shelf} ${tl(s.shelf)}` : '', quiet: true });
  }

  on(tl('Help'), 'Help');
  for (const a of ARTICLES) if (titles[a.id]) put(`help:${a.id}`, titles[a.id]!, () => d.help(a.id), { icon: 'help', also: a.id, quiet: true, last: true });
  return out;
}
