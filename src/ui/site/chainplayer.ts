/**
 * Plays the make page's project with the app's own sounds, without its engine: a scene going round, or the song. The
 * project is asked for on every step, so a part that was just added joins without the music stopping.
 */
import { renderDrum, takesOf, velLayer, type DrumCfg } from '../../engine/drums';
import { rootOf, renderTone, toneLayer, type ToneCfg } from '../../engine/tones';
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
  const cfg = getPreset(t.kind, t.preset).config as { level?: number };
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

function drumSound(t: Track, vel: number, take: number, rate: number) {
  const cfg = getPreset(t.kind, t.preset).config as DrumCfg;
  const layer = velLayer(vel), n = take % takesOf(cfg);
  const key = `${t.kind}|${t.preset}|${layer}|${n}`;
  return { key, data: () => sample(key, rate, () => [renderDrum(cfg, 1, layer, n, rate)]) };
}
function toneSound(t: Track, root: number, vel: number, rate: number) {
  const cfg = getPreset(t.kind, t.preset).config as ToneCfg;
  const key = `${t.kind}|${t.preset}|${root}|${toneLayer(vel)}`;
  return { key, data: () => sample(key, rate, () => renderTone(cfg, root, toneLayer(vel), 1, rate)) };
}

/** Computes every sound a project needs, so that none is made while it should already be heard. */
export function prerender({ project: p, scene }: Playing, rate: number) {
  const pt = p.patterns[scene ?? 0];
  p.tracks.forEach((t, i) => {
    if (!pt.has[i]) return;
    for (const s of pt.steps[i]) {
      if (!s.on) continue;
      if (isDrum(t)) for (let take = 0; take < takesOf(getPreset(t.kind, t.preset).config as DrumCfg); take++) drumSound(t, s.vel, take, rate).data();
      else for (const midi of s.notes) toneSound(t, rootOf(midi), s.vel, rate).data();
    }
  });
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

  private load({ key, data }: { key: string; data: () => Float32Array[] }) {
    return this.buffer(key, data);
  }

  private strike(t: Track, strip: number, s: Step, vel: number, time: number) {
    const level = vel * 10 ** (t.vol / 20) * levelOf(t);
    if (isDrum(t)) {
      this.sound(this.load(drumSound(t, vel, this.take++, this.ctx.sampleRate)), strip, time, level);
      return;
    }
    // a string under one finger: a new note stops the last, as in the app
    if (t.kind === 'bass' || t.kind === 'lead') this.last.get(strip)?.gain.setTargetAtTime(0, time, 0.004);
    for (const midi of s.notes) {
      const root = rootOf(midi);
      this.last.set(strip, this.sound(this.load(toneSound(t, root, vel, this.ctx.sampleRate)), strip, time, level, 2 ** ((midi - root) / 12)));
    }
  }

  /** `prerender`, and the buffers of it. */
  warm(state: Playing) {
    prerender(state, this.ctx.sampleRate);
  }
}
