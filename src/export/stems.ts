import { audibleTracks, clipsOf } from '../engine/sequencer';
import type { Project } from '../model';

/**
 * Tracks that get a stem: the ones that are audible now (mute / solo count) and hold a clip
 * in the arrangement, or in any scene when there is no arrangement.
 */
export function stemTracks(project: Project): number[] {
  const audible = audibleTracks(project);
  return project.tracks.flatMap((_, i) => {
    if (!audible[i]) return [];
    const used = project.arr.length > 0
      ? project.arr.some((b) => b.track === i && clipsOf(project.patterns[b.scene])[i])
      : clipsOf(project.patterns[project.current])[i];
    return used ? [i] : [];
  });
}

/** File name of a stem: number, then the track name with anything a file system dislikes removed. */
export function stemName(index: number, name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'Track';
  return `${String(index + 1).padStart(2, '0')}-${clean}.wav`;
}
