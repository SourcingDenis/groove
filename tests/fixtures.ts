import { defaultProject, emptyPattern, hit, type Project } from '../src/model';
import { moveTrack, removeTrack } from '../src/tracks';

/** The default tracks with a one-bar beat in the first scene: for tests that count steps and bars. */
export function oneBarProject(): Project {
  const p = defaultProject();
  const pt = (p.patterns[0] = emptyPattern('Intro', p.tracks.length));
  const put = (name: string, steps: number[], notes: number[][] = [[]], vel = 0.9) => {
    const t = p.tracks.findIndex((x) => x.name === name);
    steps.forEach((s, i) => (pt.steps[t][s] = hit([...notes[i % notes.length]], vel)));
    pt.has[t] = true;
  };
  put('Kick', [0, 4, 8, 12], [[]], 1);
  put('Snare', [4, 12]);
  put('Closed hat', [0, 2, 4, 6, 8, 10, 12, 14], [[]], 0.6);
  put('Bass', [0, 6, 10], [[36]]);
  put('Chord', [0, 8], [[57, 60, 64], [53, 57, 60]], 0.8);
  return p;
}

/**
 * A project with one track of each kind, in the order kick, snare, hat, bass, lead, chord, bell, sampler: tests that
 * point at a track by its number use this one, so they do not depend on which tracks a new beat ships with.
 */
export function plainProject(): Project {
  const p = oneBarProject();
  for (const name of ['Open hat', 'Clap', 'Tom']) removeTrack(p, p.tracks.findIndex((t) => t.name === name));
  const hat = p.tracks.findIndex((t) => t.kind === 'hat');
  p.tracks[hat].name = 'Hat';
  moveTrack(p, hat, 2);
  return p;
}
