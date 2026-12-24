/**
 * The beat on the start page: four tracks, one bar (half a bar on a phone), carried into the app in the link itself.
 * Pure. The page draws and plays it (ui/site/Hero.svelte), the app turns it into a project (`firstBeatProject`).
 */
import { defaultProject, emptyPattern, hit, STEPS, type Project } from '../model';
import { PHRASE, PHRASE_VEL, soundPatch, type FirstSound } from './firstsound';
import { BASS_LINE, BPM, GRID_KEY, ROWS, type Grid } from './firstgrid';

/** The bar as a project: the default instruments, only these notes, so the app plays what the page played. `sound`: the lead made there, with its line. */
export function firstBeatProject(g: Grid, sound?: FirstSound): Project {
  const p = defaultProject();
  const scene = emptyPattern(p.patterns[0].name, p.tracks.length, STEPS);
  ROWS.forEach((r, i) => {
    const t = p.tracks.findIndex((x) => x.name === r.track);
    p.tracks[t].preset = r.preset;
    const n = g[i].length;
    for (let s = 0; s < STEPS; s++) if (g[i][s % n]) scene.steps[t][s] = hit(r.kind === 'bass' ? [BASS_LINE[s % n]] : [], r.vel);
    scene.has[t] = scene.steps[t].some((x) => x.on);
  });
  if (sound) {
    const t = p.tracks.findIndex((x) => x.kind === 'lead');
    p.tracks[t].patch = soundPatch(sound);
    for (const [s, midi, len] of PHRASE) scene.steps[t][s] = { ...hit([midi], PHRASE_VEL), len };
    scene.has[t] = true;
  }
  p.patterns[0] = scene;
  p.bpm = BPM;
  p.key = { ...GRID_KEY };
  return p;
}
