import type { Engine } from '../engine/engine';
import { trackStep } from '../engine/sequencer';
import { DEFAULT_NOTES, isMelodic } from '../model';
import type { Store } from '../store/store';

/**
 * Everything that plays a track by hand — pads, the on-screen keyboard, the computer keyboard,
 * MIDI — goes through here: the hit sounds at once and, with REC on while playing, is written
 * into the pattern on the nearest step.
 */
export class Performer {
  rec = false;
  /** keep the played timing as a nudge instead of snapping to the grid */
  keepTiming = false;
  private pass = 0;
  private touched = new Set<string>();

  constructor(private engine: Engine, private store: Store) {}

  setRec(on: boolean) {
    this.rec = on;
    if (on) {
      this.pass++;
      this.touched.clear();
    }
  }

  /** A knob moved (mixer, macro, device): with REC on while playing it leaves a point on that parameter's curve. */
  move(track: number, param: string, value: number) {
    if (!this.rec) return;
    const place = this.engine.placeHit(track);
    if (!place) return;
    const pattern = this.store.get().patterns[place.pattern];
    if (!pattern) return;
    this.store.recordMove(place.pattern, track, param, trackStep(pattern, track, place.pos), value, this.pass);
  }

  /** These tracks are on the play surface: get them ready, so even the first hit is on time. */
  expect(tracks: number[]) { this.engine.expectLive(tracks); }

  /** Notes a pad plays for a track when none are given: the track's own default. */
  defaultNotes(track: number): number[] {
    const kind = this.store.get().tracks[track]?.kind;
    if (!kind) return [];
    if (kind === 'sampler') return [0];
    return isMelodic(kind) ? [...(DEFAULT_NOTES[kind] ?? [60]).slice(0, 1)] : [];
  }

  hit(track: number, notes: number[] = this.defaultNotes(track), vel = 0.9) {
    void this.engine.audition(track, notes, vel);
    if (!this.rec) return;
    const place = this.engine.placeHit(track);
    if (!place) return;
    const project = this.store.get();
    const pattern = project.patterns[place.pattern];
    if (!pattern) return;
    const step = trackStep(pattern, track, place.pos);
    const key = `${place.pattern}:${track}:${step}`;
    // several hits on one step of one pass build a chord instead of replacing each other
    const merge = this.touched.has(key);
    this.touched.add(key);
    this.store.recordHit(place.pattern, track, step, notes, vel, this.keepTiming ? place.nudge : 0, this.pass, merge);
    this.engine.skipNext(place, track);
  }
}
