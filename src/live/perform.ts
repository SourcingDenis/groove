import type { Engine, LiveNote } from '../engine/engine';
import { heldSteps, trackStep } from '../engine/sequencer';
import { DEFAULT_NOTES, isMelodic, isPoly } from '../model';
import type { Store } from '../store/store';
import { type Captured, capturePhrase, type Played } from './capture';

interface Moment { t: number; clock: number; live: ReturnType<Engine['livePlace']>; place: ReturnType<Engine['placeHit']> }

/** notes remembered for Capture: far more than the four bars it can use */
const MEMORY = 1000;

/** A recorded note whose key is still down. */
interface Take { pattern: number; track: number; step: number; notes: number[]; nudge: number; keep: boolean; from: number; pass: number }

/**
 * Everything that plays a track by hand — pads, the on-screen keyboard, the computer keyboard,
 * MIDI — goes through here: the hit sounds at once and, with REC on while playing, is written
 * into the pattern on the nearest step.
 */
export class Performer {
  rec = false;
  /** how much of the played timing is taken away, 0 (as played) to 1 (on the grid); the timing itself is always kept */
  strength = 1;
  /** the clips the last recording or capture wrote, which the strength still shapes; for the track list `takesOn` */
  private takes = new Map<string, { pattern: number; track: number }>();
  private takesOn = '';
  private pass = 0;
  private touched = new Set<string>();
  /** what is held now, by who holds it: a pointer, a computer key, a MIDI key */
  private held = new Map<string, { note: LiveNote; take: Take | null; played: Played | null }>();
  /** what was played with nothing recording it, oldest first */
  private played: Played[] = [];
  /** the track list `played` belongs to */
  private playedOn = '';
  /** there is something to capture now, or no longer */
  onPlayed: (any: boolean) => void = () => {};
  /** a pad or a key went down */
  onDown: () => void = () => {};

  constructor(private engine: Engine, private store: Store, private now = () => performance.now() / 1000) {}

  setRec(on: boolean) {
    this.rec = on;
    if (on) {
      this.pass++;
      this.touched.clear();
      this.takes.clear();
    } else {
      // the take is over: keys still down keep sounding, but their notes end here
      for (const h of this.held.values()) this.finish(h);
    }
  }

  /** A key, pad or MIDI key goes down; `id` names it for `up`. The note lasts, and is recorded, for as long as it is held. */
  down(id: string, track: number, notes: number[] = this.defaultNotes(track), vel = 0.9) {
    this.up(id);
    const at = this.moment(track);
    // what a controller plays is not sent on: it can reach Live by itself, and might be Groove's own echo
    const note = this.engine.noteOn(track, notes, vel, !id.startsWith('midi:'));
    const { take, written } = this.write(track, notes, vel, at);
    this.held.set(id, { note, take, played: written ? null : this.remember(track, notes, vel, at) });
  }

  /** When and where in the music this is. Read before sounding a note: starting an instrument's first voice can take tens of ms, which are not the player's. */
  private moment(track: number): Moment {
    return { t: this.now(), clock: this.engine.clock, live: this.engine.livePlace(), place: this.rec ? this.engine.placeHit(track) : null };
  }

  up(id: string) {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    this.engine.noteOff(h.note);
    if (h.played && h.played.held !== null) h.played.held = this.now() - h.played.t;
    this.finish(h);
  }

  /** The window lost focus, a screen closed: whatever is held (by `prefix`) will never hear its key come up. */
  upAll(prefix = '') {
    for (const id of [...this.held.keys()]) if (id.startsWith(prefix)) this.up(id);
  }

  /** Which tracks there are: numbers remembered on another list would point at other instruments. */
  private layout() { return this.store.get().tracks.map((t) => `${t.kind}:${t.name}`).join('|'); }

  private remember(track: number, notes: number[], vel: number, at: Moment): Played | null {
    const project = this.store.get();
    const kind = project.tracks[track]?.kind;
    if (!kind) return null;
    const layout = this.layout();
    if (layout !== this.playedOn) this.played = [];
    this.playedOn = layout;
    const note: Played = {
      track, notes: [...notes], vel, t: at.t, held: isMelodic(kind) ? 0 : null,
      stepSec: 60 / project.bpm / 4, ...at.live,
    };
    this.played.push(note);
    if (this.played.length > MEMORY) this.played.shift();
    if (this.played.length === 1) this.onPlayed(true);
    this.onDown();
    return note;
  }

  /** Another project: what was played belongs to the old one. */
  forget() {
    this.played = [];
    this.takes.clear();
    this.onPlayed(false);
  }

  /** The last phrase played with nothing recording, as loops. The notes are kept until `forget`, in case there is no room for them. */
  capture(): Captured | null {
    if (this.playedOn !== this.layout()) return null;
    const now = this.now();
    // keys still down last until now
    for (const h of this.held.values()) if (h.played && h.played.held !== null) h.played.held = now - h.played.t;
    return capturePhrase(this.played, (t) => isPoly(this.store.get().tracks[t].kind), this.strength >= 0.5);
  }

  /** These clips were just written from playing: the strength goes on shaping them until the next take. */
  took(clips: { pattern: number; track: number }[]) {
    const layout = this.layout();
    if (layout !== this.takesOn) this.takes.clear();
    this.takesOn = layout;
    for (const c of clips) this.takes.set(`${c.pattern}:${c.track}`, c);
  }

  /** How strongly what is played is pulled to the grid, 0..1: for what comes next, and for the last take as well. */
  quantize(strength: number) {
    this.strength = strength;
    if (this.takes.size && this.takesOn === this.layout()) this.store.quantize([...this.takes.values()], strength, true);
  }

  private finish(h: { take: Take | null }) {
    const t = h.take;
    h.take = null;
    if (!t) return;
    const stepSec = 60 / this.store.get().bpm / 4;
    this.store.recordLen(t.pattern, t.track, t.step, t.notes, heldSteps(this.engine.clock - t.from, stepSec, t.nudge, t.keep), t.pass);
  }

  /** The undo key of the take that records knob moves now; null when none does. */
  takeKey(): string | null {
    return this.rec && this.engine.isPlaying ? `autorec:${this.pass}` : null;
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
    const at = this.moment(track);
    void this.engine.audition(track, notes, vel);
    if (!this.write(track, notes, vel, at).written) this.remember(track, notes, vel, at);
  }

  /** With REC on while playing: the hit goes into the pattern. `take` is the note to finish when its key comes up. */
  private write(track: number, notes: number[], vel: number, { place, clock }: Moment): { written: boolean; take: Take | null } {
    const nothing = { written: false, take: null };
    if (!this.rec || !place) return nothing;
    const project = this.store.get();
    const pattern = project.patterns[place.pattern];
    if (!pattern) return nothing;
    const step = trackStep(pattern, track, place.pos);
    const key = `${place.pattern}:${track}:${step}`;
    // several hits on one step of one pass build a chord instead of replacing each other
    const merge = this.touched.has(key);
    this.touched.add(key);
    this.store.recordHit(place.pattern, track, step, notes, vel, place.nudge, this.strength, this.pass, merge);
    this.took([{ pattern: place.pattern, track }]);
    this.engine.skipNext(place, track);
    this.engine.joinClip(track, place.pattern);
    if (!isMelodic(project.tracks[track].kind)) return { written: true, take: null };
    return { written: true, take: { pattern: place.pattern, track, step, notes, nudge: place.nudge, keep: this.strength < 0.5, from: clock, pass: this.pass } };
  }
}
