import { defaultProject, type Project } from '../src/model';
import { removeTrack } from '../src/tracks';

/**
 * A project with one track of each kind, in the order kick, snare, hat, bass, lead, chord, bell, sampler: tests that
 * point at a track by its number use this one, so they do not depend on which tracks a new beat ships with.
 */
export function plainProject(): Project {
  const p = defaultProject();
  removeTrack(p, p.tracks.findIndex((t) => t.preset === 'clap'));
  return p;
}
