/**
 * Plays the start page's beat with the app's own sounds: the drums and the picked bass are computed into buffers
 * (engine/drums.ts, engine/tones.ts), so Web Audio alone is enough and Tone.js stays unloaded. A chunk of its own.
 */
import { renderDrum, VARIANTS, velLayer } from '../../engine/drums';
import { renderTone, rootOf, toneLayer, type ToneCfg } from '../../engine/tones';
import type { DrumCfg } from '../../engine/drums';
import { getPreset } from '../../presets';
import { BASS_LINE, BPM, ROWS, type Grid } from '../../lab/firstgrid';
import { StepPlayer } from './stepplayer';

export const STEP = 60 / BPM / 4;
/** the engine's level for a picked bass (instruments.ts, `struck`) */
const BASS_LEVEL = 0.75;

export class HeroPlayer extends StepPlayer {
  /** steps since Play */
  private count = 0;
  private take = 0;
  private bass: GainNode | null = null;

  /** `grid` is read as it plays: a pad pressed now sounds on this lap. `onStep` may add notes of its own to every step. */
  constructor(ctx: AudioContext, private grid: () => Grid, private onStep?: (n: number, time: number) => void) {
    super(ctx, ROWS.map((r) => r.vol));
  }

  /** One pad, now or at `time`. */
  hit(row: number, step: number, time = this.ctx.currentTime) {
    const sr = this.ctx.sampleRate;
    const r = ROWS[row];
    const cfg = getPreset(r.kind, r.preset).config;
    if (r.kind === 'bass') {
      const midi = BASS_LINE[step];
      const root = rootOf(midi);
      const buf = this.buffer(`${row}|${root}`, () => renderTone(cfg as ToneCfg, root, toneLayer(r.vel), 1, sr));
      // one string: a new note stops the last, as in the app
      this.bass?.gain.setTargetAtTime(0, time, 0.004);
      this.bass = this.sound(buf, row, time, r.vel * BASS_LEVEL, 2 ** ((midi - root) / 12));
    } else {
      const take = this.take++ % VARIANTS;
      this.sound(this.buffer(`${row}|${take}`, () => [renderDrum(cfg as DrumCfg, 1, velLayer(r.vel), take, sr)]), row, time, r.vel);
    }
  }

  play() {
    if (!this.playing) this.count = 0;
    super.play();
  }
  protected length() { return this.grid()[0].length; }
  protected stepSeconds() { return STEP; }
  protected write(step: number, time: number) {
    this.grid().forEach((row, i) => { if (row[step]) this.hit(i, step, time); });
    this.onStep?.(this.count++, time);
  }
}
