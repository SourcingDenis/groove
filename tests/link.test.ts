import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Link, LinkClock, wrapBeats } from '../src/live/link';
import type { Lead } from '../src/engine/engine';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

describe('Link clock', () => {
  it('wraps to the nearest place in the bar', () => {
    expect([0, 1, 2, 3, 4, 3.9, -0.1, -3].map((b) => +wrapBeats(b).toFixed(6))).toEqual([0, 1, 2, -1, 0, -0.1, -0.1, 1]);
  });

  it('trusts the quickest answer and finds the next bar', () => {
    const c = new LinkClock();
    // the bridge's clock is 5000 ms ahead; the first answer was slow on the way back
    c.pong(0, 40, 5000_000);
    c.pong(100, 101, 5100_500);
    c.state(6000_000, 7, 120); // beat 7 at 1000 ms here
    expect(c.beatAt(1500)).toBeCloseTo(8);
    expect(c.next(1000, 0)).toBeCloseTo(1500);
    expect(c.next(1500, 0)).toBeCloseTo(1500);
    expect(c.next(1501, 0)).toBeCloseTo(3500);
    expect(c.next(1000, 1.5)).toBeCloseTo(2250);
  });
});

/** The bridge and the clock on the wall; the bridge's clock reads the same as the page's. */
function setup(saved?: object) {
  const store = new Store(plainProject());
  store.setBpm(100);
  const engine = {
    isPlaying: false,
    lead: null as Lead | null,
    play: vi.fn(async () => { await engine.lead!.prepare(performance.now()); engine.isPlaying = true; }),
    stop: vi.fn(() => { engine.isPlaying = false; engine.lead!.stopped(); }),
    retune: vi.fn(),
  };
  const sent: Record<string, any>[] = [];
  const sockets: { onopen: any; onmessage: any; onclose: any; send: (s: string) => void; close: () => void }[] = [];
  const data = new Map<string, string>(saved ? [['groove.link', JSON.stringify(saved)]] : []);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } as unknown as Storage;
  const link = new Link({ store, engine, storage, open: () => {
    const s = { onopen: null, onmessage: null, onclose: null, close: vi.fn(), send: (m: string) => void sent.push(JSON.parse(m)) } as any;
    sockets.push(s);
    return s;
  } });
  const say = (m: object) => sockets.at(-1)!.onmessage({ data: JSON.stringify(m) });
  const session = { bpm: 120, peers: 1, playing: false, beat: 0, ack: 0 };
  const state = (s: Partial<typeof session> = {}) => say({ t: 'state', at: performance.now() * 1000, ...Object.assign(session, s) });
  const connect = () => {
    link.enable();
    sockets.at(-1)!.onopen();
    say({ t: 'pong', c: performance.now(), at: performance.now() * 1000 });
  };
  const commands = () => sent.filter((m) => m.t !== 'ping');
  return { store, engine, link, sent, sockets, say, state, connect, commands, data };
}

describe('Link', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('knows whether Groove Link can play notes into Live, and sends them on its clock', () => {
    const t = setup();
    t.link.play(0, 36, 100, 1000, 125);
    t.connect();
    t.state();
    expect(t.link.midi).toBeNull();
    let changes = 0;
    t.link.onChange = () => changes++;
    t.say({ t: 'state', at: performance.now() * 1000, bpm: 120, peers: 1, playing: false, beat: 0, ack: 0, midi: 'port' });
    expect([t.link.midi, changes]).toEqual(['port', 1]);
    const ms = performance.now() + 100;
    t.link.play(9, 36, 100, ms, 125);
    t.link.play(0, 60, 90, ms, null);
    t.link.release(0, 60, ms);
    t.link.quiet();
    const [kick, held, off, quiet] = t.commands().slice(-4);
    expect(kick).toMatchObject({ t: 'note', ch: 9, n: 36, v: 100, len: 125000 });
    expect(kick.at / 1000).toBeCloseTo(ms, 0);
    expect(held).not.toHaveProperty('len');
    expect(off).toMatchObject({ t: 'off', ch: 0, n: 60 });
    expect(quiet).toEqual({ t: 'quiet' });
    t.link.disable();
    expect(t.link.midi).toBeNull();
  });

  it('takes the session tempo on joining, exact for the engine and whole for the project', () => {
    const t = setup();
    expect(t.link.bpm).toBeNull();
    t.connect();
    expect(t.commands()).toEqual([{ t: 'hello', bpm: 100 }]);
    t.state({ bpm: 123.45 });
    expect(t.link.status).toBe('on');
    expect(t.link.bpm).toBe(123.45);
    expect(t.store.get().bpm).toBe(123);
    expect(t.commands().length).toBe(1); // and does not send it back rounded
  });

  it('sends a tempo changed here, and is not pulled back by states from before it', () => {
    const t = setup();
    t.connect();
    t.state();
    t.store.setBpm(130);
    expect(t.commands().at(-1)).toEqual({ t: 'tempo', bpm: 130, n: 1 });
    expect(t.link.bpm).toBe(130);
    t.state({ bpm: 120 });
    expect(t.store.get().bpm).toBe(130);
    t.state({ bpm: 130, ack: 1 });
    t.state({ bpm: 90 });
    expect(t.store.get().bpm).toBe(90);
  });

  it('a project opened meanwhile takes the session tempo, not the other way round', () => {
    const t = setup();
    t.connect();
    t.state();
    t.store.replace({ ...plainProject(), bpm: 80 });
    expect(t.commands().length).toBe(1);
    t.state();
    expect(t.store.get().bpm).toBe(120);
  });

  it('starts and stops with the others, without echoing it', async () => {
    const t = setup();
    t.connect();
    t.state();
    t.state({ playing: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.engine.isPlaying).toBe(true);
    t.state({ playing: false });
    expect(t.engine.isPlaying).toBe(false);
    expect(t.commands().length).toBe(1);
  });

  it('starts and stops the others, and waits for the answer', async () => {
    const t = setup();
    t.connect();
    t.state();
    const going = t.engine.play();
    expect(t.commands().at(-1)).toMatchObject({ t: 'start', play: true, n: 1 });
    t.state({ playing: false }); // still from before
    await vi.advanceTimersByTimeAsync(0);
    expect(t.engine.isPlaying).toBe(false);
    t.state({ playing: true, ack: 1 });
    await going;
    expect(t.engine.play).toHaveBeenCalledTimes(1);
    t.engine.stop();
    expect(t.commands().at(-1)).toEqual({ t: 'stop', n: 2 });
  });

  it('starts anyway when the bridge does not answer', async () => {
    const t = setup();
    t.connect();
    t.state();
    void t.engine.play();
    await vi.advanceTimersByTimeAsync(300);
    expect(t.engine.isPlaying).toBe(true);
  });

  it('leaves the others alone when asked to, and does not start on joining', async () => {
    const t = setup({ on: false, startStop: false, shift: 0 });
    t.connect();
    t.state({ playing: true });
    t.state({ playing: false });
    t.state({ playing: true });
    expect(t.engine.play).not.toHaveBeenCalled();
    await t.engine.play();
    t.engine.stop();
    expect(t.commands().length).toBe(1);

    const u = setup();
    u.connect();
    u.state({ playing: true });
    expect(u.engine.play).not.toHaveBeenCalled();
  });

  it('a shift moves Groove later', () => {
    const t = setup();
    t.connect();
    t.state({ beat: 0 });
    const now = performance.now();
    expect(t.link.next(now + 1, 0) - now).toBeCloseTo(2000);
    t.link.setShift(30);
    expect(t.link.next(now + 31, 0) - now).toBeCloseTo(2030);
    expect(t.link.ahead(now + 30, 0)).toBeCloseTo(0);
    expect(t.link.ahead(now + 130, 0)).toBeCloseTo(0.2); // heard 100 ms late: the session is ahead
    t.link.setShift(9999);
    expect(t.link.shift).toBe(250);
    t.link.setShift(NaN);
    expect(t.link.shift).toBe(0);
  });

  it('goes back to the project tempo when the bridge goes, and finds it again', () => {
    const t = setup();
    t.connect();
    t.state();
    t.sockets[0].onclose();
    expect(t.link.status).toBe('connecting');
    expect(t.link.bpm).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(t.sockets.length).toBe(2);
    t.link.disable();
    vi.advanceTimersByTime(10000);
    expect(t.sockets.length).toBe(2);
    expect(JSON.parse(t.data.get('groove.link')!).on).toBe(false);
  });

  it('connects by itself next time', () => {
    expect(setup({ on: true }).sockets.length).toBe(1);
    expect(setup().sockets.length).toBe(0);
  });
});
