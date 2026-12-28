import { describe, expect, it } from 'vitest';
import { Conn, HANG_MS, PING_MS, RETRY_MS, SILENT_MS, WAKE_MS, type Deps, type Socket } from '../src/pad/conn';
import { DRUM_NOTES, Hands, liveName, midiValue, type Msg } from '../src/pad/hands';
import { clipKey, hex, ink, readNow, readSet } from '../src/pad/liveset';
// what the script in Live really writes: live/tests/test_groove.py holds the two sides together
import fromScript from './fixtures/live-script.json';
import { cleanSetup } from '../src/pad/setup';

/** A phone's line to a computer that does what the test says. */
function line(answer: 'yes' | 'old' | 'no' = 'yes') {
  let now = 0;
  let reloads = 0;
  const sockets: Fake[] = [];
  class Fake implements Socket {
    readyState: Socket['readyState'] = 0;
    sent: { t: string; [k: string]: unknown }[] = [];
    closed = false;
    onopen: Socket['onopen'] = null;
    onmessage: Socket['onmessage'] = null;
    onclose: Socket['onclose'] = null;
    send(data: unknown) { this.sent.push(JSON.parse(String(data))); }
    close() { this.closed = true; this.readyState = 3; }
    open() { this.readyState = 1; this.onopen?.call(null as never, {} as never); }
    say(m: object) { this.onmessage?.call(null as never, { data: JSON.stringify(m) } as never); }
    fail() { this.readyState = 3; this.onclose?.call(null as never, {} as never); }
  }
  const deps: Deps = {
    socket: () => { const s = new Fake(); sockets.push(s); return s; },
    now: () => now,
    ask: async () => answer,
    reload: () => { reloads++; },
  };
  const conn = new Conn(deps);
  return {
    conn, sockets,
    last: () => sockets[sockets.length - 1],
    reloads: () => reloads,
    /** time passes, the page ticking as it does */
    async pass(ms: number) {
      for (let t = 0; t < ms; t += 200) {
        now += Math.min(200, ms - t);
        conn.tick();
        await Promise.resolve();
      }
    },
  };
}

const state = (at = 0) => ({ t: 'state', bpm: 124, peers: 1, playing: true, beat: 2, at });

describe('the line to Groove Link', () => {
  it('connects, asks the time and follows the session', async () => {
    const l = line();
    l.conn.tick();
    l.last().open();
    expect(l.conn.status).toBe('on');
    expect(l.last().sent[0]).toMatchObject({ t: 'ping' });
    let changes = 0;
    l.conn.onChange = () => changes++;
    l.last().say(state());
    l.last().say(state());
    expect(l.conn.session).toEqual({ bpm: 124, peers: 1, playing: true });
    expect(changes).toBe(1);
    await l.pass(PING_MS + 200);
    expect(l.last().sent.filter((m) => m.t === 'ping').length).toBeGreaterThan(1);
  });

  it('follows Live once its script is on, and forgets it with the script or the line', () => {
    const l = line();
    l.conn.tick();
    l.last().open();
    l.last().say(fromScript[0]);
    expect(l.conn.live).toBeNull();
    l.last().say({ t: 'live', on: true });
    l.last().say(fromScript[0]);
    const before = l.conn.live;
    l.last().say(fromScript[1]);
    expect(l.conn.live?.set?.tracks.length).toBe(5);
    expect(l.conn.live?.now?.bpm).toBe(124);
    // a new object with every change, so the page sees it
    expect(l.conn.live).not.toBe(before);
    l.last().say({ t: 'live', on: false });
    expect(l.conn.live).toBeNull();
    l.last().say({ t: 'live', on: true });
    l.last().fail();
    expect(l.conn.live).toBeNull();
  });

  it('keeps no note for later: what is played while it is down is lost', () => {
    const l = line();
    l.conn.send({ t: 'note', ch: 9, n: 36, v: 100 });
    l.conn.tick();
    l.conn.send({ t: 'note', ch: 9, n: 36, v: 100 });
    l.last().open();
    expect(l.last().sent.filter((m) => m.t === 'note')).toEqual([]);
  });

  it('gives up on a silent line and makes a new one', async () => {
    const l = line();
    l.conn.tick();
    l.last().open();
    const first = l.last();
    await l.pass(SILENT_MS + 600);
    expect(first.closed).toBe(true);
    expect(l.conn.status).toBe('lost');
    expect(l.sockets.length).toBe(2);
  });

  it('tries again after a refusal of the network, and stops at an old address', async () => {
    const l = line('no');
    l.conn.tick();
    l.last().fail();
    await l.pass(RETRY_MS + 200);
    expect(l.sockets.length).toBe(2);
    expect(l.conn.status).toBe('lost');

    const old = line('old');
    old.conn.tick();
    old.last().fail();
    await old.pass(RETRY_MS * 3);
    expect(old.conn.status).toBe('refused');
    expect(old.sockets.length).toBe(1);
  });

  it('loads the page again when a socket hangs although the computer answers (iOS 26)', async () => {
    const l = line('yes');
    l.conn.tick();
    await l.pass(HANG_MS + 400);
    expect(l.reloads()).toBeGreaterThan(0);

    const away = line('no');
    away.conn.tick();
    await away.pass(HANG_MS + 400);
    expect(away.reloads()).toBe(0);
  });

  it('back from the background, gives the line a moment to answer', async () => {
    const l = line();
    l.conn.tick();
    l.last().open();
    const first = l.last();
    l.conn.wake();
    first.say({ t: 'pong', c: 0, at: 0 });
    await l.pass(WAKE_MS + 200);
    expect(first.closed).toBe(false);
    l.conn.wake();
    await l.pass(WAKE_MS + 400);
    expect(first.closed).toBe(true);
    expect(l.sockets.length).toBe(2);
  });
});

describe('what the fingers hold', () => {
  const played = () => {
    const sent: Msg[] = [];
    return { sent, hands: new Hands((m) => sent.push(m)) };
  };
  it('lets a note go when the last finger on it lifts', () => {
    const { sent, hands } = played();
    hands.down('a', 9, 36, 1);
    hands.down('b', 9, 36, 0.5);
    hands.up('a');
    expect(sent.map((m) => (m as { v: number }).v)).toEqual([127, 64]);
    hands.up('b');
    expect(sent.at(-1)).toEqual({ t: 'note', ch: 9, n: 36, v: 0 });
  });
  it('a finger that slides to another key lets the first go, and a soft touch is still a note', () => {
    const { sent, hands } = played();
    hands.down('a', 0, 60, 0);
    hands.down('a', 0, 62, 0.8);
    expect(sent).toEqual([{ t: 'note', ch: 0, n: 60, v: 1 }, { t: 'note', ch: 0, n: 60, v: 0 }, { t: 'note', ch: 0, n: 62, v: 102 }]);
  });
  it('everything falls silent at once', () => {
    const { sent, hands } = played();
    hands.down('a', 0, 60, 1);
    hands.down('b', 9, 40, 1);
    hands.releaseAll();
    hands.releaseAll();
    expect(sent.filter((m) => m.t === 'note' && m.v === 0).length).toBe(2);
  });
  it('names notes as Live does, the Drum Rack from C1', () => {
    expect(liveName(DRUM_NOTES[0])).toBe('C1');
    expect(liveName(DRUM_NOTES[15])).toBe('D#2');
    expect(liveName(60)).toBe('C3');
    expect([midiValue(-1), midiValue(0.5), midiValue(2)]).toEqual([0, 64, 127]);
  });
});

describe('what Live says', () => {
  const set = readSet(fromScript[0]);
  const now = readNow(fromScript[1]);
  it('reads the set and what plays', () => {
    expect(set.tracks.map((t) => [t.name, t.kind, t.armable])).toEqual([
      ['Drums', 'midi', true], ['Bass', 'midi', true], ['Chords', 'midi', true], ['Vocals', 'audio', true], ['FX', 'group', false],
    ]);
    expect(set.scenes.length).toBe(8);
    expect(set.clips.get(clipKey(1, 4))?.name).toBe('Reese');
    expect(now.tracks[0]).toMatchObject({ playing: 1, fired: -1, mute: false, solo: false, arm: false });
    expect(now).toMatchObject({ g: set.g, playing: true, beat: 1, sel: 0 });
    expect(now.device?.knobs.length).toBe(8);
    expect(now.volumeText).not.toBe('');
  });
  it('takes a broken message for an empty one', () => {
    expect(readSet({ tracks: 'no', clips: [null, 7] }).tracks).toEqual([]);
    expect(readNow({ tr: [null], dev: 'x' })).toMatchObject({ tracks: [{ playing: -1, fired: -1, volume: 0 }], beat: -1, sel: -1 });
  });
  it('paints clips in Live’s colours, with words that read on them', () => {
    expect([hex(0xf66c03), hex(0x0000ff), hex(0)]).toEqual(['#f66c03', '#0000ff', '#000000']);
    expect([ink(0xffff00), ink(0xf66c03), ink(0x000080), ink(0x3c3c3c)]).toEqual(['#000000', '#000000', '#ffffff', '#ffffff']);
  });
});

describe('what the phone remembers', () => {
  it('takes what is sound and drops the rest', () => {
    expect(cleanSetup(null).octave).toBe(3);
    const s = cleanSetup({ tab: 'knobs', root: 14, scale: 'major', octave: 2, knobs: [1, 200, 'x', 4], xy: { x: 2, y: 0 } });
    expect(s).toMatchObject({ tab: 'knobs', root: 0, scale: 'major', octave: 2, knobs: [1, 0, 0, 4, 0, 0, 0, 0], xy: null });
    expect(cleanSetup({ scale: 'toString' }).scale).toBe('minor');
    expect(cleanSetup({ tab: 'clips' }).tab).toBe('clips');
  });
});
