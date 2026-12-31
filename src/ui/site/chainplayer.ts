/**
 * Plays the make page's project with the app's own sounds, without its engine: a scene going round, or the song. The
 * project is asked for on every step, so a part that was just added joins without the music stopping.
 */
import { renderDrum, takesOf, velLayer, type DrumCfg } from '../../engine/drums';
import { canRender, fadeOf, renderSynth } from '../../engine/softsynth';
import { isTone, rootOf, renderTone, toneLayer, type ToneCfg } from '../../engine/tones';
import { RATCHET_DECAY } from '../../engine/sequencer';
import { arrBars } from '../../arrangement';
import { stepTime } from '../../beats/beat';
import type { Project, Step, Track } from '../../model';
import { getPreset } from '../../presets';
import { StepPlayer } from './stepplayer';

export interface Playing {
  project: Project;
  /** the scene that goes round; null plays the timeline */
  scene: number | null;
}

/** `struck` in engine/instruments.ts */
function levelOf(t: Track): number {
  const cfg = getPreset(t.kind, t.preset).config as { kind: string; level?: number };
  // its level is in the patch already
  if (canRender(cfg)) return 1;
  if (t.kind === 'bass') return 0.75;
  if (t.kind === 'lead') return 1.2;
  if (t.kind === 'chord') return 1.15 * 10 ** ((cfg.level ?? 0) / 20);
  if (t.kind === 'bell') return 0.36;
  return 1;
}

/** Steps in a lap: the longest clip of the scene, or the whole timeline. */
export function lapOf({ project: p, scene }: Playing): number {
  if (scene === null) return Math.max(16, arrBars(p.arr) * 16);
  const pt = p.patterns[scene];
  return Math.max(16, ...p.tracks.map((_, t) => (pt.has[t] ? pt.trackLen[t] : 0)));
}

/** What `track` plays at `step` of a lap, and on which pass through its clip. */
export function stepAt({ project: p, scene }: Playing, track: number, step: number, lap: number): { s: Step; pass: number } | null {
  let at = step, from = scene;
  if (from === null) {
    const bar = Math.floor(step / 16);
    const block = p.arr.find((b) => b.track === track && bar >= b.start && bar < b.start + b.bars);
    if (!block) return null;
    from = block.scene;
    at = step - block.start * 16;
  }
  const pt = p.patterns[from];
  const n = pt.trackLen[track] || pt.length;
  if (!pt.has[track]) return null;
  const s = pt.steps[track][at % n];
  return s?.on ? { s, pass: scene === null ? Math.floor(at / n) : lap } : null;
}

/** Samples by sound and rate. They can be computed before there is an AudioContext, which has to wait for a press. */
const samples = new Map<string, Float32Array[]>();
function sample(key: string, rate: number, render: () => Float32Array[]): Float32Array[] {
  let s = samples.get(`${key}|${rate}`);
  if (!s) samples.set(`${key}|${rate}`, (s = render()));
  return s;
}

const isDrum = (t: Track) => t.kind === 'kick' || t.kind === 'snare' || t.kind === 'hat';

function drumSound(t: Track, vel: number, take: number, rate: number): Sound {
  const cfg = getPreset(t.kind, t.preset).config as DrumCfg;
  const layer = velLayer(vel), n = take % takesOf(cfg);
  const key = `${t.kind}|${t.preset}|${layer}|${n}`;
  return { key, rate, data: () => sample(key, rate, () => [renderDrum(cfg, 1, layer, n, rate)]) };
}
/** What a synth is computed at: its filter leaves nothing for a higher rate to carry. */
const SYNTH_RATE = 32000;
/** How long a synth note is computed for, by the seconds it is held: a few lengths, so that notes share them. */
const HOLDS = [0.3, 0.75, 1.6, 3.2, 6.4];
const holdOf = (seconds: number) => HOLDS.find((h) => h >= seconds) ?? HOLDS[HOLDS.length - 1];

interface Sound { key: string; rate: number; data: () => Float32Array[] }
function toneSound(t: Track, root: number, vel: number, rate: number, seconds: number): Sound {
  const cfg = getPreset(t.kind, t.preset).config as ToneCfg;
  if (!isTone(cfg) && canRender(cfg)) {
    // it goes on while it fades
    const hold = holdOf(seconds + fadeOf(cfg) * 5);
    // the notes of a chord are many and long: one strength of them
    const layer = cfg.kind === 'chord' ? 1 : toneLayer(vel);
    const key = `${t.kind}|${t.preset}|${root}|${layer}|${hold}`;
    return { key, rate: SYNTH_RATE, data: () => sample(key, SYNTH_RATE, () => renderSynth(cfg, root, layer ? 0.9 : 0.5, hold, SYNTH_RATE)) };
  }
  const key = `${t.kind}|${t.preset}|${root}|${toneLayer(vel)}`;
  return { key, rate, data: () => sample(key, rate, () => renderTone(cfg, root, toneLayer(vel), 1, rate)) };
}

/** Every sound a project needs, once. */
function soundsOf({ project: p, scene }: Playing, rate: number): Sound[] {
  const pt = p.patterns[scene ?? 0];
  const all = new Map<string, Sound>();
  const add = (x: Sound) => { if (!samples.has(`${x.key}|${x.rate}`)) all.set(x.key, x); };
  p.tracks.forEach((t, i) => {
    if (!pt.has[i]) return;
    for (const s of pt.steps[i]) {
      if (!s.on) continue;
      if (isDrum(t)) for (let take = 0; take < takesOf(getPreset(t.kind, t.preset).config as DrumCfg); take++) add(drumSound(t, s.vel, take, rate));
      else for (const midi of s.notes) add(toneSound(t, rootOf(midi), s.vel, rate, (s.len ?? 1) * stepTime(1, p.bpm)));
    }
  });
  return [...all.values()];
}

/** Computes them, so that none is made while it should already be heard. */
export function prerender(state: Playing, rate: number) {
  soundsOf(state, rate).forEach((x) => x.data());
}

/** The same a few at a time, so that what plays goes on playing. `wanted` false stops it. */
export async function prerenderSoftly(state: Playing, rate: number, wanted: () => boolean = () => true) {
  let since = performance.now();
  for (const x of soundsOf(state, rate)) {
    if (!wanted()) return;
    x.data();
    if (performance.now() - since < 16) continue;
    await new Promise((next) => setTimeout(next, 0));
    since = performance.now();
  }
}

export class ChainPlayer extends StepPlayer {
  private lap = 0;
  private take = 0;
  private last = new Map<number, GainNode>();

  /** `now` is asked for every step, and told how many laps have been written */
  constructor(ctx: AudioContext, private now: (lap: number) => Playing) {
    // levels go into each note, as another style has other ones; the strips only leave room for them all at once
    super(ctx, new Array(32).fill(-2.5));
  }

  play(from = 0) {
    if (!this.playing) this.lap = 0;
    super.play(from);
  }
  protected length() { return lapOf(this.now(this.lap)); }
  protected stepSeconds() { return stepTime(1, this.now(this.lap).project.bpm); }

  protected write(step: number, time: number) {
    const state = this.now(this.lap);
    const p = state.project;
    const seconds = this.stepSeconds();
    const swung = time + stepTime(step, p.bpm, p.swing) - step * seconds;
    p.tracks.forEach((t, track) => {
      const hit = stepAt(state, track, step, this.lap);
      if (!hit || t.muted) return;
      const { s, pass } = hit;
      if (s.every && pass % s.every[1] !== s.every[0] - 1) return;
      if (s.prob !== undefined && s.prob < 1 && Math.random() >= s.prob) return;
      const start = Math.max(this.ctx.currentTime, swung + (s.nudge ?? 0) * seconds);
      const times = Math.max(1, s.ratchet ?? 1);
      for (let k = 0; k < times; k++) this.strike(t, track, s, s.vel * RATCHET_DECAY ** k, start + (k * seconds) / times);
    });
    if (step === this.length() - 1) this.lap++;
  }

  private load({ key, rate, data }: Sound) {
    return this.buffer(key, data, rate);
  }

  private strike(t: Track, strip: number, s: Step, vel: number, time: number) {
    const level = vel * 10 ** (t.vol / 20) * levelOf(t);
    if (isDrum(t)) {
      this.sound(this.load(drumSound(t, vel, this.take++, this.ctx.sampleRate)), strip, time, level);
      return;
    }
    // a string under one finger: a new note stops the last, as in the app
    if (t.kind === 'bass' || t.kind === 'lead') this.last.get(strip)?.gain.setTargetAtTime(0, time, 0.004);
    const cfg = getPreset(t.kind, t.preset).config as ToneCfg;
    const seconds = (s.len ?? 1) * this.stepSeconds();
    for (const midi of s.notes) {
      const root = rootOf(midi);
      const gate = this.sound(this.load(toneSound(t, root, vel, this.ctx.sampleRate, seconds)), strip, time, level, 2 ** ((midi - root) / 12));
      // a string rings on by itself, a synth is let go
      if (!isTone(cfg) && canRender(cfg)) gate.gain.setTargetAtTime(0, time + seconds, fadeOf(cfg));
      this.last.set(strip, gate);
    }
  }

  /** `prerender`, and the buffers of it. */
  warm(state: Playing) {
    prerender(state, this.ctx.sampleRate);
  }
}
