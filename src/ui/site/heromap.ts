/**
 * The start page's map: the app's own places and walk (map.ts, live/roam.ts), so what is heard between two places is what the app
 * would play there. The sounds are the beat's drums and picked bass computed into buffers, so Web Audio alone is enough and
 * Tone.js stays unloaded. A chunk of its own.
 */
import { storedValue, valueAt } from '../../automation';
import { coverOfState, type Mark } from '../../cover';
import { renderDrum, VARIANTS, velLayer, type DrumCfg } from '../../engine/drums';
import { renderTone, rootOf, toneLayer, type ToneCfg } from '../../engine/tones';
import { trackLength, type TrackLaunch } from '../../engine/sequencer';
import { BPM, ROWS, startGrid } from '../../lab/firstgrid';
import { firstMapProject } from '../../lab/firstmap';
import { Roam } from '../../live/roam';
import { type Place, roadsOf } from '../../map';
import type { Step } from '../../model';
import type { Neighbour } from '../../neighbours';
import { getPreset } from '../../presets';
import { StepPlayer } from './stepplayer';

export { sharesAt, placeSize } from '../../map';

const STEP = 60 / BPM / 4;
/** the engine's level for a picked bass (instruments.ts, `struck`) */
const BASS_LEVEL = 0.75;

export interface HeroMap {
  places: Place[];
  covers: Mark[][];
  roads: [number, number][];
  roam: Roam;
  project: ReturnType<typeof firstMapProject>;
}

/** The five places, the dot standing on the beat itself. */
export function heroMap(names: Record<Neighbour, string>): HeroMap {
  const project = firstMapProject(startGrid(), names);
  const roam = new Roam();
  const places = roam.places(project);
  const here = places.find((q) => q.scene === 0) ?? places[0];
  roam.put(here.x, here.y);
  return { project, roam, places, covers: places.map((q) => coverOfState(project, q.state)), roads: roadsOf(places) };
}

export class MapPlayer extends StepPlayer {
  private launch: TrackLaunch[];
  private take = 0;
  private bass: GainNode | null = null;
  /** per row: the top taken off where a place is darker */
  private dark: BiquadFilterNode[];

  constructor(ctx: AudioContext, private map: HeroMap) {
    super(ctx, ROWS.map((r) => r.vol));
    this.dark = this.strips.map((strip) => {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = ctx.sampleRate / 2;
      strip.disconnect();
      strip.connect(f).connect(this.out);
      return f;
    });
    this.launch = map.places.find((q) => q.scene === 0)!.state.map((clip) => ({ clip, started: 0, queued: null }));
  }

  /** the walk counts its bars from the beginning and never laps */
  protected length() { return Number.MAX_SAFE_INTEGER; }
  protected stepSeconds() { return STEP; }

  protected write(g: number, time: number) {
    const walk = this.map.roam.step(this.map.project, g, this.launch);
    if (!walk) return;
    this.launch = walk.launch;
    ROWS.forEach((r, row) => {
      const t = walk.project.tracks.findIndex((x) => x.name === r.track);
      const { clip, started } = walk.launch[t];
      if (clip === null) return;
      const pt = walk.project.patterns[clip];
      const n = trackLength(pt, t);
      const at = (((g - started) % n) + n) % n;
      const step = pt.steps[t]?.[at];
      // what a place does to the knobs, as far as these four sounds can show it
      const own = walk.project.tracks[t];
      const knob = (param: string) => { const e = pt.auto?.find((x) => x.track === t && x.param === param); return e ? valueAt(e.points, at) : null; };
      const tone = knob('tone');
      const shut = tone === null ? 1 : Math.min(1, tone / (storedValue(own, 'tone') || 1));
      this.dark[row].frequency.setTargetAtTime(Math.max(500, (this.ctx.sampleRate / 2) * shut ** 2), time, 0.02);
      const vol = knob('vol');
      if (step?.on && (step.prob >= 1 || Math.random() < step.prob)) this.hit(row, step, time, vol === null ? 1 : 10 ** ((vol - (storedValue(own, 'vol') ?? vol)) / 20));
    });
  }

  private hit(row: number, step: Step, time: number, gain: number) {
    const sr = this.ctx.sampleRate;
    const r = ROWS[row];
    const cfg = getPreset(r.kind, r.preset).config;
    const level = step.vel * gain;
    const when = time + (step.nudge || 0) * STEP;
    const hits = Math.max(1, step.ratchet || 1);
    for (let i = 0; i < hits; i++) {
      const start = Math.max(this.ctx.currentTime, when + (i * STEP) / hits);
      if (r.kind === 'bass') {
        const midi = step.notes[0];
        if (midi === undefined) return;
        const root = rootOf(midi);
        const buf = this.buffer(`${row}|${root}`, () => renderTone(cfg as ToneCfg, root, toneLayer(r.vel), 1, sr));
        // one string: a new note stops the last, as in the app
        this.bass?.gain.setTargetAtTime(0, start, 0.004);
        this.bass = this.sound(buf, row, start, level * BASS_LEVEL, 2 ** ((midi - root) / 12));
      } else {
        const take = this.take++ % VARIANTS;
        this.sound(this.buffer(`${row}|${take}`, () => [renderDrum(cfg as DrumCfg, 1, velLayer(step.vel), take, sr)]), row, start, level);
      }
    }
  }
}
