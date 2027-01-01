import { describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/engine/engine';
import { STOP, type TrackLaunch } from '../src/engine/sequencer';
import { Roam } from '../src/live/roam';
import type { Project } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

/** The launching half of an engine: no sound is built, `play` only notes that it was asked to and lays out the start. */
interface Rig {
  launch: TrackLaunch[];
  running: boolean;
  play(from: 'current' | 'none'): Promise<void>;
  resetPosition(p: Project, from: string): void;
  launchClip(t: number, i: number): void;
  launchClips(tracks: number[], i: number): void;
  stopTrack(t: number): void;
  stopTracks(tracks: number[]): void;
  roam: Roam;
  roamTo(x: number, y: number, far?: boolean): void;
}
function setup() {
  const store = new Store(plainProject());
  store.duplicateClips([0, 1, 2], 0); // the beat again, in the second scene
  const e = Object.create(Engine.prototype) as Rig;
  Object.assign(e, { store, running: false, launch: [], pending: null, follow: null, past: null, marks: [], skip: new Set(), offline: false, lastPosition: { g: 0 }, onPosition: () => {}, roam: new Roam() });
  let ready = () => {};
  const play = vi.fn(async (from: 'current' | 'none') => {
    await new Promise<void>((r) => (ready = r)); // the sound is being built
    e.resetPosition(store.get(), from);
    e.running = true;
  });
  e.play = play;
  return { store, e, play, built: async () => { ready(); await Promise.resolve(); await Promise.resolve(); } };
}
const queued = (e: Rig) => e.launch.map((l) => l.queued);

describe('launching clips', () => {
  it('from a stop, the folded drums start together, once, and nothing else does', async () => {
    const { e, play, built } = setup();
    e.launchClips([0, 1, 2], 1);
    await built();
    expect(play).toHaveBeenCalledTimes(1);
    expect(queued(e)).toEqual([1, 1, 1, null, null, null, null, null]);
  });

  it('a second clip tapped while the sound is still being built joins the start', async () => {
    const { e, play, built } = setup();
    e.launchClips([0, 1, 2], 0);
    e.launchClip(3, 0);
    e.launchClip(0, 1); // and the kick goes to the next scene
    await built();
    expect(play).toHaveBeenCalledTimes(1);
    expect(queued(e)).toEqual([1, 0, 0, 0, null, null, null, null]);
  });

  it('while playing, each track waits for its clip; one without a clip there stops', async () => {
    const { e, store } = setup();
    e.running = true;
    store.deleteClips([1], 1);
    e.launchClips([0, 1, 2], 1);
    expect(queued(e).slice(0, 4)).toEqual([1, STOP, 1, null]);
    e.stopTracks([0, 2]);
    expect(queued(e).slice(0, 4)).toEqual([STOP, STOP, STOP, null]);
  });

  it('stopping what is silent already, or an empty slot, does not start the transport', () => {
    const { e, play } = setup();
    e.stopTrack(0);
    e.launchClip(3, 5);
    expect(play).not.toHaveBeenCalled();
  });

  it('a start that failed does not block the next one', async () => {
    const { e, play } = setup();
    play.mockImplementationOnce(async () => { throw new Error('no audio'); });
    const quiet = () => {};
    process.on('unhandledRejection', quiet);
    e.launchClip(0, 0);
    await new Promise((r) => setTimeout(r, 0));
    e.launchClip(0, 0);
    expect(play).toHaveBeenCalledTimes(2);
    process.off('unhandledRejection', quiet);
  });
});

describe('the map and what is launched by hand', () => {
  const walking = () => {
    const rig = setup();
    rig.e.running = true;
    rig.e.launchClips([0, 1, 2], 0);
    rig.e.roamTo(0.4, 0.5);
    return rig;
  };
  it('the walk takes over from clips that were waiting', () => {
    const { e } = walking();
    expect(e.roam.on).toBe(true);
    expect(queued(e).every((q) => q === null)).toBe(true);
  });
  it('a clip or a stop by hand ends the walk', () => {
    const a = walking();
    a.e.launchClip(3, 0);
    expect(a.e.roam.on).toBe(false);
    expect(queued(a.e)[3]).toBe(0);
    const b = walking();
    b.e.stopTrack(0);
    expect(b.e.roam.on).toBe(false);
  });
  it('touching the map while the song plays takes over from the song', () => {
    const { e, store } = setup();
    store.arrFillAll(0, 4);
    store.setMode('arrangement');
    e.running = true;
    e.roamTo(0.4, 0.5);
    expect(store.get().mode).toBe('session');
    expect(e.roam.on).toBe(true);
  });
});
