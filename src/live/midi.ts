import { used } from '../analytics';
import { parseMessage, routeMidi } from './input';
import { bindingFor, ClockFollower, learn, PULSES_PER_STEP, resolveCC, unbind, type MidiMap } from './midimap';
import type { Engine } from '../engine/engine';
import type { Store } from '../store/store';
import type { Performer } from './perform';

/** Internal: Groove keeps its own tempo. Send: Groove is the clock for other gear. Follow: other gear is the clock. */
export type SyncMode = 'internal' | 'send' | 'follow';

const KEY = 'groove.midi';

interface Saved { map: MidiMap; sync: SyncMode; output: string | null }

function load(storage: Storage | null): Saved {
  const none: Saved = { map: [], sync: 'internal', output: null };
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null') as Saved | null;
    if (!v) return none;
    return {
      map: Array.isArray(v.map) ? v.map.filter((b) => typeof b.cc === 'number' && typeof b.channel === 'number' && typeof b.target === 'string') : [],
      sync: v.sync === 'send' || v.sync === 'follow' ? v.sync : 'internal',
      output: typeof v.output === 'string' ? v.output : null,
    };
  } catch {
    return none;
  }
}

export interface MidiDeps {
  store: Store;
  engine: Pick<Engine, 'isPlaying' | 'play' | 'stop' | 'setPerf' | 'ensureBuilt' | 'perfMode' | 'audioToPerf' | 'onStep' | 'onStopped'>;
  performer: Pick<Performer, 'down' | 'up'>;
  /** track chosen on Live → Play (notes go there) */
  playTarget: () => number;
  /** track selected on the Sound page ("selected track" knobs) */
  selTrack: () => number;
  storage?: Storage | null;
}

/**
 * Web MIDI: notes in (as before), controller knobs mapped by MIDI learn, and clock in or out.
 * Mapping and sync choice are remembered for this browser, not stored in the project.
 */
export class Midi {
  state: 'off' | 'on' | 'denied' = 'off';
  inputs: string[] = [];
  outputs: { id: string; name: string }[] = [];
  map: MidiMap;
  sync: SyncMode;
  output: string | null;
  /** target waiting for a knob to be moved */
  learning: string | null = null;
  /** last moved knob, for the screen */
  lastCC = '';
  /** Ports that bring back what goes into Live, by name: Groove Link's own, which Groove does not listen to. */
  echo: (name: string) => boolean = (name) => name === 'Groove';
  onChange: (() => void) | null = null;

  private access: MIDIAccess | null = null;
  private follower = new ClockFollower();
  private xy = { x: 1, y: 0 };
  private storage: Storage | null;

  constructor(private deps: MidiDeps) {
    let st: Storage | null = deps.storage ?? null;
    if (deps.storage === undefined) { try { st = localStorage; } catch { st = null; } }
    this.storage = st;
    const saved = load(st);
    this.map = saved.map;
    this.sync = saved.sync;
    this.output = saved.output;
    deps.engine.onStep = (time, stepSec, g) => this.clockOut(time, stepSec, g);
    deps.engine.onStopped = () => { if (this.sync === 'send') this.send([0xfc]); };
  }

  static get supported() {
    return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  }

  async connect() {
    try {
      const access = await (navigator as Navigator & { requestMIDIAccess(): Promise<MIDIAccess> }).requestMIDIAccess();
      used('live', 'midi');
      this.access = access;
      const attach = () => {
        const ins = [...access.inputs.values()];
        this.inputs = ins.map((i) => i.name ?? 'MIDI').filter((n) => !this.echo(n));
        this.outputs = [...access.outputs.values()].map((o) => ({ id: o.id, name: o.name ?? 'MIDI' }));
        for (const input of ins) input.onmidimessage = (ev) => { if (ev.data && !this.echo(input.name ?? '')) this.handle(ev.data, ev.timeStamp); };
        this.changed();
      };
      attach();
      access.onstatechange = attach;
      this.state = 'on';
    } catch {
      this.state = 'denied';
    }
    this.changed();
  }

  /** One incoming message; `ms` is its time on the performance.now() clock. */
  handle(data: ArrayLike<number>, ms = performance.now()) {
    const msg = parseMessage(data);
    if (!msg) return;
    const { store, engine } = this.deps;
    switch (msg.type) {
      case 'note': {
        const id = `midi:${msg.channel}:${msg.note}`;
        if (!msg.on) { this.deps.performer.up(id); return; }
        const r = routeMidi(store.get(), this.deps.playTarget(), msg);
        if (r) this.deps.performer.down(id, r.track, r.notes, Math.max(0.05, msg.vel));
        return;
      }
      case 'cc': {
        this.lastCC = `CC ${msg.cc} · ch ${msg.channel}`;
        if (this.learning) {
          this.map = learn(this.map, msg.channel, msg.cc, this.learning);
          this.learning = null;
          this.save();
          this.changed();
          return;
        }
        const b = bindingFor(this.map, msg.channel, msg.cc);
        if (b) this.apply(b.target, msg.value);
        return;
      }
      case 'clock': {
        if (this.sync !== 'follow') return;
        const bpm = this.follower.pulse(ms);
        if (bpm !== null && bpm !== store.get().bpm) store.setBpm(bpm, false);
        return;
      }
      case 'start':
      case 'continue':
        if (this.sync !== 'follow') return;
        this.follower.reset();
        if (!engine.isPlaying) void engine.play();
        return;
      case 'stop':
        if (this.sync === 'follow' && engine.isPlaying) engine.stop();
        return;
    }
  }

  private apply(target: string, value: number) {
    const { store, engine } = this.deps;
    const a = resolveCC(store.get(), this.deps.selTrack(), target, value);
    if (!a) return;
    switch (a.kind) {
      case 'xy':
        this.xy[a.axis] = a.v;
        void engine.ensureBuilt().then(() => engine.setPerf(engine.perfMode, this.xy.x, this.xy.y)).catch(() => {});
        return;
      case 'master': store.setMaster(a.db); return;
      case 'mix': store.setMix(a.track, a.key, a.v); return;
      case 'param': store.setParam(a.track, a.key, a.v); return;
    }
  }

  startLearn(target: string) { this.learning = this.learning === target ? null : target; this.changed(); }
  /** Puts back a map saved before `forget` (Undo). */
  restoreMap(map: MidiMap) { this.map = map; this.save(); this.changed(); }
  forget(target: string) { this.map = unbind(this.map, target); this.save(); this.changed(); }

  setSync(mode: SyncMode) {
    if (this.sync === 'send' && mode !== 'send') this.send([0xfc]);
    this.sync = mode;
    this.follower.reset();
    this.save();
    this.changed();
  }

  setOutput(id: string | null) { this.output = id; this.save(); this.changed(); }

  /** Clock out: start on the first step, then six pulses per 16th, stamped with the time they are heard. */
  private clockOut(time: number, stepSec: number, g: number) {
    if (this.sync !== 'send' || !this.port()) return;
    const at = this.deps.engine.audioToPerf(time);
    if (g === 0) this.send([0xfa], at);
    for (let i = 0; i < PULSES_PER_STEP; i++) this.send([0xf8], at + (i * stepSec * 1000) / PULSES_PER_STEP);
  }

  private port(): MIDIOutput | null {
    if (!this.access) return null;
    if (this.output) return this.access.outputs.get(this.output) ?? null;
    return [...this.access.outputs.values()][0] ?? null;
  }

  private send(bytes: number[], at?: number) {
    try { this.port()?.send(bytes, at); } catch { /* a port that went away */ }
  }

  private save() {
    try { this.storage?.setItem(KEY, JSON.stringify({ map: this.map, sync: this.sync, output: this.output })); } catch { /* ignore */ }
  }

  private changed() { this.onChange?.(); }
}
