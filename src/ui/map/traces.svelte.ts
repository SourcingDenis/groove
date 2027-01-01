import type { PlayPosition } from '../../engine/engine';
import type { Place } from '../../map';
import type { Project } from '../../model';
import { Dwell, loadTraces, saveTraces, type Trace, traceOf, withTrace } from '../../traces';

/** The traces of the open beat: gathered while it plays, shown on the map. */
class Traces {
  private of = '';
  list = $state.raw<Trace[]>([]);
  private dwell = new Dwell();

  /** The beat on screen. */
  open(id: string) {
    if (id === this.of) return;
    this.of = id;
    this.list = id ? loadTraces(id) : [];
    this.dwell = new Dwell();
  }

  private set(list: Trace[]) {
    this.list = list;
    if (this.of) saveTraces(this.of, list);
  }

  /** A step that was heard while clips or the walk played. `places` is asked once a bar. */
  hear(project: Project, pos: PlayPosition, places: () => Place[]) {
    if (pos.step !== 0) return;
    const what = traceOf(project, places(), pos.tracks.map((t) => t.clip), pos.roam);
    // the patterns are copied by every edit of the music, not by a scene merely coming on screen
    const earned = this.dwell.hear(what, Math.floor(pos.g / 16), project.patterns);
    if (earned) this.set(withTrace(this.list, earned));
  }

  drop(t: Trace) { this.set(this.list.filter((x) => x !== t)); }
}

export const traces = new Traces();
