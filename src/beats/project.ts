import { defaultProject, emptyPattern, hit, type Project } from '../model';
import { addTrack, moveTrack, type NewTrack } from '../tracks';
import { lanes, stepsOf, type Beat } from './beat';

/** The beat as a project of its own: its notes in the first scene, every other instrument there and silent. */
export function beatProject(b: Beat): Project {
  const p = defaultProject();
  p.patterns[0] = emptyPattern(p.patterns[0].name, p.tracks.length, stepsOf(b));
  for (const l of lanes(b)) {
    let t = p.tracks.findIndex((x) => x.name === l.track);
    if (t < 0) {
      // not in a new project: it joins the drums
      addTrack(p, l.id as NewTrack);
      t = p.tracks.findIndex((x) => x.kind === 'bass');
      moveTrack(p, p.tracks.length - 1, t);
    }
    p.tracks[t].preset = l.preset;
    p.tracks[t].vol = l.vol;
    const scene = p.patterns[0];
    for (const h of l.hits) scene.steps[t][h.step] = { ...hit([...h.notes], h.vel), ratchet: h.ratchet, nudge: l.late, ...(h.notes.length ? { len: h.len } : {}) };
    scene.has[t] = l.hits.length > 0;
  }
  p.bpm = b.bpm;
  p.swing = b.swing ?? 0;
  p.key = { ...b.key };
  return p;
}
