import type { ScopeRead } from '../engine/scope';
import type { Beats } from './clock';
import type { Feed } from './board/feed';
import { LiveFeed, type LiveOptions } from './board/live';
import { ProjectFeed, type BoardView, type ProjectWords } from './board/project';
import type { Heard, Listening } from './input';
import { SCENES, type SceneId } from './shaders';
import { SignalTracker, type VisualSignal } from './signal';

/** What the visuals draw from: Groove, or sound from outside (input.ts). The canvas (ui/VisualCanvas.svelte) takes either. */

export type AnyScene = SceneId | 'board';
export const ALL_SCENES: { id: AnyScene; label: string }[] = [{ id: 'board', label: 'Board' }, ...SCENES];
export interface Look { scene: AnyScene; palette: number; intensity: number; /** the Board's layout, 0 = the usual */ seed: number; camera: boolean }
const FIRST: Look = { scene: 'board', palette: 0, intensity: 1, seed: 0, camera: true };
export const LOOK_KEY = 'groove.visual';
export function loadLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}');
    if (ALL_SCENES.some((s) => s.id === v.scene) && Number.isFinite(v.palette) && Number.isFinite(v.intensity)) return { ...FIRST, ...v };
  } catch { /* storage blocked or bad JSON */ }
  return FIRST;
}

/** Groove as the visuals see it: in this window, or in the one that opened the second screen. */
export interface GrooveStage {
  bins(): Float32Array | null;
  level(): number;
  scope(): ScopeRead | null;
  view(): BoardView;
  /** tells of every hit; returns how to stop */
  onHit(fn: (track: number, vel: number, kick: boolean) => void): () => void;
}

type StageWindow = Window & { grooveStage?: GrooveStage };
export function publishStage(stage: GrooveStage) { (window as StageWindow).grooveStage = stage; }
/** The Groove that opened this window, if it is still there. */
export function openerStage(): GrooveStage | null {
  try {
    const o = window.opener as StageWindow | null;
    return o && !o.closed ? (o.grooveStage ?? null) : null;
  } catch {
    return null; // another site opened it
  }
}

export interface VisualSound {
  /** the canvas is made anew when it changes */
  id: string;
  signal(dt: number): VisualSignal;
  scope(): ScopeRead | null;
  bpm(): number;
  /** for the Board */
  feed: Feed;
  /** listens for what no frame reads (Groove's hits) while a canvas is up; returns how to stop */
  listen(): () => void;
}

let made = 0;

export function grooveSound(stage: GrooveStage, words: () => ProjectWords): VisualSound {
  const tracker = new SignalTracker();
  const feed = new ProjectFeed({
    view: () => stage.view(),
    words,
    foot: (v) => [`${v.project.bpm} BPM`, v.playing ? `${Math.floor(v.pos.g / 16) + 1}.${Math.floor(v.pos.step / 4) + 1}` : ''],
  });
  return {
    id: `groove-${++made}`,
    signal: (dt) => tracker.update(dt, stage.bins(), stage.level()),
    scope: () => stage.scope(),
    bpm: () => stage.view().project.bpm,
    feed,
    listen: () => stage.onHit((track, vel, kick) => { tracker.hit(track, vel, kick); feed.hit(track, vel); }),
  };
}

export function outsideSound(src: Listening, o: Pick<LiveOptions, 'words' | 'title'> & { beats: Beats }): VisualSound {
  const tracker = new SignalTracker();
  let heard: Heard | null = null;
  const feed = new LiveFeed({ heard: () => heard, ...o });
  return {
    id: `${src.kind}-${++made}`,
    signal: (dt) => {
      heard = src.poll(performance.now());
      // no sequencer to tell of the kick: it is heard in the lows
      if (heard.kick) tracker.hit(0, heard.kick, true);
      return tracker.update(dt, heard.bins, heard.level);
    },
    scope: () => src.scope(),
    bpm: () => o.beats.bpm(),
    feed,
    listen: () => () => {},
  };
}
