import { describe, expect, it, vi } from 'vitest';
import { parseMessage } from '../src/live/input';
import { bindingFor, ClockFollower, learn, resolveCC, targetList, unbind } from '../src/live/midimap';
import { Midi } from '../src/live/midi';
import { defaultProject } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

describe('MIDI messages', () => {
  it('parses controllers and the realtime clock', () => {
    expect(parseMessage([0xb2, 21, 64])).toEqual({ type: 'cc', channel: 3, cc: 21, value: 64 });
    expect(parseMessage([0xf8])).toEqual({ type: 'clock' });
    expect(parseMessage([0xfa])).toEqual({ type: 'start' });
    expect(parseMessage([0xfb])).toEqual({ type: 'continue' });
    expect(parseMessage([0xfc])).toEqual({ type: 'stop' });
    expect(parseMessage([0x90, 60, 100])).toMatchObject({ type: 'note', on: true, note: 60 });
    expect(parseMessage([0xe0, 0, 64])).toBeNull(); // pitch bend: not used
    expect(parseMessage([])).toBeNull();
  });
});

describe('knob mapping', () => {
  it('learning moves a knob off its old target and a target off its old knob', () => {
    let m = learn([], 1, 21, 'master');
    m = learn(m, 1, 22, 'xy.x');
    m = learn(m, 1, 21, 'xy.y'); // knob 21 now does y; master loses it
    expect(m).toEqual([{ channel: 1, cc: 22, target: 'xy.x' }, { channel: 1, cc: 21, target: 'xy.y' }]);
    m = learn(m, 2, 5, 'xy.x'); // xy.x gets another knob
    expect(bindingFor(m, 1, 22)).toBeUndefined();
    expect(unbind(m, 'xy.x')).toEqual([{ channel: 1, cc: 21, target: 'xy.y' }]);
  });

  it('scales values into each parameter', () => {
    const p = plainProject();
    expect(resolveCC(p, 0, 'xy.y', 127)).toEqual({ kind: 'xy', axis: 'y', v: 1 });
    expect(resolveCC(p, 0, 'master', 0)).toEqual({ kind: 'master', db: -60 });
    expect(resolveCC(p, 2, 't3.vol', 127)).toEqual({ kind: 'mix', track: 3, key: 'vol', v: 6 });
    expect(resolveCC(p, 2, 'sel.pan', 0)).toEqual({ kind: 'mix', track: 2, key: 'pan', v: -1 });
    expect(resolveCC(p, 0, 'sel.tune', 127)).toEqual({ kind: 'param', track: 0, key: 'tune', v: 12 });
    expect(resolveCC(p, 0, 'sel.tune', 64)).toMatchObject({ v: 0 }); // tune is whole semitones
    expect(resolveCC(p, 2, 'sel.tune', 64)).toBeNull(); // the hat has no tune
    expect(resolveCC(p, 0, 't99.vol', 64)).toBeNull();
    expect(resolveCC(p, 0, 'nonsense', 64)).toBeNull();
  });

  it('offers a volume per track', () => {
    expect(targetList(plainProject()).filter((t) => /^t\d+\.vol$/.test(t.id)).length).toBe(8);
  });
});

describe('clock follower', () => {
  it('finds 120 BPM through jitter and does not flicker', () => {
    const f = new ClockFollower();
    const gap = 60000 / 120 / 24; // ms between pulses
    const reports: number[] = [];
    for (let i = 0; i < 24 * 8; i++) {
      const jitter = [1.5, -1.2, 0.3, -0.6, 0.9, -1.5][i % 6]; // each pulse arrives up to 1.5 ms early or late
      const r = f.pulse(i * gap + jitter + (i === 100 ? gap * 0.9 : 0)); // and one pulse very late
      if (r !== null) reports.push(r);
    }
    expect(reports).toEqual([120]);
  });

  it('follows a tempo change and starts over after a pause', () => {
    const f = new ClockFollower();
    let t = 0;
    for (let i = 0; i < 60; i++) f.pulse((t += 60000 / 100 / 24));
    expect(f.bpm).toBe(100);
    t += 2000; // clock paused
    for (let i = 0; i < 60; i++) f.pulse((t += 60000 / 140 / 24));
    expect(f.bpm).toBe(140);
  });
});

function fakeEngine() {
  return {
    isPlaying: false,
    perfMode: 'delay' as const,
    play: vi.fn(async function (this: { isPlaying: boolean }) { this.isPlaying = true; }),
    stop: vi.fn(function (this: { isPlaying: boolean }) { this.isPlaying = false; }),
    setPerf: vi.fn(),
    ensureBuilt: vi.fn(async () => {}),
    audioToPerf: (t: number) => t * 1000,
    onStep: null as null | ((time: number, stepSec: number, g: number) => void),
    onStopped: null as null | (() => void),
  };
}

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
}

describe('Midi', () => {
  it('learns a knob, moves the mixer with it (and REC sees the move), remembers the mapping', async () => {
    const store = new Store(plainProject());
    const moves: [number, string, number][] = [];
    store.paramHook = (t, p, v) => moves.push([t, p, v]);
    const engine = fakeEngine();
    const storage = memoryStorage();
    const midi = new Midi({ store, engine, performer: { down: vi.fn(), up: vi.fn() }, playTarget: () => 3, selTrack: () => 1, storage });
    midi.startLearn('sel.sendB');
    midi.handle([0xb0, 74, 10]); // the learning move itself changes nothing
    expect(store.get().tracks[1].sendB).toBe(0.15);
    midi.handle([0xb0, 74, 127]);
    expect(store.get().tracks[1].sendB).toBe(1);
    expect(moves).toEqual([[1, 'sendB', 1]]);
    // XY goes to the pad's last effect
    midi.startLearn('xy.x');
    midi.handle([0xb0, 1, 0]);
    midi.handle([0xb0, 1, 127]);
    await Promise.resolve();
    await Promise.resolve();
    expect(engine.setPerf).toHaveBeenLastCalledWith('delay', 1, 0);
    // a new Midi on the same storage keeps the mapping
    const again = new Midi({ store, engine, performer: { down: vi.fn(), up: vi.fn() }, playTarget: () => 3, selTrack: () => 1, storage });
    expect(again.map.length).toBe(2);
  });

  it('notes still play the chosen track', () => {
    const hit = vi.fn();
    const up = vi.fn();
    const midi = new Midi({ store: new Store(plainProject()), engine: fakeEngine(), performer: { down: hit, up }, playTarget: () => 3, selTrack: () => 0, storage: null });
    midi.handle([0x90, 40, 127]);
    expect(hit).toHaveBeenCalledWith('midi:1:40', 3, [40], 1);
    midi.handle([0x80, 40, 0]);
    expect(up).toHaveBeenCalledWith('midi:1:40');
  });

  it('does not listen to Groove Link’s port: what Groove plays into Live would come back', async () => {
    const port = (name: string) => ({ id: name, name, onmidimessage: null as null | ((e: { data: Uint8Array; timeStamp: number }) => void) });
    const inputs = new Map([['a', port('Groove')], ['b', port('Keys')]]);
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => ({ inputs, outputs: new Map(), onstatechange: null }) });
    const down = vi.fn();
    const midi = new Midi({ store: new Store(plainProject()), engine: fakeEngine(), performer: { down, up: vi.fn() }, playTarget: () => 3, selTrack: () => 0, storage: null });
    await midi.connect();
    expect(midi.inputs).toEqual(['Keys']);
    for (const i of inputs.values()) i.onmidimessage!({ data: new Uint8Array([0x90, 40, 100]), timeStamp: 0 });
    expect(down).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('follows an external clock only when asked', () => {
    const store = new Store(plainProject());
    const engine = fakeEngine();
    const midi = new Midi({ store, engine, performer: { down: vi.fn(), up: vi.fn() }, playTarget: () => 0, selTrack: () => 0, storage: null });
    midi.handle([0xfa]);
    expect(engine.play).not.toHaveBeenCalled();
    midi.setSync('follow');
    midi.handle([0xfa]);
    expect(engine.play).toHaveBeenCalled();
    let t = 0;
    for (let i = 0; i < 60; i++) midi.handle([0xf8], (t += 60000 / 90 / 24));
    expect(store.get().bpm).toBe(90);
    midi.handle([0xfc]);
    expect(engine.stop).toHaveBeenCalled();
  });

  it('sends start and six clock pulses per step to the output', async () => {
    const sent: [number[], number | undefined][] = [];
    const out = { id: 'o1', name: 'Synth', send: (b: number[], at?: number) => sent.push([b, at]) };
    const access = { inputs: new Map(), outputs: new Map([['o1', out]]), onstatechange: null };
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => access });
    const engine = fakeEngine();
    const midi = new Midi({ store: new Store(plainProject()), engine, performer: { down: vi.fn(), up: vi.fn() }, playTarget: () => 0, selTrack: () => 0, storage: null });
    await midi.connect();
    expect(midi.outputs).toEqual([{ id: 'o1', name: 'Synth' }]);
    engine.onStep!(1, 0.12, 0);
    expect(sent).toEqual([]); // not sending until asked
    midi.setSync('send');
    engine.onStep!(1, 0.12, 0);
    expect(sent[0]).toEqual([[0xfa], 1000]);
    expect(sent.slice(1).map(([b]) => b[0])).toEqual([0xf8, 0xf8, 0xf8, 0xf8, 0xf8, 0xf8]);
    expect(sent[6][1]).toBeCloseTo(1000 + 100, 6); // the last pulse, 5/6 of a 120 ms step later
    engine.onStopped!();
    expect(sent.at(-1)![0]).toEqual([0xfc]);
    vi.unstubAllGlobals();
  });
});
