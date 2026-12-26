/** Plays a beat of the library with the app's own sounds, without the app's engine: drums and struck or plucked notes are computed into buffers. */
import { renderDrum, takesOf, velLayer, type DrumCfg } from '../../engine/drums';
import { renderTone, rootOf, toneLayer, type ToneCfg } from '../../engine/tones';
import { lanes, stepsOf, stepTime, type Beat, type Hit, type Lane } from '../../beats/beat';
import { RATCHET_DECAY } from '../../engine/sequencer';
import { getPreset } from '../../presets';
import { StepPlayer } from './stepplayer';

export class BeatPlayer extends StepPlayer {
  private rows: { lane: Lane; at: Map<number, Hit>; take: number; last: GainNode | null }[];
  private steps: number;

  constructor(ctx: AudioContext, private beat: Beat) {
    const all = lanes(beat);
    super(ctx, all.map((l) => l.vol));
    this.rows = all.map((lane) => ({ lane, at: new Map(lane.hits.map((h) => [h.step, h])), take: 0, last: null }));
    this.steps = stepsOf(beat);
  }

  protected length() { return this.steps; }
  protected stepSeconds() { return stepTime(1, this.beat.bpm); }

  protected write(step: number, time: number) {
    const seconds = this.stepSeconds();
    const swung = time + stepTime(step, this.beat.bpm, this.beat.swing) - step * seconds;
    this.rows.forEach((r, strip) => {
      const h = r.at.get(step);
      if (!h) return;
      const start = Math.max(this.ctx.currentTime, swung + r.lane.late * seconds);
      for (let k = 0; k < h.ratchet; k++) this.strike(strip, h, h.vel * RATCHET_DECAY ** k, start + (k * seconds) / h.ratchet);
    });
  }

  private strike(strip: number, h: Hit, vel: number, time: number) {
    const r = this.rows[strip];
    const { lane } = r;
    const sr = this.ctx.sampleRate;
    const cfg = getPreset(lane.kind, lane.preset).config;
    if (!h.notes.length) {
      const layer = velLayer(vel), take = r.take++ % takesOf(cfg as DrumCfg);
      this.sound(this.buffer(`${strip}|${layer}|${take}`, () => [renderDrum(cfg as DrumCfg, 1, layer, take, sr)]), strip, time, vel);
      return;
    }
    // a string under one finger: a new note stops the last, as in the app
    if (lane.kind === 'bass' || lane.kind === 'lead') r.last?.gain.setTargetAtTime(0, time, 0.004);
    for (const midi of h.notes) {
      const root = rootOf(midi);
      const buf = this.buffer(`${strip}|${root}`, () => renderTone(cfg as ToneCfg, root, toneLayer(vel), 1, sr));
      r.last = this.sound(buf, strip, time, vel * lane.gain, 2 ** ((midi - root) / 12));
    }
  }
}
