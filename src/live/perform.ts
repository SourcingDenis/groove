import type { Engine, LiveNote } from '../engine/engine';
import { heldSteps, trackStep } from '../engine/sequencer';
import { DEFAULT_NOTES, isMelodic } from '../model';
import type { Store } from '../store/store';

/** A recorded note whose key is still down. */
interface Take { pattern: number; track: number; step: number; notes: number[]; nudge: number; keep: boolean; from: number; pass: number }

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
  /** what is held now, by who holds it: a pointer, a computer key, a MIDI key */
  private held = new Map<string, { note: LiveNote; take: Take | null }>();

  constructor(private engine: Engine, private store: Store) {}

  setRec(on: boolean) {
    this.rec = on;
    if (on) {
      this.pass++;
      this.touched.clear();
    } else {
      // the take is over: keys still down keep sounding, but their notes end here
      for (const h of this.held.values()) this.finish(h);
    }
  }

  /** A key, pad or MIDI key goes down; `id` names it for `up`. The note lasts, and is recorded, for as long as it is held. */
  down(id: string, track: number, notes: number[] = this.defaultNotes(track), vel = 0.9) {
    this.up(id);
    const note = this.engine.noteOn(track, notes, vel);
    this.held.set(id, { note, take: this.write(track, notes, vel) });
  }

  up(id: string) {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    this.engine.noteOff(h.note);
    this.finish(h);
  }

  /** The window lost focus, a screen closed: whatever is held (by `prefix`) will never hear its key come up. */
  upAll(prefix = '') {
    for (const id of [...this.held.keys()]) if (id.startsWith(prefix)) this.up(id);
  }

  private finish(h: { take: Take | null }) {
    const t = h.take;
    h.take = null;
    if (!t) return;
    const stepSec = 60 / this.store.get().bpm / 4;
    this.store.recordLen(t.pattern, t.track, t.step, t.notes, heldSteps(this.engine.clock - t.from, stepSec, t.nudge, t.keep), t.pass);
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

  /** A hit with no length of its own (a knock on the phone). */
  hit(track: number, notes: number[] = this.defaultNotes(track), vel = 0.9) {
    void this.engine.audition(track, notes, vel);
    this.write(track, notes, vel);
  }

  /** With REC on while playing: the hit goes into the pattern. Returns the note to finish when its key comes up. */
  private write(track: number, notes: number[], vel: number): Take | null {
    if (!this.rec) return null;
    const place = this.engine.placeHit(track);
    if (!place) return null;
    const project = this.store.get();
    const pattern = project.patterns[place.pattern];
    if (!pattern) return null;
    const step = trackStep(pattern, track, place.pos);
    const key = `${place.pattern}:${track}:${step}`;
    // several hits on one step of one pass build a chord instead of replacing each other
    const merge = this.touched.has(key);
    this.touched.add(key);
    this.store.recordHit(place.pattern, track, step, notes, vel, this.keepTiming ? place.nudge : 0, this.pass, merge);
    this.engine.skipNext(place, track);
    this.engine.joinClip(track, place.pattern);
    if (!isMelodic(project.tracks[track].kind)) return null;
    return { pattern: place.pattern, track, step, notes, nudge: place.nudge, keep: this.keepTiming, from: this.engine.clock, pass: this.pass };
  }
}
