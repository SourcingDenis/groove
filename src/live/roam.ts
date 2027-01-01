import { BAR_STEPS } from '../arrangement';
import { type TrackLaunch, trackLength } from '../engine/sequencer';
import { clipsHeard, holdsOver, knobsAt, leadAt, type Loop, loopAt, type Mixed, mixOf, type Place, placesOf, plainly, sharesAt, tuneOf } from '../map';
import { emptyPattern, type Envelope, MAX_STEPS, type Project, type State } from '../model';

/** What the walk plays on a step. */
export interface Walk {
  /** the project, with what is heard between places as one more scene at its end */
  project: Project;
  launch: TrackLaunch[];
  /** the clips of the nearest place: this is what plays for everyone who is not on the map */
  near: TrackLaunch[];
  place: Place;
  /** the point that is heard */
  at: [number, number];
  /** what is heard there: places and their shares, the loudest first */
  mix: Mixed[];
  /** the dot is still on its way to where it was sent */
  going: boolean;
  /** the tracks whose notes come from another place from this step on: what they still hold ends */
  cut: number[];
}

type Song = Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks'>;
const key = (s: State) => s.join();

/**
 * The walk over the map: where you are, and what is heard there on every step. Between places it is worked out anew each time from
 * notes and knobs (map.ts); at a place it is the scene itself. Pure state; the engine asks it on every step (`tick`).
 */
export class Roam {
  /** the walk plays, in place of the clips that were launched */
  on = false;
  x = 0.5;
  y = 0.5;
  private to: [number, number] = [0.5, 0.5];
  /** steps until it is there */
  private left = 0;
  /** the map was closed: over as soon as the nearest place is reached */
  private leaving = false;
  /** whose notes are played */
  private tune: State | null = null;
  /** the clip every track had its pitches from on the last step */
  private leads: (number | null)[] = [];
  /** the last change of the harmony: when it was, and on which tracks */
  private struck: { at: number; tracks: number[] } = { at: -BAR_STEPS, tracks: [] };
  /** per track: the global step its loops are counted from */
  private from: number[] = [];
  /** where the knobs were left on the last step: "track|param" */
  private vals = new Map<string, number>();
  private made: { of: string; p: Song; loops: (Loop | null)[] } | null = null;
  private seen: { p: Song; places: Place[] } | null = null;

  /** Whose notes are played now; null before the first step. */
  get heardTune(): State | null { return this.tune; }

  /** The places of the project. One you stand at takes you along when its sound moves it. */
  places(p: Song): Place[] {
    const was = this.seen;
    if (was && was.p.patterns === p.patterns && was.p.tracks === p.tracks && was.p.arr === p.arr && was.p.marks === p.marks) return was.places;
    const places = placesOf(p);
    this.seen = { p: { patterns: p.patterns, tracks: p.tracks, arr: p.arr, marks: p.marks }, places };
    if (was) {
      const at = was.places[sharesAt(was.places, this.x, this.y).indexOf(1)];
      const now = at && places.find((q) => (at.scene >= 0 ? q.scene === at.scene : key(q.state) === key(at.state)));
      if (now && !this.left && (now.x !== at.x || now.y !== at.y)) this.put(now.x + (this.x - at.x), now.y + (this.y - at.y));
      const tune = this.tune && was.places.find((q) => key(q.state) === key(this.tune!));
      if (tune) this.tune = places.find((q) => (tune.scene >= 0 ? q.scene === tune.scene : key(q.state) === key(tune.state)))?.state ?? null;
    }
    return places;
  }

  /** Be there at once: nothing is heard of the way. */
  put(x: number, y: number) {
    this.to = [this.x, this.y] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
    this.left = 0;
  }

  /** Go there in `steps` sixteenths, and play from here on. */
  go(x: number, y: number, steps = 0) {
    this.on = true;
    this.leaving = false;
    if (!steps) { this.put(x, y); return; }
    this.to = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
    this.left = steps;
  }

  /** The map was closed: on to the nearest place, and from there its scene plays like any other. */
  leave(p: Song, steps: number) {
    if (!this.on) return;
    const places = this.places(p);
    const shares = sharesAt(places, ...this.to);
    const near = places[shares.indexOf(Math.max(...shares))];
    if (!near) { this.off(); return; }
    this.go(near.x, near.y, steps);
    this.leaving = true;
  }

  /** Something else plays now. */
  off() { this.on = false; this.rest(); }

  /** Playing has stopped: it begins anew from where you are. */
  rest() {
    if (this.leaving) this.on = false;
    this.leaving = false;
    this.put(...this.to);
    this.tune = null;
    this.leads = [];
    this.struck = { at: -BAR_STEPS, tracks: [] };
    this.from = [];
    this.vals.clear();
    this.made = null;
  }

  /** What plays at global step `g`, `launch` being what played until now. Null: there is no place to be at. */
  step(p: Project, g: number, launch: TrackLaunch[]): Walk | null {
    const places = this.places(p);
    if (!places.length) { this.off(); return null; }
    if (this.left > 0) {
      this.x += (this.to[0] - this.x) / this.left;
      this.y += (this.to[1] - this.y) / this.left;
      this.left--;
    }
    const at: [number, number] = [this.x, this.y];
    const mix = mixOf(places, sharesAt(places, ...at));
    const place = places.find((q) => q.state === mix[0].state)!;
    if (this.from.length !== p.tracks.length) {
      const first = launch.find((l) => l.clip !== null)?.started ?? 0;
      this.from = p.tracks.map((_, t) => { const s = launch[t]?.clip != null ? launch[t].started : first; return s - (((s % BAR_STEPS) + BAR_STEPS) % BAR_STEPS); });
    }
    const near = place.state.map((clip, t): TrackLaunch => ({ clip, started: clip !== null && launch[t]?.clip === clip ? launch[t].started : this.from[t], queued: null }));

    let cut: number[] = [];
    if (g % BAR_STEPS === 0 || !this.tune) {
      const tune = tuneOf(p, mix, this.tune);
      if (this.tune && key(tune) !== key(this.tune)) {
        cut = p.tracks.flatMap((_, t) => {
          const [was, now] = [this.leads[t] ?? null, leadAt(p, t, mix, tune)];
          return was !== now && !holdsOver(p, t, was, now, g - this.from[t]) ? [t] : [];
        });
        this.struck = { at: g, tracks: cut };
      }
      this.tune = tune;
    }
    this.leads = p.tracks.map((_, t) => leadAt(p, t, mix, this.tune!));
    const struck = g < this.struck.at + BAR_STEPS ? this.struck.tracks : [];
    const going = this.left > 0 && (this.to[0] !== this.x || this.to[1] !== this.y);
    if (mix.length === 1 && key(this.tune) === key(place.state) && !struck.length) {
      this.vals.clear();
      this.made = null;
      if (this.leaving && !this.left) this.off();
      return { project: p, launch: near, near, place, at, mix, going, cut };
    }
    return { ...this.between(p, g, mix, this.tune, struck), near, place, at, mix, going, cut };
  }

  private between(p: Project, g: number, mix: Mixed[], tune: State, struck: number[]): Pick<Walk, 'project' | 'launch'> {
    /** the clips themselves will do */
    const plain = (t: number) => plainly(p, mix, tune, t) && !struck.includes(t);
    const of = `${mix.map((m) => `${m.w.toFixed(4)}:${key(m.state)}`).join('|')}/${key(tune)}/${struck.length ? this.struck.at : ''}`;
    if (this.made?.of !== of || this.made.p.patterns !== p.patterns || this.made.p.tracks !== p.tracks) {
      this.made = { of, p, loops: p.tracks.map((_, t) => (plain(t) ? null : loopAt(p, t, mix, tune, struck.includes(t) ? (this.struck.at - this.from[t]) / BAR_STEPS : -1))) };
    }
    const { loops } = this.made;
    const scene = p.patterns.length;
    const auto: Envelope[] = [];
    const vals = new Map<string, number>();
    const launch = p.tracks.map((_, t): TrackLaunch => {
      const started = this.from[t];
      const loop = loops[t];
      if (!loop) return { clip: plain(t) ? mix[0].state[t] : null, started, queued: null };
      const ends = clipsHeard(p, mix, tune, t).map((c) => ({ ...c, at: (g - started) % trackLength(p.patterns[c.scene], t) }));
      const pos = (g - started) % loop.n;
      for (const { param, v, jump } of knobsAt(p, t, ends, loop.lead)) {
        const id = `${t}|${param}`;
        const was = jump ? v : (this.vals.get(id) ?? v);
        vals.set(id, v);
        // from where it was to where it is now, in the time of this step
        auto.push({ track: t, param, points: was === v ? [{ t: 0, v }] : pos + 1 < loop.n ? [{ t: pos, v: was }, { t: pos + 1, v }] : [{ t: 0, v }, { t: pos, v: was }] });
      }
      return { clip: scene, started, queued: null };
    });
    this.vals = vals;
    const pt = emptyPattern('', 0, MAX_STEPS);
    pt.steps = loops.map((l) => l?.row ?? []);
    pt.trackLen = loops.map((l) => l?.n ?? MAX_STEPS);
    pt.has = loops.map((l) => !!l);
    pt.timbre = loops.map((l) => l?.timbre ?? null);
    pt.auto = auto;
    return { project: { ...p, patterns: [...p.patterns, pt] }, launch };
  }
}
