// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The phone's line to Groove Link. It has to notice a line that died without a word (the phone slept, the network changed),
 * and get past a fault of iOS 26: after time in the background a new WebSocket to an address on the network can hang for good,
 * while plain requests still work, and only loading the page again helps.
 */
import { LinkClock } from '../live/link';
import type { Msg } from './hands';
import { readNow, readSet, type LiveView } from './liveset';

export type Status = 'connecting' | 'on' | 'lost' | 'refused';
export interface Session { bpm: number; peers: number; playing: boolean }

export type Socket = Pick<WebSocket, 'send' | 'close' | 'readyState' | 'onopen' | 'onmessage' | 'onclose'>;

export interface Deps {
  socket: () => Socket;
  /** ms, like performance.now() */
  now: () => number;
  /** asks the computer over plain HTTP: 'yes' it is there, 'old' the address's secret is not its own, 'no' nobody answers */
  ask: () => Promise<'yes' | 'old' | 'no'>;
  /** load the page again; it does so at most once in a while */
  reload: () => void;
}

export const PING_MS = 1000;
/** no word from the computer for this long: the line is dead, whatever it says */
export const SILENT_MS = 3500;
/** a socket that neither opens nor fails in this long hangs */
export const HANG_MS = 4000;
export const RETRY_MS = 1000;
/** back from the background, the line gets this long to prove it lives */
export const WAKE_MS = 1200;

export class Conn {
  status: Status = 'connecting';
  session: Session | null = null;
  /** null until Live's script is on; a new object with every change */
  live: LiveView | null = null;
  readonly clock = new LinkClock();
  onChange: () => void = () => {};

  private ws: Socket | null = null;
  private since = 0;
  private heard = 0;
  private pinged = 0;
  private nextTry = 0;

  constructor(private d: Deps) {}

  /** Called a few times a second. */
  tick() {
    if (this.status === 'refused') return;
    const now = this.d.now();
    if (!this.ws) {
      if (now >= this.nextTry) this.open();
    } else if (this.ws.readyState === 0) {
      if (now - this.since > HANG_MS) void this.hung();
    } else if (now - this.heard > SILENT_MS) {
      this.drop(0);
    } else if (now - this.pinged >= PING_MS) {
      this.ping();
    }
  }

  /** The page is on screen again. */
  wake() {
    if (this.status === 'refused') return;
    if (this.ws?.readyState !== 1) {
      this.drop(0);
      this.tick();
      return;
    }
    this.heard = this.d.now() - SILENT_MS + WAKE_MS;
    this.ping();
  }

  /** What is played while the line is down is not kept: a note that comes late is worse than none. */
  send(m: Msg) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  close() {
    this.drop(Infinity);
  }

  private ping() {
    this.pinged = this.d.now();
    this.send({ t: 'ping', c: this.pinged });
  }

  private set(status: Status) {
    if (this.status === status) return;
    this.status = status;
    this.onChange();
  }

  private open() {
    const ws = this.d.socket();
    this.ws = ws;
    this.since = this.d.now();
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.heard = this.d.now();
      this.ping();
      this.set('on');
    };
    ws.onmessage = (e) => {
      if (ws === this.ws) this.receive(String(e.data));
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.drop(RETRY_MS);
      // a refusal and an absent computer look the same to a socket
      void this.d.ask().then((a) => { if (a === 'old') this.refuse(); });
    };
  }

  private drop(wait: number) {
    const ws = this.ws;
    this.ws = null;
    this.nextTry = this.d.now() + wait;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
    }
    // what Live said may be out of date by the time the line is back: the program tells it all again
    if (this.live) {
      this.live = null;
      this.onChange();
    }
    if (this.status !== 'refused') this.set('lost');
  }

  private refuse() {
    this.drop(Infinity);
    this.set('refused');
  }

  private async hung() {
    this.drop(RETRY_MS);
    const a = await this.d.ask();
    if (a === 'old') this.refuse();
    else if (a === 'yes') this.d.reload();
  }

  private receive(text: string) {
    let m: { t?: string; c?: number; at?: number; beat?: number; bpm?: number; peers?: number; playing?: boolean; on?: boolean } & Record<string, unknown>;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    this.heard = this.d.now();
    if (m.t === 'live') {
      // a new script may number its tracks afresh: nothing of the old one stays
      this.live = m.on ? { set: null, now: null } : null;
      this.onChange();
    } else if ((m.t === 'set' || m.t === 'now') && this.live) {
      this.live = m.t === 'set' ? { ...this.live, set: readSet(m) } : { ...this.live, now: readNow(m) };
      this.onChange();
    } else if (m.t === 'pong' && typeof m.c === 'number' && typeof m.at === 'number') this.clock.pong(m.c, this.heard, m.at);
    else if (m.t === 'state' && typeof m.bpm === 'number' && typeof m.at === 'number' && typeof m.beat === 'number') {
      this.clock.state(m.at, m.beat, m.bpm);
      const s = this.session;
      if (s && s.bpm === m.bpm && s.peers === m.peers && s.playing === m.playing) return;
      this.session = { bpm: m.bpm, peers: m.peers ?? 0, playing: m.playing === true };
      this.onChange();
    }
  }
}
