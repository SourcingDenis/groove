import * as Tone from 'tone';
import { delaySeconds, FILTER_TYPES } from '../devices';
import { bandsOf, hasGain, isDynamic, nativeQ, soloStage, stagesOf, type EqBand } from '../eq';
import { HEAT_RANGE, HEATS, heatGain, heatMakeup, heatTable, WARMTHS, type Heat, thumpHz } from '../heat';
import { crushCurve, softenCurve } from '../mixer';
import type { Device } from '../model';
import { curveOf, LANES } from '../shaper';
import { SPACE_KEYS, SPACE_NODE } from '../space';
import { SQUEEZE_KEYS } from '../squeeze';
import { barrier } from './barrier';
import { SHAPER_KEYS } from './shaperbox';
import workletUrl from './effects.worklet.ts?worker&url';
import { WATCH_KEYS, WATCH_KINDS } from './bandwatch';
import { spaceFor } from './room';
import { sideOf } from './strip';

/** One effect in the audio graph. Bypass is a cross-fade, so switching it never clicks and the effect keeps running. */
export interface BuiltDevice {
  input: Tone.ToneAudioNode;
  output: Tone.ToneAudioNode;
  apply(params: Record<string, number>, at?: number): void;
  setOn(on: boolean): void;
  dispose(): void;
  /** what an LFO can move here: a filter's detune, in cents */
  detune?: Tone.Signal<'cents'>;
  /** resolves once a convolution reverb has built its impulse response */
  ready?: Promise<unknown>;
  /** an equalizer whose bands move */
  bands?: MovingBands;
  /** a compressor: what it heard and took away since the last look, dB */
  squeeze?: { read(): [number, number][]; rest(): void };
  /** a Shaper: its curves and its clock */
  shaper?: Shaping;
  /** a compressor: another track decides (the end of its effects), or null for its own sound */
  follow?(node: Tone.ToneAudioNode | null): void;
}

export interface MovingBands {
  /** a kick (or a beat) at `time`: `points` is the volume it draws, 1 at rest */
  dip(time: number, points: { time: number; gain: number }[]): void;
  /** what each moving band hears and adds now, dB; `level` is null for one that follows the kick */
  read(): { n: number; level: number | null; gain: number }[];
  /** nobody looks any more */
  rest(): void;
  /** only what band `n` works on is heard; 0: everything again */
  listen(n: number): void;
}

export interface Shaping {
  curves(d: Device): void;
  /** the song is at `at` (in 16ths) at `time`, and goes on for `steps` of `step` seconds */
  clock(time: number, at: number, steps: number, step: number): void;
  /** the song stopped: the sound goes by untouched */
  halt(time: number): void;
  /** where the curves were and how loud it came out, since the last look; null: the song stands */
  read(): ([number, number] | null)[];
  rest(): void;
}

const RAMP = 0.02;

interface Core {
  /** where the wet path starts and ends */
  head: Tone.ToneAudioNode;
  tail: Tone.ToneAudioNode;
  apply(p: Record<string, number>, at?: number): void;
  nodes: Tone.ToneAudioNode[];
  ready?: Promise<unknown>;
  /** stops what would still happen later */
  stop?(): void;
  detune?: Tone.Signal<'cents'>;
  bands?: MovingBands;
  /** a compressor: what it heard and took away since the last look, dB */
  squeeze?: { read(): [number, number][]; rest(): void };
  /** a Shaper: its curves and its clock */
  shaper?: Shaping;
  /** a compressor: another track decides (the end of its effects), or null for its own sound */
  follow?(node: Tone.ToneAudioNode | null): void;
}

/** Curves reach this far past full scale: inside a chain a signal may be louder than what comes out. */
const HEAD = 4;

/** Room, hall and plate as loud as the classic reverb at the same Mix (measured on a chord). */
const SPACE_LEVEL = [0.42, 0.36, 0.67];

/** Both sides folded into one. */
function oneChannel(gain: number) {
  const g = new Tone.Gain(gain);
  g.channelCount = 1;
  g.channelCountMode = 'explicit';
  return g;
}

/** The sound driven into one of the curves of heat.ts. The shaper's oversampling delays it a little: `level` goes through the same. */
function heatStage() {
  const into = new Tone.Gain(1 / HEAT_RANGE);
  const shaper = new Tone.WaveShaper();
  shaper.oversample = '4x';
  // an uneven curve pushes the whole wave to one side: that is taken out again
  const centre = new Tone.Filter({ frequency: 8, type: 'highpass', Q: 0.5 });
  const back = new Tone.Gain(1);
  into.chain(shaper, centre, back);
  let used: Heat | null = null;
  let last = '';
  return {
    into, back, nodes: [into, shaper, centre, back] as Tone.ToneAudioNode[],
    set(h: Heat, db: number, level: number, auto: boolean, at?: number) {
      if (used !== h) shaper.curve = heatTable(h);
      used = h;
      const now = `${h.id}:${db}:${level}:${auto}`;
      if (now === last) return;
      last = now;
      into.gain.rampTo(Tone.dbToGain(db) / HEAT_RANGE, RAMP, at);
      back.gain.rampTo(Tone.dbToGain(level) * (auto ? heatMakeup(h, db) : 1), RAMP, at);
    },
  };
}
/** A straight line through the same oversampling, so that the dry sound arrives together with the driven one. */
function straight() {
  const into = new Tone.Gain(1 / HEAT_RANGE);
  const line = new Tone.WaveShaper(Float32Array.of(-HEAT_RANGE, 0, HEAT_RANGE));
  line.oversample = '4x';
  into.connect(line);
  return { into, line, nodes: [into, line] as Tone.ToneAudioNode[] };
}

/**
 * EQ Eight. Only the bands that are on have filters. A knob moves them in place; another lineup (a band switched,
 * another shape) is built beside the old one and faded in, because a filter that changes its kind clicks.
 */
function eqEight(): Core {
  const head = new Tone.Gain(1);
  const level = new Tone.Gain(1);
  const all = new Tone.Gain(1);
  const tail = new Tone.Gain(1);
  level.chain(all, tail);
  const { context } = head;
  const offline = context instanceof Tone.OfflineContext;
  interface Row { key: string; filters: Tone.BiquadFilter[]; set: string[]; gate: Tone.Gain; /** the filter of each band that has a gain */ gains: Map<number, Tone.BiquadFilter>; timer?: number }
  const rows = new Map<string, Row>();
  let now: Row | null = null;

  // --- bands that move by themselves: decibels added to the gain of the filter, from the ear on the audio thread or from the kick ---
  interface Mover { sum: Tone.Gain; kick?: Tone.Signal<'number'>; ear?: AudioWorkletNode; sent: Map<string, number>; heard: number[] }
  const movers = new Map<number, Mover>();
  let last: EqBand[] = [];
  let loaded = false, gone = false, looking = false;
  let loading: Promise<void> | undefined;
  const load = () => (loading ??= context.addAudioWorkletModule(workletUrl).then(() => {
    loaded = true;
    if (!gone) follow(last);
  }).catch((e: unknown) => console.warn('A moving EQ band needs a newer browser: it stays still', e)));
  /** Sets up what every band follows. */
  const follow = (bands: EqBand[], at?: number) => {
    last = bands;
    for (const b of bands) {
      const moves = isDynamic(b);
      let m = movers.get(b.n);
      if (!moves && !m) continue;
      if (!m) {
        m = { sum: new Tone.Gain({ context, gain: 1 }), sent: new Map(), heard: [-120, 0] };
        movers.set(b.n, m);
        for (const row of rows.values()) { const f = row.gains.get(b.n); if (f) m.sum.connect(f.gain); }
      }
      if (moves && b.kick && !m.kick) m.kick = new Tone.Signal({ context, value: 0, units: 'number' }).connect(m.sum);
      if (moves && !b.kick && !m.ear) {
        if (!loaded) { void load(); continue; }
        m.ear = context.createAudioWorkletNode('groove-watch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        const { heard } = m;
        m.ear.port.onmessage = (e: MessageEvent<number[]>) => { [heard[0], heard[1]] = e.data; };
        if (looking) m.ear.port.postMessage('look');
        Tone.connect(head, m.ear);
        Tone.connect(m.ear, m.sum);
      }
      if (!m.ear) continue;
      const p = { freq: b.freq, q: b.q, kind: Math.max(0, (WATCH_KINDS as readonly string[]).indexOf(b.type)), thr: b.thr, range: moves && !b.kick ? b.dyn : 0 };
      for (const k of WATCH_KEYS) {
        if (m.sent.get(k) === p[k]) continue;
        m.sent.set(k, p[k]);
        m.ear.parameters.get(k)!.setValueAtTime(p[k], at ?? context.currentTime);
      }
    }
  };

  // --- one band alone ---
  let solo: { filter: Tone.BiquadFilter; gate: Tone.Gain } | null = null;
  let alone = 0;
  const listen = (n: number) => {
    if (n === alone && !n) return;
    const s = last[n - 1] && soloStage(last[n - 1]);
    if (s) {
      if (!solo) {
        solo = { filter: new Tone.BiquadFilter({ context, type: s.type }), gate: new Tone.Gain({ context, gain: 0 }) };
        head.chain(solo.filter, solo.gate, tail);
      }
      if (solo.filter.type !== s.type) solo.filter.type = s.type;
      if (n !== alone || solo.filter.frequency.value !== s.freq) solo.filter.frequency.rampTo(s.freq, RAMP);
      solo.filter.Q.value = nativeQ(s);
    }
    if (n === alone) return;
    alone = n;
    solo?.gate.gain.rampTo(n ? 1 : 0, RAMP);
    all.gain.rampTo(n ? 0 : 1, RAMP);
  };

  const drop = (r: Row) => {
    rows.delete(r.key);
    for (const [n, f] of r.gains) if (movers.has(n)) movers.get(n)!.sum.disconnect(f.gain);
    [...r.filters, r.gate].forEach((n) => n.dispose());
  };
  return {
    head, tail, nodes: [head, level, all, tail],
    // an export cannot wait in the middle: a curve may set a band moving at any bar
    ready: offline ? load() : undefined,
    bands: {
      dip: (time, points) => {
        for (const b of last) {
          const g = isDynamic(b) && b.kick ? movers.get(b.n)?.kick : undefined;
          if (!g) continue;
          g.cancelAndHoldAtTime(time);
          for (const q of points) g.linearRampToValueAtTime(b.dyn * (1 - q.gain), q.time);
        }
      },
      read: () => {
        if (!looking) { looking = true; movers.forEach((m) => m.ear?.port.postMessage('look')); }
        return last.filter(isDynamic).map((b) => {
          const m = movers.get(b.n);
          return b.kick ? { n: b.n, level: null, gain: m?.kick?.value ?? 0 } : { n: b.n, level: m?.heard[0] ?? -120, gain: m?.heard[1] ?? 0 };
        });
      },
      rest: () => { looking = false; movers.forEach((m) => m.ear?.port.postMessage('rest')); listen(0); },
      listen,
    },
    apply: (p, at) => {
      const every = bandsOf(p);
      const bands = every.filter((b) => b.on);
      const stages = bands.flatMap(stagesOf);
      const key = bands.map((b) => `${b.n}${b.type}`).join();
      const sets = stages.map((s) => `${s.freq}:${s.gain}:${s.q}`);
      const old = now;
      let row = rows.get(key);
      if (row) {
        const { filters, set } = row;
        stages.forEach((s, i) => {
          if (set[i] === sets[i]) return;
          set[i] = sets[i];
          filters[i].frequency.rampTo(s.freq, RAMP, at);
          // decibels cross zero: only a straight line can
          filters[i].gain.linearRampTo(s.gain, RAMP, at);
          filters[i].Q.linearRampTo(nativeQ(s), RAMP, at);
        });
      } else {
        const filters = stages.map((s) => new Tone.BiquadFilter({ context, type: s.type, frequency: s.freq, Q: nativeQ(s), gain: s.gain }));
        row = { key, filters, set: sets, gate: new Tone.Gain({ context, gain: old ? 0 : 1 }), gains: new Map() };
        const from = bands.flatMap((b) => stagesOf(b).map(() => b));
        from.forEach((b, i) => {
          if (!hasGain(b.type)) return;
          row!.gains.set(b.n, filters[i]);
          movers.get(b.n)?.sum.connect(filters[i].gain);
        });
        head.chain(...filters, row.gate, level);
        rows.set(key, row);
      }
      if (old && old !== row) {
        if (row.timer !== undefined) context.clearTimeout(row.timer);
        row.timer = undefined;
        row.gate.gain.linearRampTo(1, RAMP, at);
        old.gate.gain.linearRampTo(0, RAMP, at);
        // an export plans the whole song before it renders any of it: nothing is freed until it ends
        if (!offline) old.timer = context.setTimeout(() => drop(old), (at === undefined ? 0 : Math.max(0, at - context.currentTime)) + 0.3);
      }
      now = row;
      level.gain.rampTo(Tone.dbToGain(p.out), RAMP, at);
      follow(every, at);
    },
    stop: () => {
      gone = true;
      for (const r of [...rows.values()]) {
        if (r.timer !== undefined) head.context.clearTimeout(r.timer);
        drop(r);
      }
      for (const m of movers.values()) {
        if (m.ear) { m.ear.port.postMessage('end'); Tone.disconnect(head, m.ear); m.ear.disconnect(); }
        m.kick?.dispose();
        m.sum.dispose();
      }
      solo?.filter.dispose();
      solo?.gate.dispose();
    },
  };
}

/** Space: the reverb of spacetank.ts on the audio thread. Until its code has arrived there, only the dry sound is heard. */
function bigSpace(first: Record<string, number>): Core {
  const head = new Tone.Gain({ gain: 1 });
  // both sides always, or a mono sound would come without its right half
  const both = new Tone.Gain(1);
  both.channelCount = 2;
  both.channelCountMode = 'explicit';
  const back = new Tone.Gain(1);
  const mixer = new Tone.CrossFade(0);
  head.connect(mixer.a);
  head.connect(both);
  back.connect(mixer.b);
  const context = head.context;
  let node: AudioWorkletNode | null = null;
  let gone = false;
  let now = first;
  const sent = new Map<string, number>();
  const send = (p: Record<string, number>, at?: number) => {
    now = p;
    if (!node) return;
    for (const k of SPACE_KEYS) {
      if (sent.get(k) === p[k]) continue;
      sent.set(k, p[k]);
      node.parameters.get(k)!.setValueAtTime(p[k], at ?? context.currentTime);
    }
    mixer.fade.rampTo(p.mix, RAMP, at);
  };
  const ready = context.addAudioWorkletModule(workletUrl).then(() => {
    if (gone) return;
    node = context.createAudioWorkletNode(SPACE_NODE, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', parameterData: Object.fromEntries(SPACE_KEYS.map((k) => [k, now[k]])) });
    for (const k of SPACE_KEYS) sent.set(k, now[k]);
    Tone.connect(both, node);
    Tone.connect(node, back);
    send(now);
  }).catch((e: unknown) => console.warn('Space needs a newer browser: only the dry sound is heard', e));
  return {
    head, tail: mixer, nodes: [head, both, back, mixer], ready, apply: send,
    stop: () => {
      gone = true;
      node?.port.postMessage('end');
      if (node) { Tone.disconnect(both, node); node.disconnect(); }
    },
  };
}

/** The classic one is the browser's own, as in every project so far; the clean one is squeezer.ts on the audio thread. Each is built when it is first wanted. */
function compressor(): Core {
  const head = new Tone.Gain(1);
  const tail = new Tone.Gain(1);
  const { context } = head;
  const offline = context instanceof Tone.OfflineContext;
  let old: { fx: Tone.Compressor; makeup: Tone.Gain; gate: Tone.Gain } | null = null;
  let clean: { node: AudioWorkletNode; gate: Tone.Gain } | null = null;
  // both sides always, or a mono sound would come without its right half
  const wide = () => { const g = new Tone.Gain({ context, gain: 1 }); g.channelCount = 2; g.channelCountMode = 'explicit'; return g; };
  const into = wide(), side = wide();
  // two compressors may listen to each other: a loop without a delay in it would be silenced by the browser
  const loop = barrier();
  head.connect(into);
  side.connect(loop);
  let source: Tone.ToneAudioNode | null = null;
  let last: Record<string, number> = {};
  let loaded = false, failed = false, gone = false, looking = false, started = false;
  let loading: Promise<void> | undefined;
  /** the sound untouched, while the code of the clean one is on its way */
  let pass: Tone.Gain | null = null;
  let news: [number, number][] = [];
  const sent = new Map<string, number>();
  const load = () => (loading ??= context.addAudioWorkletModule(workletUrl).then(() => {
    loaded = true;
    if (!gone && last.type >= 0.5) apply(last);
  }).catch((e: unknown) => {
    console.warn('The clean compressor needs a newer browser: the classic one works instead', e);
    failed = true;
    if (!gone && last.type >= 0.5) apply(last);
  }));
  const classic = (p: Record<string, number>, on: boolean, at?: number) => {
    if (!old) {
      if (!on) return;
      old = { fx: new Tone.Compressor({ context }), makeup: new Tone.Gain({ context, gain: 1 }), gate: new Tone.Gain({ context, gain: started ? 0 : 1 }) };
      head.chain(old.fx, old.makeup, old.gate, tail);
    }
    // the library refuses to glide to a full 0
    old.fx.threshold.rampTo(Math.min(-0.01, p.threshold), RAMP, at);
    old.fx.ratio.value = p.ratio;
    old.fx.attack.value = p.attack / 1000;
    old.fx.release.value = p.release / 1000;
    old.makeup.gain.rampTo(Tone.dbToGain(p.makeup), RAMP, at);
    old.gate.gain.rampTo(on ? 1 : 0, RAMP, at);
  };
  const send = (k: string, v: number, at?: number) => {
    if (!clean || sent.get(k) === v) return;
    sent.set(k, v);
    clean.node.parameters.get(k)!.setValueAtTime(v, at ?? context.currentTime);
  };
  const apply = (p: Record<string, number>, at?: number) => {
    last = p;
    const on = p.type >= 0.5;
    if (on && !loaded && !failed) {
      if (!started) { pass = new Tone.Gain({ context, gain: 1 }); head.chain(pass, tail); started = true; }
      void load();
      return;
    }
    pass?.gain.rampTo(0, RAMP, at);
    classic(p, !on || failed, at);
    if (on && !clean && loaded) {
      const node = context.createAudioWorkletNode('groove-squeeze', { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = (e: MessageEvent<[number, number]>) => { news = [...news.slice(-30), e.data]; };
      if (looking) node.port.postMessage('look');
      clean = { node, gate: new Tone.Gain({ context, gain: started ? 0 : 1 }) };
      Tone.connect(into, node);
      Tone.connect(loop, node, 0, 1);
      Tone.connect(node, clean.gate);
      clean.gate.connect(tail);
    }
    if (clean) {
      for (const k of SQUEEZE_KEYS) send(k, p[k], at);
      send('ext', source ? 1 : 0);
      clean.gate.gain.rampTo(on ? 1 : 0, RAMP, at);
    }
    started = true;
  };
  return {
    head, tail, nodes: [head, tail, into, side, loop], apply,
    get ready() { return offline ? load() : loading; },
    follow: (node) => {
      if (node === source) return;
      if (source && !source.disposed) source.disconnect(side);
      source = node;
      source?.connect(side);
      send('ext', node ? 1 : 0);
    },
    squeeze: {
      read: () => {
        if (!looking) { looking = true; clean?.node.port.postMessage('look'); }
        const out = news;
        news = [];
        return out;
      },
      rest: () => { looking = false; news = []; clean?.node.port.postMessage('rest'); },
    },
    stop: () => {
      gone = true;
      if (source && !source.disposed) source.disconnect(side);
      source = null;
      if (clean) { clean.node.port.postMessage('end'); Tone.disconnect(into, clean.node); Tone.disconnect(loop, clean.node); clean.node.disconnect(); clean.gate.dispose(); }
      pass?.dispose();
      old?.fx.dispose(); old?.makeup.dispose(); old?.gate.dispose();
    },
  };
}

/** Shaper: shaperbox.ts on the audio thread. Until its code is there, or in a browser without worklets, the sound goes by. */
function shaper(d: Device): Core {
  const head = new Tone.Gain(1);
  const tail = new Tone.Gain(1);
  const pass = new Tone.Gain(1);
  const into = new Tone.Gain(1);
  into.channelCount = 2;
  into.channelCountMode = 'explicit';
  head.chain(pass, tail);
  head.connect(into);
  const { context } = head;
  let node: AudioWorkletNode | null = null;
  let gone = false, looking = false;
  let last: Record<string, number> = d.params;
  let drawn = d.curves;
  let news: ([number, number] | null)[] = [];
  const sent = new Map<string, number>();
  const all = (x: Pick<Device, 'curves'>) => LANES.map((l) => curveOf(x, l.id));
  const send = (k: string, v: number, at?: number) => {
    if (!node || sent.get(k) === v) return;
    sent.set(k, v);
    node.parameters.get(k)!.setValueAtTime(v, at ?? context.currentTime);
  };
  const apply = (p: Record<string, number>, at?: number) => {
    last = p;
    for (const k of SHAPER_KEYS) if (k in p) send(k, p[k], at);
  };
  const ready = context.addAudioWorkletModule(workletUrl).then(() => {
    if (gone) return;
    node = context.createAudioWorkletNode('groove-shaper', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { curves: all({ curves: drawn }) } });
    node.port.onmessage = (e: MessageEvent<[number, number] | null>) => { news = [...news.slice(-60), e.data]; };
    if (looking) node.port.postMessage('look');
    apply(last);
    Tone.connect(into, node);
    Tone.connect(node, tail);
    head.disconnect(pass);
  }).catch((e: unknown) => console.warn('Shaper needs a newer browser: the sound goes by unchanged', e));
  return {
    head, tail, nodes: [head, tail, pass, into], apply, ready,
    shaper: {
      curves: (x) => {
        if (x.curves === drawn) return;
        drawn = x.curves;
        node?.port.postMessage(all(x));
      },
      clock: (time, at, steps, step) => {
        if (!node) return;
        const place = node.parameters.get('at')!;
        const from = at % 64;
        place.cancelScheduledValues(time);
        place.setValueAtTime(from, time);
        place.linearRampToValueAtTime(from + steps, time + steps * step);
        send('step', step, time);
        send('run', 1, time);
      },
      halt: (time) => {
        if (!node) return;
        for (const k of ['run', 'at']) node.parameters.get(k)!.cancelScheduledValues(time);
        sent.delete('run');
        send('run', 0, time);
      },
      read: () => {
        if (!looking) { looking = true; node?.port.postMessage('look'); }
        const out = news;
        news = [];
        return out;
      },
      rest: () => { looking = false; news = []; node?.port.postMessage('rest'); },
    },
    stop: () => {
      gone = true;
      if (node) { node.port.postMessage('end'); Tone.disconnect(into, node); node.disconnect(); }
    },
  };
}

function core(d: Device): Core {
  switch (d.kind) {
    case 'eq8': return eqEight();
    case 'space': return bigSpace(d.params);
    case 'eq': {
      const fx = new Tone.EQ3();
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.low.rampTo(p.low, RAMP, at);
          fx.mid.rampTo(p.mid, RAMP, at);
          fx.high.rampTo(p.high, RAMP, at);
          fx.lowFrequency.value = p.lowFreq;
          fx.highFrequency.value = p.highFreq;
        },
      };
    }
    case 'comp': return compressor();
    case 'shaper': return shaper(d);
    case 'filter': {
      const fx = new Tone.Filter(2000, 'lowpass');
      return {
        head: fx, tail: fx, nodes: [fx], detune: fx.detune,
        apply: (p, at) => {
          fx.type = FILTER_TYPES[Math.round(p.type)] ?? 'lowpass';
          fx.frequency.rampTo(p.cutoff, RAMP, at);
          fx.Q.rampTo(p.q, RAMP, at);
        },
      };
    }
    case 'sat': {
      const head = new Tone.Gain(1);
      const fx = new Tone.Distortion({ distortion: 0.4, oversample: '2x', wet: 1 });
      const out = new Tone.Gain(1);
      head.connect(fx);
      fx.connect(out);
      const nodes: Tone.ToneAudioNode[] = [head, fx, out];
      // the other characters are built when one is first chosen
      let warm: { stage: ReturnType<typeof heatStage>; dry: ReturnType<typeof straight>; wet: Tone.Gain; plain: Tone.Gain } | null = null;
      let on = false;
      const swap = (to: boolean) => {
        if (to === on) return;
        on = to;
        if (!warm) {
          warm = { stage: heatStage(), dry: straight(), wet: new Tone.Gain(1), plain: new Tone.Gain(0) };
          warm.stage.back.chain(warm.wet, out);
          warm.dry.line.chain(warm.plain, out);
          nodes.push(...warm.stage.nodes, ...warm.dry.nodes, warm.wet, warm.plain);
        }
        if (to) { head.disconnect(fx); head.connect(warm.stage.into); head.connect(warm.dry.into); }
        else { head.disconnect(warm.stage.into); head.disconnect(warm.dry.into); head.connect(fx); }
      };
      return {
        head, tail: out, nodes,
        apply: (p, at) => {
          const type = Math.round(p.type ?? 0);
          swap(type > 0);
          if (type > 0) {
            warm!.stage.set(WARMTHS[type - 1] ?? WARMTHS[0], heatGain(p.drive, false, 24), 0, true, at);
            warm!.wet.gain.rampTo(p.mix, RAMP, at);
            warm!.plain.gain.rampTo(1 - p.mix, RAMP, at);
          } else fx.distortion = p.drive;
          fx.wet.rampTo(p.mix, RAMP, at);
          out.gain.rampTo(Tone.dbToGain(p.out), RAMP, at);
        },
      };
    }
    case 'heat': {
      const head = new Tone.Gain(1);
      const tail = new Tone.Gain(1);
      const cut = new Tone.Filter({ frequency: 20, type: 'highpass', Q: 0.7 });
      const stage = heatStage();
      const body = [new Tone.Filter({ type: 'lowshelf' }), new Tone.Filter({ type: 'peaking', Q: 0.7 }), new Tone.Filter({ type: 'highshelf' })];
      // the tilt: one side up as the other goes down
      const dark = new Tone.Filter({ frequency: 700, type: 'lowshelf' });
      const light = new Tone.Filter({ frequency: 700, type: 'highshelf' });
      const top = new Tone.Filter({ frequency: 18000, type: 'lowpass', Q: 0.7 });
      // at 0 dB it changes nothing at all
      const thump = new Tone.Filter({ frequency: 50, type: 'peaking', Q: 1.1, gain: 0 });
      const gentle = new Tone.Gain(1);
      const wet = new Tone.Gain(1);
      const dry = straight();
      const plain = new Tone.Gain(0);
      head.chain(cut, stage.into);
      stage.back.chain(...body, dark, light, thump, top, gentle, wet, tail);
      head.connect(dry.into);
      dry.line.chain(plain, tail);
      const nodes: Tone.ToneAudioNode[] = [head, tail, cut, ...stage.nodes, ...body, dark, light, thump, top, gentle, wet, ...dry.nodes, plain];
      // the steep cut stands beside the gentle one, built when it is first wanted: three filters that are level up to the edge (36 dB an octave)
      let steep: { filters: Tone.BiquadFilter[]; gate: Tone.Gain } | null = null;
      const cutTop = (hz: number, on: boolean, at?: number) => {
        if (on && !steep) {
          // the Q of a low-pass is in dB here
          steep = { filters: [0.518, 0.707, 1.932].map((q) => new Tone.BiquadFilter({ type: 'lowpass', frequency: hz, Q: 20 * Math.log10(q) })), gate: new Tone.Gain(0) };
          thump.chain(...steep.filters, steep.gate, wet);
          nodes.push(...steep.filters, steep.gate);
        }
        top.frequency.rampTo(hz, RAMP, at);
        steep?.filters.forEach((f) => f.frequency.rampTo(hz, RAMP, at));
        steep?.gate.gain.rampTo(on ? 1 : 0, RAMP, at);
        gentle.gain.rampTo(on ? 0 : 1, RAMP, at);
      };
      return {
        head, tail, nodes,
        apply: (p, at) => {
          const h = HEATS[Math.round(p.style)] ?? HEATS[0];
          cut.frequency.rampTo(p.lowcut, RAMP, at);
          stage.set(h, heatGain(p.drive, Math.round(p.push) === 1), p.out, Math.round(p.auto) === 1, at);
          [h.low, h.mid, h.high].forEach(([hz, db], i) => { body[i].frequency.value = hz; body[i].gain.rampTo(db * p.drive, RAMP, at); });
          dark.gain.rampTo(-7 * p.tone, RAMP, at);
          light.gain.rampTo(7 * p.tone, RAMP, at);
          thump.frequency.rampTo(thumpHz(p.lowcut), RAMP, at);
          thump.gain.rampTo(p.thump >= 0.5 ? 7 : 0, RAMP, at);
          cutTop(p.highcut, p.steep >= 0.5, at);
          wet.gain.rampTo(p.mix, RAMP, at);
          plain.gain.rampTo(1 - p.mix, RAMP, at);
        },
      };
    }
    case 'delay': {
      // dry + a feedback loop with a low-pass and a high-pass in it: each repeat is darker and thinner than the last
      const head = new Tone.Gain(1);
      const tail = new Tone.Gain(1);
      const dry = new Tone.Gain(0.65);
      const delay = new Tone.Delay({ delayTime: 0.375, maxDelay: 6 });
      const lp = new Tone.Filter({ frequency: 18000, type: 'lowpass', Q: 0.5 });
      const hp = new Tone.Filter({ frequency: 20, type: 'highpass', Q: 0.5 });
      const fb = new Tone.Gain(0.4);
      const wet = new Tone.Gain(0.35);
      // a resonant band in the loop: it is applied again on every repeat, so the colour builds up as the echoes go
      const peak = new Tone.Filter({ frequency: 1200, type: 'peaking', Q: 1.5, gain: 0 });
      const sweep = new Tone.LFO({ frequency: 0.2, min: 1200, max: 1200 }).connect(peak.frequency).start();
      head.connect(dry);
      dry.connect(tail);
      head.connect(delay);
      delay.chain(lp, hp, peak, fb);
      fb.connect(delay);
      peak.connect(wet); // tapped after the filters: even the first repeat is already darker and coloured
      wet.connect(tail);
      const nodes: Tone.ToneAudioNode[] = [head, tail, dry, delay, lp, hp, peak, sweep, fb, wet];
      // ping-pong and tape are built when they are first asked for: a plain delay stays the light thing it was
      let cross: { mono: Tone.Gain; left: Tone.Merge; swap: Tone.Merge } | null = null;
      let crossed = false;
      const path = (on: boolean) => {
        if (on === crossed) return;
        crossed = on;
        if (!cross) {
          // everything enters on the left, and each round of the loop changes sides
          const mono = oneChannel(1.25);
          const left = new Tone.Merge(2);
          const split = new Tone.Split(2);
          const swap = new Tone.Merge(2);
          mono.connect(left, 0, 0);
          fb.connect(split);
          split.connect(swap, 0, 1);
          split.connect(swap, 1, 0);
          nodes.push(mono, left, split, swap);
          cross = { mono, left, swap };
        }
        if (on) {
          head.disconnect(delay); fb.disconnect(delay);
          head.connect(cross.mono); cross.left.connect(delay); cross.swap.connect(delay);
        } else {
          head.disconnect(cross.mono); cross.left.disconnect(delay); cross.swap.disconnect(delay);
          head.connect(delay); fb.connect(delay);
        }
      };
      let worn: { curve(x: number): void; wow: Tone.Gain; flutter: Tone.Gain } | null = null;
      const tape = (x: number, at?: number) => {
        if (!worn && x <= 0) return;
        if (!worn) {
          const into = new Tone.Gain(1 / HEAD);
          const shaper = new Tone.WaveShaper();
          const back = new Tone.Gain(HEAD);
          delay.disconnect(lp);
          delay.chain(into, shaper, back, lp);
          // plain gains between the oscillators and the time: they add to it, the note value stays set
          const wow = new Tone.Gain(0);
          const flutter = new Tone.Gain(0);
          const slow = new Tone.Oscillator(0.7, 'sine').connect(wow).start();
          const fast = new Tone.Oscillator(5.3, 'sine').connect(flutter).start();
          wow.connect(delay.delayTime);
          flutter.connect(delay.delayTime);
          nodes.push(into, shaper, back, wow, flutter, slow, fast);
          worn = { wow, flutter, curve: (v) => { shaper.curve = softenCurve(v, HEAD); } };
        }
        worn.curve(x);
        worn.wow.gain.rampTo(0.0022 * x, RAMP, at);
        worn.flutter.gain.rampTo(0.00012 * x, RAMP, at);
      };
      let worth = -1;
      return {
        head, tail, nodes,
        apply: (p, at) => {
          path(Math.round(p.mode ?? 0) === 1);
          if ((p.tape ?? 0) !== worth) { worth = p.tape ?? 0; tape(worth, at); }
          delay.delayTime.value = delaySeconds(p.time, Tone.getTransport().bpm.value);
          fb.gain.rampTo(p.feedback, RAMP, at);
          // the loop gain at the colour is feedback × focus: keep it under 1 or the echoes would run away
          const room = p.feedback > 0 ? 20 * Math.log10(0.95 / p.feedback) : 12;
          peak.gain.rampTo(Math.max(0, Math.min(p.focus, room)), RAMP, at);
          const oct = p.drift ?? 0;
          sweep.min = Math.max(40, p.color / Math.pow(2, oct));
          sweep.max = Math.min(18000, p.color * Math.pow(2, oct));
          lp.frequency.rampTo(p.damp, RAMP, at);
          hp.frequency.rampTo(p.thin, RAMP, at);
          dry.gain.rampTo(1 - p.mix, RAMP, at);
          wet.gain.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'reverb': {
      // dry + a wet path that is shaped like a send EQ: pre-delay, low cut, high damp and one broad band to lift or dip
      const head = new Tone.Gain(1);
      const mixer = new Tone.CrossFade(0.3); // 0 = dry (a), 1 = wet (b): the same equal-power law Tone's own effects use
      const pre = new Tone.Delay({ delayTime: 0.01, maxDelay: 0.5 });
      const hp = new Tone.Filter({ frequency: 20, type: 'highpass', Q: 0.5 });
      const lp = new Tone.Filter({ frequency: 18000, type: 'lowpass', Q: 0.5 });
      const band = new Tone.Filter({ frequency: 1000, type: 'peaking', Q: 0.8, gain: 0 });
      head.connect(mixer.a);
      head.connect(pre);
      hp.chain(lp, band, mixer.b);
      const nodes: Tone.ToneAudioNode[] = [head, mixer, pre, hp, lp, band];
      // the classic noise or a computed space, each built when it is first wanted; the other one's tail rings out
      let classic: Tone.Reverb | null = null;
      let space: Tone.Convolver | null = null;
      let level: Tone.Gain | null = null;
      let from: Tone.ToneAudioNode | null = null;
      const feed = (to: Tone.ToneAudioNode) => {
        if (from === to) return;
        if (from) pre.disconnect(from);
        pre.connect(to);
        from = to;
      };
      let decay = 2.5;
      const noise = () => {
        if (!classic) {
          classic = new Tone.Reverb({ decay: 2.5, preDelay: 0.01, wet: 1 });
          decay = 2.5;
          classic.connect(hp);
          nodes.push(classic);
        }
        feed(classic);
        return classic;
      };
      if (Math.round(d.params.type ?? 0) === 0) noise();
      let shown = '';
      let timer: ReturnType<typeof setTimeout> | undefined;
      const load = (type: number, seconds: number) => {
        const ctx = head.context;
        const sides = spaceFor(type, seconds, ctx.sampleRate);
        const buf = ctx.createBuffer(2, sides[0].length, ctx.sampleRate);
        sides.forEach((x, ch) => buf.copyToChannel(x, ch));
        level!.gain.value = SPACE_LEVEL[type - 1] ?? 1;
        space!.buffer = new Tone.ToneAudioBuffer(buf);
      };
      const place = (type: number, seconds: number) => {
        const key = `${type}|${seconds.toFixed(1)}`;
        const first = !space;
        if (!space) {
          space = new Tone.Convolver({ normalize: true });
          level = new Tone.Gain(1);
          space.chain(level, hp);
          nodes.push(space, level);
        }
        feed(space);
        if (key === shown) return;
        shown = key;
        clearTimeout(timer);
        // a dragged Tail asks for dozens of spaces: only the one it stops at is computed
        if (first || head.context instanceof Tone.OfflineContext) load(type, seconds);
        else timer = setTimeout(() => load(type, seconds), 120);
      };
      return {
        head, tail: mixer, nodes, ready: (classic as Tone.Reverb | null)?.ready, stop: () => clearTimeout(timer),
        apply: (p, at) => {
          const type = Math.round(p.type ?? 0);
          if (type > 0) place(type, p.decay);
          else {
            const fx = noise();
            // a new decay rebuilds the impulse response: only do it when it really changed
            if (Math.abs(p.decay - decay) > 0.04) { decay = p.decay; fx.decay = p.decay; }
          }
          pre.delayTime.rampTo(p.predelay, RAMP, at);
          hp.frequency.rampTo(p.lowcut, RAMP, at);
          lp.frequency.rampTo(p.highcut, RAMP, at);
          band.frequency.rampTo(p.bloom, RAMP, at);
          band.gain.rampTo(p.bloomAmt, RAMP, at);
          mixer.fade.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'chorus': {
      const fx = new Tone.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.5, wet: 0.5 }).start();
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.frequency.value = p.rate;
          fx.depth = p.depth;
          fx.wet.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'crush': {
      // An old sampler without a worklet: the sound is multiplied by a train of pulses, which is what taking samples
      // at a low rate does (foldback and all), and a filter at half that rate joins them up again.
      const head = new Tone.Gain(1);
      const tail = new Tone.Gain(1);
      const dry = new Tone.Gain(0.4);
      const wet = new Tone.Gain(0.6);
      const into = new Tone.Gain(1 / HEAD);
      const steps = new Tone.WaveShaper();
      const back = new Tone.Gain(HEAD);
      const taken = new Tone.Gain(1);
      const lp = new Tone.Filter({ frequency: 4500, type: 'lowpass', Q: 0.5 });
      const ctx = head.context;
      const real = new Float32Array(24).fill(2);
      real[0] = 0;
      const pulses = new Tone.ToneOscillatorNode({ context: ctx, frequency: 9000 });
      pulses.setPeriodicWave(ctx.createPeriodicWave(real, new Float32Array(24), { disableNormalization: true }));
      pulses.connect(taken.gain);
      pulses.start(ctx instanceof Tone.OfflineContext ? 0 : undefined);
      head.connect(dry);
      dry.connect(tail);
      head.chain(into, steps, back, taken, lp, wet, tail);
      let bits = 0;
      return {
        head, tail, nodes: [head, tail, dry, wet, into, steps, back, taken, lp, pulses],
        apply: (p, at) => {
          const b = Math.round(p.bits);
          if (b !== bits) { bits = b; steps.curve = crushCurve(b, HEAD); }
          pulses.frequency.rampTo(p.rate, RAMP, at);
          lp.frequency.rampTo(p.rate / 2, RAMP, at);
          dry.gain.rampTo(1 - p.mix, RAMP, at);
          wet.gain.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'phaser': {
      const fx = new Tone.Phaser({ frequency: 0.2, octaves: 3, stages: 6, Q: 0.7, baseFrequency: 250, wet: 0.5 });
      return {
        head: fx, tail: fx, nodes: [fx],
        apply: (p, at) => {
          fx.frequency.value = p.rate;
          fx.octaves = p.depth;
          fx.baseFrequency = p.base;
          fx.wet.rampTo(p.mix, RAMP, at);
        },
      };
    }
    case 'width': {
      const head = new Tone.Gain(1);
      const tail = new Tone.Gain(1);
      const mid = oneChannel(1);
      head.connect(mid);
      mid.connect(tail);
      const side = sideOf(head, 0.5);
      const own = new Tone.Gain(1);
      side.output.connect(own);
      // a late copy of the middle, added on one side and taken off the other: in mono it is gone
      const late = new Tone.Delay({ delayTime: 0.013, maxDelay: 0.05 });
      const added = new Tone.Gain(0);
      const minus = new Tone.Gain(-1);
      const pair = new Tone.Merge(2);
      mid.chain(late, added);
      added.connect(pair, 0, 0);
      added.connect(minus);
      minus.connect(pair, 0, 1);
      const hp = new Tone.Filter({ frequency: 150, type: 'highpass', Q: 0.7 });
      own.connect(hp);
      pair.connect(hp);
      hp.connect(tail);
      return {
        head, tail, nodes: [head, tail, mid, ...side.nodes, own, late, added, minus, pair, hp],
        apply: (p, at) => {
          own.gain.rampTo(p.width, RAMP, at);
          added.gain.rampTo(p.spread * 0.7, RAMP, at);
          hp.frequency.rampTo(p.mono, RAMP, at);
        },
      };
    }
  }
}

export function buildDevice(d: Device): BuiltDevice {
  const c = core(d);
  const input = new Tone.Gain(1);
  const fade = new Tone.CrossFade(d.on ? 1 : 0); // 0 = dry (a), 1 = effect (b)
  input.connect(fade.a);
  input.connect(c.head);
  c.tail.connect(fade.b);
  const output = barrier();
  fade.connect(output);
  c.apply(d.params);
  return {
    input,
    output,
    apply: c.apply,
    setOn: (on) => fade.fade.rampTo(on ? 1 : 0, RAMP),
    get ready() { return c.ready; },
    bands: c.bands,
    squeeze: c.squeeze,
    shaper: c.shaper,
    follow: c.follow,
    detune: c.detune,
    dispose() {
      c.stop?.();
      [input, fade, output, ...c.nodes].forEach((n) => n.dispose());
    },
  };
}
