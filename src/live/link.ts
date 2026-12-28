import type { Engine } from '../engine/engine';
import type { Store } from '../store/store';

/**
 * Ableton Link. A web page can't join a Link session itself (it is UDP multicast), so a small program on the same
 * computer does (`bridge/`), and this talks to it over a WebSocket. Groove then follows the session's tempo and bars.
 */

export const LINK_URL = 'ws://localhost:17420';
export const LINK_DOWNLOAD = 'https://github.com/SourcingDenis/groove/releases/tag/link-bridge';
/** Beats in a bar, the unit that lines up between apps. */
export const QUANTUM = 4;
/** How far Groove's sound can be moved against the others, in ms. */
export const SHIFT_MAX = 250;

const KEY = 'groove.link';
const RETRY_MS = 2000;
const PING_MS = 2000;
/** Longest wait for the bridge before Groove starts without its answer. */
const START_WAIT_MS = 250;
/** The first beat is asked for this much later than possible, so that the answer comes before it. */
const START_AHEAD_MS = 60;

/** Distance to the nearest same place in the bar: -2 (excluded) to 2 beats. */
export function wrapBeats(b: number): number {
  const m = ((b % QUANTUM) + QUANTUM) % QUANTUM;
  return m > QUANTUM / 2 ? m - QUANTUM : m;
}

/** Where the session's beat is at a given `performance.now()`. The bridge counts time on its own clock, in microseconds. */
export class LinkClock {
  private samples: { rtt: number; offset: number }[] = [];
  /** ms to add to this page's clock to get the bridge's */
  private offset: number | null = null;
  private line: { at: number; beat: number; bpm: number } | null = null;

  get ready() { return this.offset !== null && this.line !== null; }
  get synced() { return this.offset !== null; }
  get bpm() { return this.line?.bpm ?? null; }

  /** A question sent at `sent` and answered by `received` found the bridge's clock at `at`. The quickest answer of the last ten is the truest. */
  pong(sent: number, received: number, at: number) {
    this.samples.push({ rtt: received - sent, offset: at / 1000 - (sent + received) / 2 });
    if (this.samples.length > 10) this.samples.shift();
    this.offset = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  }

  state(at: number, beat: number, bpm: number) { this.line = { at: at / 1000, beat, bpm }; }

  toBridge(ms: number): number { return Math.round((ms + (this.offset ?? 0)) * 1000); }

  beatAt(ms: number): number {
    if (!this.line || this.offset === null) return 0;
    return this.line.beat + ((ms + this.offset - this.line.at) * this.line.bpm) / 60000;
  }

  /** The first moment not before `ms` when the bar is at `phase` beats. */
  next(ms: number, phase: number): number {
    if (!this.ready) return ms;
    const to = (((phase - this.beatAt(ms)) % QUANTUM) + QUANTUM) % QUANTUM;
    // a hair before the target is the target, not a whole bar early
    return QUANTUM - to < 1e-4 ? ms : ms + (to * 60000) / this.line!.bpm;
  }
}

interface Saved { on: boolean; startStop: boolean; shift: number }

function load(storage: Storage | null): Saved {
  const none: Saved = { on: false, startStop: true, shift: 0 };
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    return v ? { on: v.on === true, startStop: v.startStop !== false, shift: clampShift(v.shift) } : none;
  } catch {
    return none;
  }
}

const clampShift = (ms: unknown) => (typeof ms === 'number' && Number.isFinite(ms) ? Math.max(-SHIFT_MAX, Math.min(SHIFT_MAX, Math.round(ms))) : 0);

type Socket = Pick<WebSocket, 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose'>;

export interface LinkDeps {
  store: Pick<Store, 'get' | 'setBpm' | 'subscribe' | 'loads'>;
  engine: Pick<Engine, 'isPlaying' | 'play' | 'stop' | 'lead' | 'retune'>;
  storage?: Storage | null;
  open?: (url: string) => Socket;
  now?: () => number;
}

export class Link {
  status: 'off' | 'connecting' | 'on' = 'off';
  /** other Link apps in the session */
  peers = 0;
  /** where Groove Link can play notes into: its “Groove” port, the IAC bus or a printer; null: nowhere (not a Mac, or an older program) */
  midi: string | null = null;
  startStop: boolean;
  /** ms Groove sounds later than the session (negative: earlier), for what the computer doesn't know about its own delay */
  shift: number;
  onChange: (() => void) | null = null;

  private clock = new LinkClock();
  private ws: Socket | null = null;
  private timers: { retry?: ReturnType<typeof setTimeout>; ping?: ReturnType<typeof setInterval> } = {};
  /** the session is playing, as far as known */
  private playing = false;
  /** number of the last command; states from before it are out of date */
  private sent = 0;
  private acks: { n: number; done: () => void }[] = [];
  /** the project's tempo as last agreed with the session: anything else in the store is a change made here */
  private agreed: number;
  private loads: number;
  private storage: Storage | null;
  private now: () => number;
  private saysOn: boolean;

  constructor(private deps: LinkDeps) {
    let st: Storage | null = deps.storage ?? null;
    if (deps.storage === undefined) { try { st = localStorage; } catch { st = null; } }
    this.storage = st;
    this.now = deps.now ?? (() => performance.now());
    const saved = load(st);
    this.saysOn = saved.on;
    this.startStop = saved.startStop;
    this.shift = saved.shift;
    this.agreed = deps.store.get().bpm;
    this.loads = deps.store.loads;
    deps.engine.lead = this;
    deps.store.subscribe((p) => this.projectChanged(p.bpm));
    if (this.saysOn) this.connect();
  }

  get on() { return this.saysOn; }

  enable() {
    if (this.saysOn) return;
    this.saysOn = true;
    this.save();
    this.connect();
  }

  disable() {
    if (!this.saysOn) return;
    this.saysOn = false;
    this.save();
    this.close();
  }

  setStartStop(v: boolean) { this.startStop = v; this.save(); this.changed(); }
  setShift(ms: number) { this.shift = clampShift(ms); this.save(); this.changed(); }

  // --- what the engine asks while it plays ---

  /** The session's exact tempo; null while there is none to follow. */
  get bpm(): number | null { return this.status === 'on' ? this.clock.bpm : null; }

  /** The session's beat at `ms`, for what only looks at it (the visuals); null while there is none. */
  beatAt(ms: number): number | null { return this.status === 'on' ? this.clock.beatAt(ms) : null; }

  /** Groove is about to start, at `earliest` or later: tells the session, and waits until it knows where the bar is. */
  async prepare(earliest: number) {
    if (this.bpm === null) return;
    const play = this.startStop && !this.playing;
    if (!play && this.peers > 0) return;
    if (play) this.playing = true;
    const n = this.command({ t: 'start', at: this.clock.toBridge(earliest + START_AHEAD_MS - this.shift), play });
    await new Promise<void>((done) => {
      const late = setTimeout(done, START_WAIT_MS);
      this.acks.push({ n, done: () => { clearTimeout(late); done(); } });
    });
  }

  /** When, not before `ms`, the bar is at `phase` beats. */
  next(ms: number, phase: number) { return this.clock.next(ms - this.shift, phase) + this.shift; }

  /** How many beats the session is ahead of a sound that is `beat` beats into Groove's bars and heard at `ms`. */
  ahead(ms: number, beat: number) { return wrapBeats(this.clock.beatAt(ms - this.shift) - beat); }

  // --- notes for Live ---

  /** A note to play into that port at `ms` on this page's clock, on channel `ch` (0 to 15), for `len` ms (null: until released). */
  play(ch: number, n: number, v: number, ms: number, len: number | null) {
    if (this.status !== 'on') return;
    this.send({ t: 'note', ch, n, v, at: this.clock.toBridge(ms), ...(len === null ? {} : { len: Math.round(len * 1000) }) });
  }

  release(ch: number, n: number, ms: number) {
    if (this.status === 'on') this.send({ t: 'off', ch, n, at: this.clock.toBridge(ms) });
  }

  /** Drop the notes that wait, let go of those that sound. */
  quiet() {
    if (this.status === 'on') this.send({ t: 'quiet' });
  }

  /** Groove stopped. */
  stopped() {
    if (this.bpm === null || !this.startStop || !this.playing) return;
    this.playing = false;
    this.command({ t: 'stop' });
  }

  // --- the bridge ---

  private connect() {
    this.status = 'connecting';
    this.changed();
    let ws: Socket;
    try {
      ws = (this.deps.open ?? ((url) => new WebSocket(url)))(LINK_URL);
    } catch { // Safari refuses the address outright
      this.retry();
      return;
    }
    this.ws = ws;
    this.clock = new LinkClock();
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.send({ t: 'hello', bpm: this.deps.store.get().bpm });
      this.ping();
      this.timers.ping = setInterval(() => this.ping(), PING_MS);
    };
    ws.onmessage = (e) => { if (this.ws === ws) this.receive(String(e.data)); };
    ws.onclose = () => { if (this.ws === ws) { this.drop(); this.retry(); } };
  }

  private retry() {
    this.timers.retry = setTimeout(() => this.connect(), RETRY_MS);
  }

  /** The connection is gone: Groove plays on by itself. */
  private drop() {
    clearInterval(this.timers.ping);
    this.ws = null;
    this.status = this.saysOn ? 'connecting' : 'off';
    this.peers = 0;
    this.midi = null;
    this.playing = false;
    this.sent = 0;
    this.acks.splice(0).forEach((a) => a.done());
    this.deps.engine.retune();
    this.changed();
  }

  private close() {
    clearTimeout(this.timers.retry);
    const ws = this.ws;
    this.drop();
    ws?.close();
  }

  private send(msg: object) { try { this.ws?.send(JSON.stringify(msg)); } catch { /* closing */ } }
  private ping() { this.send({ t: 'ping', c: this.now() }); }
  private command(msg: object): number {
    this.send({ ...msg, n: ++this.sent });
    return this.sent;
  }

  private pings = 0;

  private receive(data: string) {
    const got = this.now();
    let m: Record<string, unknown>;
    try { m = JSON.parse(data) as Record<string, unknown>; } catch { return; }
    if (m.t === 'pong' && typeof m.c === 'number' && typeof m.at === 'number') {
      const first = !this.clock.synced;
      this.clock.pong(m.c, got, m.at);
      // a few in a row at the start: one alone may have been slow
      if (first) this.pings = 0;
      if (++this.pings < 6) this.ping();
      return;
    }
    if (m.t !== 'state' || typeof m.at !== 'number' || typeof m.beat !== 'number' || typeof m.bpm !== 'number' || !(m.bpm > 0)) return;
    if ((m.ack as number) < this.sent) return; // from before the last command
    this.clock.state(m.at, m.beat, m.bpm);
    if (!this.clock.ready) return;
    const joined = this.status !== 'on';
    const peers = Number(m.peers) || 0;
    const midi = typeof m.midi === 'string' ? m.midi : null;
    if (joined || peers !== this.peers || midi !== this.midi) {
      this.status = 'on';
      this.peers = peers;
      this.midi = midi;
      this.changed();
    }
    this.adopt(m.bpm);
    const acked = this.acks.filter((a) => a.n <= (m.ack as number));
    this.acks = this.acks.filter((a) => !acked.includes(a));
    acked.forEach((a) => a.done());
    this.follow(m.playing === true, joined);
  }

  /** The session's tempo becomes the project's, which holds whole BPM; the engine asks for the exact one. */
  private adopt(bpm: number) {
    const { store, engine } = this.deps;
    const whole = Math.min(300, Math.max(30, Math.round(bpm)));
    this.agreed = whole;
    if (store.get().bpm !== whole) store.setBpm(whole, false);
    engine.retune();
  }

  private projectChanged(bpm: number) {
    // another project was opened: it takes the session's tempo with the next state, the others keep playing at theirs
    if (this.deps.store.loads !== this.loads) {
      this.loads = this.deps.store.loads;
      this.agreed = bpm;
    }
    if (bpm === this.agreed) return;
    this.agreed = bpm;
    if (this.bpm === null) return;
    // sounds at the new tempo at once, from the beat it is on now
    const now = this.now();
    this.clock.state(this.clock.toBridge(now), this.clock.beatAt(now), bpm);
    this.command({ t: 'tempo', bpm });
    this.deps.engine.retune();
  }

  private follow(playing: boolean, joined: boolean) {
    if (playing === this.playing) return;
    this.playing = playing;
    // joining a session that plays does not start Groove: that is a tap on Play, which then falls in with the bar
    if (joined || !this.startStop) return;
    const { engine } = this.deps;
    if (!playing) { if (engine.isPlaying) engine.stop(); return; }
    if (!engine.isPlaying) void engine.play().then(() => { if (this.startStop && !this.playing && engine.isPlaying) engine.stop(); });
  }

  private save() {
    try { this.storage?.setItem(KEY, JSON.stringify({ on: this.saysOn, startStop: this.startStop, shift: this.shift })); } catch { /* ignore */ }
  }

  private changed() { this.onChange?.(); }
}
