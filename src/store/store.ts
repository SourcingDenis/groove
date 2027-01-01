import type { Change } from '../live/change';
import { getPreset, KITS, presetParams, type UserPreset, type VoiceConfig } from '../presets';
import { clampPatch } from '../lab/genome';
import { canCut, cutsOf, moveCut, renumber, sliceOf } from '../slices';
import { addBeat, addTrack, BEAT, beatTracks, kitTracks, MAX_TRACKS, moveTrack, removeTrack, renameTrack, uniqueName, type NewTrack } from '../tracks';
import { guessKey, transposeInScale } from '../notes';
import { clipsOf, MAX_EVERY, trackLength } from '../engine/sequencer';
import { clampLen } from '../pianoroll';
import type { Captured } from '../live/capture';
import type { SongPlan } from '../lab/guide';
import { requantize, timing } from '../quantize';
import { arrBars, BAR_STEPS, barOfClip, blocksAt, cleanMarks, clipBar, emptyScene, eraseRange, fillAll, layering, stopHit, stripDown, MAX_BARS, moveBlock, placeBlock, recordBar, removeBlock, resizeBlock, skeleton, splitBlock, validLoop, type FormId } from '../arrangement';
import type { SongEdit } from '../parts';
import { turned, withTimbre } from '../place';
import { MAX_TIMBRES, setTimbre, timbreOf, timbresOf } from '../timbre';
import { freshRides, remadeRides, type RouteEdit, songOver, throughRides } from '../rides';
import { keepPlace } from '../history';
import { findParam, movePoint, removePoint, setPoint, snapT } from '../automation';
import { canAddDevice, clampParams, defaultDevice, moveDevice, newDeviceId } from '../devices';
import type { Pump } from '../pump';
import { canAddLfo, cleanLfo, defaultLfo } from '../lfo';
import { kickBass, linearDrums, mutate, splitLine, transform, type SplitMode, type TransformOp, scatterSlices } from '../variation';
import { mulberry32 } from '../lab/generate';
import { hitsOf, roleOf, sceneContext, tiled, type Role } from '../lab/build';
import type { PartTaste } from '../lab/critic';
import { develop, type Developed, type Distance } from '../lab/develop';
import { gatherBeat } from '../lab/kit';
import { type ArpMode, type ArrBlock, type ArrLoop, type Mark, type DeviceKind, type Envelope, type Follow, isMelodic, isPoly, type Key, DEFAULT_NOTES, defaultProject, emptyPattern, emptyStep, ensureRows, hit, LENGTHS, type Lfo, type Pattern, type Project, type SoundParams, type State, type Step, type StepLocks, type Timbre, type Track, type TrackKind, MACROS } from '../model';

type Listener = (p: Project) => void;
const MAX_CLIP = Math.max(...LENGTHS);
/** Grows a scene to the smallest bar length that holds `n` steps. */
function growTo(pt: Project['patterns'][number], n: number) {
  const L = LENGTHS.find((x) => x >= n) ?? MAX_CLIP;
  if (pt.length >= L) return;
  pt.length = L;
  ensureRows(pt, L);
}
/** An empty list is left out, like in a project that never had one. */
function dropLfos(t: Track, gone: (l: Lfo) => boolean) {
  const left = t.lfos?.filter((l) => !gone(l));
  if (left?.length) t.lfos = left;
  else delete t.lfos;
}
/** A row of exactly `len` steps. */
const fitRow = (row: Step[], len: number): Step[] => Array.from({ length: len }, (_, i) => row[i] ?? emptyStep());
const HISTORY_LIMIT = 100;
/** Edits with the same key inside this window share one undo entry (slider drags). */
const COALESCE_MS = 700;

/** A clip taken out of its slot: it can be put into another one, also after its own was emptied. */
export interface ClipCopy { track: number; kind: TrackKind; length: number; trackLen: number; steps: Step[]; auto: Envelope[]; follow: Follow | null; timbre?: (Timbre | null)[] | null }
/** What a clip's steps hold: slices, notes or plain hits. A clip only makes sense on a track of its own group. */
const clipGroup = (k: TrackKind) => (k === 'sampler' ? 'slices' : isMelodic(k) ? 'notes' : 'drum');

/** A sample to play as an instrument. */
export interface OwnSound { id: string; name: string; root?: number; loop?: boolean }
/** Back to the preset. A sampler keeps its sample: that is all it has. */
const dropSample = (t: Track) => {
  if (t.kind === 'sampler') return;
  t.sample = null;
  t.sampleName = '';
  delete t.root;
  delete t.loop;
};
const putSample = (t: Track, s: OwnSound) => {
  t.sample = s.id;
  t.sampleName = s.name;
  if (s.root !== undefined && isMelodic(t.kind)) t.root = s.root;
  if (s.loop && isMelodic(t.kind)) t.loop = true;
};

export interface SliceHit { step: number; vel: number; ratchet?: number }

/** One track of a phrase: what `setPhrase` puts into a clip. */
export interface PhraseWrite { track: number; loop?: number; hits: { step: number; notes: number[]; vel: number; len?: number; slide?: boolean; accent?: boolean; prob?: number; ratchet?: number; nudge?: number; every?: [number, number]; locks?: { tone?: number; decay?: number } }[] }

/** Single source of truth. Every edit is a command; each command is one undo step. */
export class Store {
  private project: Project;
  private past: Project[] = [];
  private future: Project[] = [];
  private listeners = new Set<Listener>();
  private lastKey = '';
  private lastAt = 0;
  /** when each kept version was finished, ms */
  private made = new WeakMap<Project, number>();
  /** last notes the user set per track, so a freshly switched-on step repeats them */
  private lastNotes: Record<number, number[]> = {};
  /** told about every knob move (mixer, macros, devices): App uses it to record movements while REC runs */
  paramHook: ((track: number, param: string, value: number) => void) | null = null;
  /** while a take records knob moves: its key, so the knob and the curve it leaves are one undo step */
  takeKey: (() => string | null) | null = null;
  /**
   * A sketch session ("write first, edit later"): until this time (ms) nothing gets deleted — clips,
   * scenes, blocks, tracks and devices stay. Not part of the project and not an undo step.
   */
  sketchUntil: number | null = null;
  /** told when a delete was refused because a sketch session is running */
  onBlocked: (() => void) | null = null;

  /** True (and tells `onBlocked`) while a sketch session forbids deleting. */
  private sketching(): boolean {
    if (this.sketchUntil === null || Date.now() >= this.sketchUntil) return false;
    this.blockedOn = { stamp: this.undoStamp };
    this.onBlocked?.();
    return true;
  }
  /** Set when a delete was refused, cleared by the next edit: lets an "X deleted · Undo" notice stay away. */
  blockedOn: { stamp: unknown } | null = null;

  constructor(initial: Project = defaultProject()) {
    this.project = initial;
  }

  get(): Project {
    return this.project;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.project);
    return () => this.listeners.delete(fn);
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  private emit() {
    for (const l of this.listeners) l(this.project);
  }

  /**
   * Apply an edit to a copy; `record` false = no undo entry (e.g. live knob drags, pattern switching). `rides` false: it has seen to
   * the rides of the song itself.
   */
  private edit(fn: (draft: Project) => void, record = true, key = '', rides = true) {
    this.blockedOn = null;
    const next = structuredClone(this.project);
    fn(next);
    if (rides) this.rideAlong(next);
    if (record) this.remember(key);
    // an edit without an undo entry (choosing a scene) leaves the coalescing key alone
    this.project = next;
    this.emit();
  }

  /** Another song in place of the one that was there: its rides go with it. */
  private editSong(fn: (draft: Project) => void) {
    this.edit((p) => { fn(p); p.patterns = songOver(this.project, p); });
  }

  /** The rides of the song follow the places they join (rides.ts), in the undo step of the edit that changed those. */
  private rideAlong(next: Project) {
    const fresh = next.patterns.some((pt) => pt.between) ? freshRides(this.project, next) : null;
    if (fresh?.size) next.patterns = next.patterns.map((pt, s) => fresh.get(s) ?? pt);
  }

  /** An edit with this key goes on from the last one: a drag, a take. */
  private goesOn(key: string, now = Date.now()): boolean {
    // a recording take (key `rec:` / `autorec:` / `arrrec:` + pass) or a gesture on the piano roll, the sidechain curve or the map (`roll:`, `pump:`, `place:` + its number) stays one entry however long it runs;
    // other keys (knob drags) only join edits that follow within COALESCE_MS
    const take = /^(rec|autorec|arrrec|roll|cut|pump|place):/.test(key);
    return key !== '' && key === this.lastKey && (take || now - this.lastAt < COALESCE_MS) && this.past.length > 0;
  }

  /** Puts the project as it is on the undo stack, unless this edit (by `key`) goes on from the last one. */
  private remember(key: string) {
    const now = Date.now();
    if (!this.goesOn(key, now)) {
      this.made.set(this.project, this.lastAt);
      this.past.push(this.project);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
    }
    this.lastKey = key;
    this.lastAt = now;
    this.future = [];
  }

  /**
   * For continuous controls (faders, macros, BPM) and the current scene: a full `structuredClone`
   * of every pattern per drag tick is wasted work (3 ms on a big project, and every part of the screen reading
   * `patterns` sees a "new" object). Only the top level and the tracks are copied; patterns, arrangement and
   * device lists are shared with the previous project, which is safe because every other edit clones before
   * it writes. `fn` may only assign top-level fields, track fields and `track.params` keys.
   * With a `key` it is undoable, and one drag is one undo step.
   */
  private editShallow(fn: (draft: Project) => void, key = '') {
    this.blockedOn = null;
    const next: Project = { ...this.project, tracks: this.project.tracks.map((t) => ({ ...t, params: { ...t.params } })) };
    fn(next);
    if (key) { this.rideAlong(next); this.remember(key); }
    this.project = next;
    this.emit();
  }

  /** The undo key of a knob: the take's while one records it. */
  private knobKey(id: string) { return this.takeKey?.() ?? `knob:${id}`; }

  /** While you stand at a place of the map: the scene every track plays there. Its knobs then belong to that place, not to the whole track. */
  here: State | null = null;

  // --- a place's own sound ---

  /** The scene whose sound of this track is chosen and turned now: the place you stand at, else the open scene when it has its own. Null: the track's. */
  soundScene(track: number): number | null {
    if (this.here) return this.here[track] ?? null;
    const { current, patterns } = this.project;
    // a ride has its sounds from the places it joins
    return patterns[current]?.timbre?.[track] && !patterns[current].between ? current : null;
  }

  /** Told when a track would need more sounds than it can be heard with. */
  onNoSound: (() => void) | null = null;

  /** The scenes with their new sounds; null when a track would have too many. */
  private sounded(p: Project, list: { track: number; scene: number; sound: Timbre | null; knobs?: Partial<SoundParams> | 'drop' }[]): Pattern[] | null {
    let patterns = p.patterns;
    for (const x of list) {
      const made = withTimbre({ patterns, tracks: p.tracks }, x.scene, x.track, x.sound, x.knobs);
      const next = patterns.map((pt, s) => (s === x.scene ? made : pt));
      const count = timbresOf({ patterns: next, tracks: p.tracks }, x.track).size;
      if (count >= MAX_TIMBRES && count > timbresOf({ patterns, tracks: p.tracks }, x.track).size) {
        this.onNoSound?.();
        return null;
      }
      patterns = next;
    }
    return patterns;
  }

  private giveSounds(list: Parameters<Store['sounded']>[1]) {
    if (!this.sounded(this.project, list)) return;
    this.edit((p) => { p.patterns = this.sounded(p, list)!; });
  }

  /** The track's own sound again, in this scene. */
  ownSoundAgain(track: number) {
    const scene = this.soundScene(track);
    if (scene !== null) this.giveSounds([{ track, scene, sound: null, knobs: 'drop' }]);
  }

  /** A knob turned at the place where you stand. False: it is the track's own that turns. */
  private turnHere(track: number, param: string, value: number): boolean {
    return !(param in this.turnedHere(track, { [param]: value }));
  }

  /** Knobs turned at that place, as one step. Gives back those that are the track's own. */
  private turnedHere(track: number, set: Record<string, number>): Record<string, number> {
    const t = this.project.tracks[track];
    // away from the map only the instrument's knobs of a scene with its own sound belong to the scene
    const scene = this.soundScene(track);
    if (scene === null || !this.project.patterns[scene]) return set;
    let take = Object.keys(set).filter((param) => (this.here || MACROS[t.kind]?.some((m) => m.key === param)) && findParam(t, param));
    const rest = Object.fromEntries(Object.entries(set).filter(([param]) => !take.includes(param)));
    // a take writes them into the same scene, at the step they were turned on
    if (this.takeKey?.()) take = take.filter((param) => { const was = this.project; this.paramHook?.(track, param, set[param]); return this.project === was; });
    if (!take.length) return rest;
    const key = `knob:here:${scene}:${track}:${take.join('+')}`;
    // a curve moves from where it was when the hand took the knob: what was pushed against the end of its range comes back
    const from = (this.goesOn(key) ? this.past[this.past.length - 1] : this.project).patterns[scene];
    this.editShallow((p) => {
      let auto = from.auto;
      for (const param of take) auto = turned({ ...from, auto }, p.tracks[track], track, param, set[param]);
      p.patterns = p.patterns.map((pt, s) => {
        if (s !== scene) return pt;
        const { auto: _, ...others } = pt;
        return auto?.length ? { ...others, auto } : others;
      });
    }, key);
    return rest;
  }

  /** How many times a whole project was put in: tells opening one from editing one. */
  loads = 0;

  replace(p: Project) {
    this.loads++;
    this.project = p;
    this.past = [];
    this.future = [];
    this.lastAt = 0;
    this.emit();
  }

  /** Identifies the newest undo entry: changes whenever a recorded edit, undo or redo happens (not for live knob moves). */
  get undoStamp(): unknown {
    return this.past[this.past.length - 1];
  }

  undo() {
    const prev = this.past.pop();
    if (!prev) return;
    this.made.set(this.project, this.lastAt);
    this.future.push(this.project);
    this.project = prev;
    this.lastAt = this.made.get(prev) ?? 0;
    this.emit();
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.made.set(this.project, this.lastAt);
    this.past.push(this.project);
    this.project = next;
    this.lastAt = this.made.get(next) ?? 0;
    this.emit();
  }

  /** Every version undo and redo can reach, oldest first; `now` is the index of the one on screen. */
  versions(): { list: { project: Project; at: number }[]; now: number } {
    const kept = (project: Project) => ({ project, at: this.made.get(project) ?? 0 });
    return { list: [...this.past.map(kept), { project: this.project, at: this.lastAt }, ...this.future.map(kept).reverse()], now: this.past.length };
  }

  /** Goes back to a version from `versions`, as an edit of its own: undo returns to what was here. The open scene and the mutes stay. */
  restore(version: Project) {
    if (version === this.project) return;
    const next = keepPlace(version, this.project);
    this.blockedOn = null;
    this.remember('');
    this.project = next;
    this.emit();
  }

  /** `slice` is the sampler slice to place when switching a sampler step on. */
  toggleStep(track: number, step: number, slice = 0) {
    this.edit((p) => {
      const s = p.patterns[p.current].steps[track][step];
      s.on = !s.on;
      if (s.on) {
        p.patterns[p.current].has[track] = true;
        // a new hit does not inherit the timing of one that was played here
        if (s.played !== undefined) { delete s.played; s.nudge = 0; }
      }
      const kind = p.tracks[track].kind;
      if (s.on && kind === 'sampler') s.notes = [slice];
      else if (s.on && s.notes.length === 0) s.notes = [...(this.lastNotes[track] ?? DEFAULT_NOTES[kind] ?? [])];
    });
  }

  setStep(track: number, step: number, patch: Partial<Step>) {
    this.edit(
      (p) => {
        const s = p.patterns[p.current].steps[track][step];
        // a timing set by hand is the note's own from now on
        if (Object.keys(patch).join() === 'nudge') delete s.played;
        Object.assign(s, patch);
        if (patch.on) p.patterns[p.current].has[track] = true;
      },
      true,
      `step:${this.project.current}:${track}:${step}:${Object.keys(patch).sort().join()}`,
    );
  }

  /** Track management (see `tracks.ts`): each is one undo step. */
  addTrack(kind: NewTrack) {
    if (this.project.tracks.length >= MAX_TRACKS) return;
    this.edit((p) => void addTrack(p, kind));
  }
  /** Kick, snare, clap and hat in one undo step. */
  addBeat() {
    if (this.project.tracks.length + BEAT.length > MAX_TRACKS) return;
    this.edit((p) => void addBeat(p));
  }
  removeTrack(i: number) {
    if (this.sketching()) return;
    if (this.project.tracks.length <= 1 || !this.project.tracks[i]) return;
    this.edit((p) => void removeTrack(p, i));
    this.lastNotes = {};
  }
  moveTrack(from: number, to: number) {
    this.edit((p) => void moveTrack(p, from, to));
    this.lastNotes = {};
  }
  renameTrack(i: number, name: string) {
    if (!name.trim() || this.project.tracks[i]?.name === name.trim().slice(0, 24)) return;
    this.edit((p) => void renameTrack(p, i, name));
  }

  /**
   * Replace one track's steps in the current scene with the result of a pure step operation (see `stepops.ts`),
   * as one undo step. `template` is a copy of the step new hits are made from: the first one that is on, else a default.
   */
  editRow(track: number, op: (row: Step[], n: number, template: Step) => Step[]) {
    const pt0 = this.project.patterns[this.project.current];
    if (!pt0?.steps[track]) return;
    this.edit((p) => {
      const pt = p.patterns[p.current];
      const n = pt.trackLen[track] ?? pt.length;
      const row = pt.steps[track];
      const kind = p.tracks[track].kind;
      const on = row.find((x) => x.on);
      const template: Step = on
        ? { ...on, notes: [...on.notes] }
        : { ...emptyStep(), notes: kind === 'sampler' ? [0] : [...(this.lastNotes[track] ?? DEFAULT_NOTES[kind] ?? [])] };
      pt.steps[track] = op(row, n, template);
      pt.has[track] = pt.steps[track].some((x) => x.on) || pt.has[track];
    });
  }

  /** Sets the notes of a step (and switches it on). */
  setStepNotes(track: number, step: number, notes: number[]) {
    const sorted = [...notes].sort((a, b) => a - b);
    if (sorted.length) this.lastNotes[track] = sorted;
    this.edit(
      (p) => {
        const s = p.patterns[p.current].steps[track][step];
        s.notes = sorted;
        s.on = true;
        p.patterns[p.current].has[track] = true;
      },
      true,
      `notes:${this.project.current}:${track}:${step}`,
    );
  }

  /**
   * Write a whole phrase (a beatbox or hummed take) into a scene as one undo step. The tracks in
   * `writes` are cleared first and get the phrase's length (1, 2, 4 or 8 bars); the scene grows to fit.
   * A write's `loop` makes the track repeat after that many steps (a polymeter against the bar).
   * `clear`: tracks the phrase replaces with nothing (the snare of a beat that is now only a kick).
   */
  setPhrase(scene: number, bars: number, writes: PhraseWrite[], clear: number[] = []) {
    if (!LENGTHS.includes(bars * 16) || !this.project.patterns[scene]) return;
    this.edit((p) => this.phrase(p, scene, bars, writes, clear));
  }

  /** A phrase on a track with the given sound, in one undo step. `track` = the number of tracks adds one, named after the sound. */
  setPhraseAs(scene: number, bars: number, track: number, hits: PhraseWrite['hits'], sound: { kind: Exclude<TrackKind, 'sampler'>; preset: string }) {
    const fresh = track === this.project.tracks.length;
    if (!LENGTHS.includes(bars * 16) || !this.project.patterns[scene] || (fresh ? track >= MAX_TRACKS : this.project.tracks[track]?.kind !== sound.kind)) return;
    this.edit((p) => {
      const preset = getPreset(sound.kind, sound.preset);
      if (fresh) { addTrack(p, sound.kind); p.tracks[track].name = uniqueName(p, preset.name); }
      const t = p.tracks[track];
      if (fresh || t.preset !== preset.id) { t.preset = preset.id; t.params = presetParams(preset); }
      this.phrase(p, scene, bars, [{ track, hits }], []);
    });
  }

  /** Several phrases, each into its own scene, as one undo step: a beat and its variations. */
  setPhrases(list: { scene: number; bars: number; writes: PhraseWrite[] }[]) {
    const ok = list.filter((x) => LENGTHS.includes(x.bars * 16) && this.project.patterns[x.scene]);
    if (ok.length) this.edit((p) => ok.forEach((x) => this.phrase(p, x.scene, x.bars, x.writes, [])));
  }

  private phrase(p: Project, scene: number, bars: number, writes: PhraseWrite[], clear: number[]) {
    const length = bars * 16;
    const pt = p.patterns[scene];
    if (pt.length < length) {
      // a clip with notes keeps its own loop: a one-bar beat repeats under a two-bar bass, it does not fall silent
      pt.trackLen = pt.trackLen.map((n, t) => (n === pt.length && !pt.steps[t].some((s) => s.on) ? length : n));
      pt.length = length;
    }
    ensureRows(pt, length);
    for (const w of writes) {
      if (!p.tracks[w.track]) continue;
      const loop = w.loop && w.loop >= 1 && w.loop < length ? Math.floor(w.loop) : length;
      pt.trackLen[w.track] = loop;
      pt.steps[w.track] = Array.from({ length: Math.max(pt.length, length) }, emptyStep);
      for (const h of w.hits) {
        if (h.step < 0 || h.step >= loop) continue;
        const st = pt.steps[w.track][h.step];
        st.on = true;
        st.notes = [...h.notes];
        st.vel = Math.min(1, Math.max(0.05, h.vel));
        if (h.len && h.len > 1) st.len = Math.min(h.len, loop - h.step);
        if (h.slide) st.slide = true;
        if (h.accent) st.accent = true;
        if (h.prob !== undefined) st.prob = Math.min(1, Math.max(0, h.prob));
        if (h.ratchet && h.ratchet > 1) st.ratchet = Math.min(4, Math.round(h.ratchet));
        if (h.nudge) st.nudge = Math.min(0.5, Math.max(-0.5, h.nudge));
        if (h.locks) {
          const lk: { tone?: number; decay?: number } = {};
          if (h.locks.tone !== undefined) lk.tone = Math.min(1, Math.max(0, h.locks.tone));
          if (h.locks.decay !== undefined) lk.decay = Math.min(1, Math.max(0, h.locks.decay));
          if (Object.keys(lk).length) st.locks = lk;
        }
        if (h.every) {
          const b = Math.max(1, Math.min(MAX_EVERY, Math.round(h.every[1])));
          if (b > 1) st.every = [Math.max(1, Math.min(b, Math.round(h.every[0]))), b];
        }
      }
      pt.has[w.track] = true;
    }
    for (const t of clear) {
      if (!p.tracks[t]) continue;
      pt.has[t] = false;
      pt.steps[t] = Array.from({ length: pt.length }, emptyStep);
      pt.trackLen[t] = pt.length;
    }
  }

  /**
   * Live recording: switch a step on with the played notes. Hits of one recording pass share an
   * undo entry; a second hit on the same step of a chord or bell track adds its note. `off` is how far from
   * the step it was played: it is kept, and `strength` (0..1) says how much of it is taken away for now.
   */
  recordHit(pattern: number, track: number, step: number, notes: number[], vel: number, off: number, strength: number, pass: number, merge: boolean) {
    this.edit(
      (p) => {
        const pt = p.patterns[pattern];
        ensureRows(pt, step + 1);
        const s = pt.steps[track][step];
        const kind = p.tracks[track].kind;
        const add = merge && s.on && isPoly(kind);
        s.notes = add ? [...new Set([...s.notes, ...notes])].sort((a, b) => a - b) : [...notes];
        s.on = true;
        if (!add) delete s.len; // the length comes when the key is lifted
        s.vel = Math.min(1, Math.max(0.05, vel));
        Object.assign(s, timing(off, strength));
        s.prob = 1;
        s.ratchet = 1;
        s.cond = 'always';
        pt.has[track] = true;
      },
      true,
      `rec:${pass}`,
    );
    if (notes.length && isMelodic(this.project.tracks[track].kind)) this.lastNotes[track] = [...notes];
  }

  /** The key of a recorded note was lifted: the note gets the length it was held for. A chord lasts as long as its longest key. */
  recordLen(pattern: number, track: number, step: number, notes: number[], len: number, pass: number) {
    const pt0 = this.project.patterns[pattern];
    const s0 = pt0?.steps[track]?.[step];
    // the step was replaced, erased or undone meanwhile
    if (!s0?.on || !notes.every((n) => s0.notes.includes(n))) return;
    const to = clampLen(len, step, trackLength(pt0, track));
    if (to <= (s0.len ?? 1)) return;
    this.edit((p) => { p.patterns[pattern].steps[track][step].len = to; }, true, `rec:${pass}`);
  }

  /**
   * Writes captured loops into the first scene, from the current one down, where all their tracks have an empty slot,
   * so nothing is ever overwritten. One undo step. Returns the scene, or -1 when every scene is taken.
   */
  addCapture(c: Captured, strength: number): number {
    const { patterns, current, tracks } = this.project;
    if (!c.parts.length || c.parts.some((x) => !tracks[x.track])) return -1;
    const free = (i: number) => { const has = clipsOf(patterns[i]); return c.parts.every((x) => !has[x.track]); };
    const scene = patterns.map((_, k) => (current + k) % patterns.length).find(free) ?? -1;
    if (scene < 0) return -1;
    const steps = c.bars * BAR_STEPS;
    this.edit((p) => {
      const pt = p.patterns[scene];
      growTo(pt, steps);
      for (const { track, notes } of c.parts) {
        const row = Array.from({ length: pt.length }, emptyStep);
        for (const n of notes) row[n.step] = { ...emptyStep(), on: true, notes: [...n.notes], vel: Math.min(1, Math.max(0.05, n.vel)), ...timing(n.nudge, strength), ...(n.len > 1 ? { len: n.len } : {}) };
        pt.steps[track] = row;
        pt.trackLen[track] = steps;
        pt.has[track] = true;
      }
    });
    return scene;
  }

  /**
   * Pulls the notes of these clips to the grid: 0 leaves them as they were played, 1 puts them on it. Their own timing
   * is kept, so it can be turned back. `playedOnly` leaves alone what was not played by hand. One drag is one undo step.
   */
  quantize(clips: { pattern: number; track: number }[], strength: number, playedOnly = false) {
    const hits: { pattern: number; track: number; step: number; to: { nudge: number; played: number } }[] = [];
    for (const { pattern, track } of clips) {
      (this.project.patterns[pattern]?.steps[track] ?? []).forEach((s, step) => {
        const to = requantize(s, strength, playedOnly);
        if (to) hits.push({ pattern, track, step, to });
      });
    }
    if (!hits.length) return;
    this.edit(
      (p) => { for (const h of hits) Object.assign(p.patterns[h.pattern].steps[h.track][h.step], h.to); },
      true,
      `quant:${clips.map((c) => `${c.pattern}.${c.track}`).join()}`,
    );
  }

  /** A row of the current scene as the piano roll worked it out (see rolledit.ts). Edits with one `key` are one undo step. */
  setRow(track: number, row: Step[], key: string) {
    this.edit((p) => {
      const pt = p.patterns[p.current];
      pt.steps[track] = structuredClone(row);
      if (row.some((s) => s.on)) pt.has[track] = true;
    }, true, key);
  }

  /** Moves a step (notes, length, locks and all) to another position; whatever was there is replaced. */
  moveStep(track: number, from: number, to: number) {
    if (from === to) return;
    this.edit(
      (p) => {
        const row = p.patterns[p.current].steps[track];
        if (!row[from]?.on || !row[to]) return;
        row[to] = row[from];
        row[from] = emptyStep();
      },
      true,
      `move:${this.project.current}:${track}`,
    );
  }

  /** Lock one sound parameter on a step; `undefined` removes the lock. */
  setLock(track: number, step: number, key: keyof StepLocks, value: number | undefined) {
    this.edit(
      (p) => {
        const s = p.patterns[p.current].steps[track][step];
        const locks = { ...s.locks };
        if (value === undefined) delete locks[key];
        else locks[key] = value;
        if (Object.keys(locks).length) s.locks = locks;
        else delete s.locks;
      },
      true,
      `lock:${this.project.current}:${track}:${step}:${key}`,
    );
  }

  /** Back to an empty, switched-off step. */
  resetStep(track: number, step: number) {
    this.edit((p) => { p.patterns[p.current].steps[track][step] = emptyStep(); });
  }

  // --- Session clips: slot (track, scene) = patterns[scene].steps[track] ---

  /** A new empty clip in an empty slot. */
  createClip(track: number, scene: number) {
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (!pt || pt.has[track]) return;
      pt.has[track] = true;
      pt.steps[track] = Array.from({ length: pt.length }, emptyStep);
      pt.trackLen[track] = pt.length;
    });
  }

  deleteClip(track: number, scene: number) {
    if (this.sketching()) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (!pt) return;
      pt.has[track] = false;
      pt.steps[track] = Array.from({ length: pt.length }, emptyStep);
      pt.trackLen[track] = pt.length;
      if (pt.auto) pt.auto = pt.auto.filter((e) => e.track !== track);
      if (pt.follow) pt.follow[track] = null;
      setTimbre(pt, track, null, p.tracks.length);
    });
  }

  /** Sets (or with null clears) the follow action of the clip of `scene` on `track`. */
  setFollow(track: number, scene: number, follow: Follow | null) {
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (!pt || track < 0 || track >= p.tracks.length) return;
      pt.follow = Array.from({ length: p.tracks.length }, (_, i) => pt.follow?.[i] ?? null);
      pt.follow[track] = follow ? { ...follow } : null;
      if (pt.follow.every((f) => !f)) delete pt.follow;
    }, true, `follow:${scene}:${track}`);
  }

  /** Copies the clip into the next empty slot below it; returns that scene, or -1 when the column is full. */
  duplicateClip(track: number, scene: number): number {
    const from = this.project.patterns[scene];
    if (!from?.has[track]) return -1;
    let to = -1;
    for (let i = scene + 1; i < this.project.patterns.length; i++) if (!this.project.patterns[i].has[track]) { to = i; break; }
    if (to < 0) return -1;
    this.edit((p) => {
      const src = p.patterns[scene];
      const dst = p.patterns[to];
      dst.has[track] = true;
      dst.steps[track] = structuredClone(src.steps[track]);
      // the clip keeps its length: the destination bar must be at least as long
      if (dst.length < src.length) { dst.length = src.length; dst.trackLen = dst.trackLen.map((n) => Math.min(n, dst.length)); }
      ensureRows(dst, dst.length);
      dst.trackLen[track] = Math.min(src.trackLen[track], dst.length);
      dst.auto = (dst.auto ?? []).filter((e) => e.track !== track).concat(structuredClone((src.auto ?? []).filter((e) => e.track === track)));
      const f = src.follow?.[track];
      if (f || dst.follow) {
        dst.follow = Array.from({ length: p.tracks.length }, (_, i) => dst.follow?.[i] ?? null);
        dst.follow[track] = f ? { ...f } : null;
      }
      setTimbre(dst, track, structuredClone(src.timbre?.[track]), p.tracks.length);
    });
    return to;
  }

  // --- clips of several tracks at once (the phone's Beat column: kick, snare and hat together), one undo step each ---

  createClips(tracks: number[], scene: number) {
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (!pt) return;
      for (const t of tracks) {
        if (pt.has[t]) continue;
        pt.has[t] = true;
        pt.steps[t] = Array.from({ length: pt.length }, emptyStep);
        pt.trackLen[t] = pt.length;
      }
    });
  }

  deleteClips(tracks: number[], scene: number) { this.clearClips(tracks.map((track) => ({ track, scene }))); }

  /** Empties slots in any scenes, as one undo step. */
  clearClips(slots: { track: number; scene: number }[]) {
    if (this.sketching()) return;
    this.edit((p) => {
      for (const { track, scene } of slots) {
        const pt = p.patterns[scene];
        if (!pt) continue;
        pt.has[track] = false;
        pt.steps[track] = Array.from({ length: pt.length }, emptyStep);
        pt.trackLen[track] = pt.length;
        if (pt.follow) pt.follow[track] = null;
        if (pt.auto) pt.auto = pt.auto.filter((e) => e.track !== track);
        setTimbre(pt, track, null, p.tracks.length);
        // whatever is written here next finds its own place on the map
        if (!pt.has.some(Boolean)) delete pt.at;
      }
    });
  }

  /** Copies the clips of `tracks` into the next scene below where all of them are empty; returns it, or -1. */
  duplicateClips(tracks: number[], scene: number): number {
    const ps = this.project.patterns;
    if (!tracks.some((t) => ps[scene]?.has[t])) return -1;
    let to = -1;
    for (let i = scene + 1; i < ps.length; i++) if (tracks.every((t) => !ps[i].has[t])) { to = i; break; }
    if (to < 0) return -1;
    this.edit((p) => {
      const src = p.patterns[scene];
      const dst = p.patterns[to];
      if (dst.length < src.length) { dst.length = src.length; dst.trackLen = dst.trackLen.map((n) => Math.min(n, dst.length)); }
      ensureRows(dst, dst.length);
      for (const t of tracks) {
        if (!src.has[t]) continue;
        dst.has[t] = true;
        dst.steps[t] = structuredClone(src.steps[t]);
        ensureRows(dst, dst.length);
        dst.trackLen[t] = Math.min(src.trackLen[t], dst.length);
        const f = src.follow?.[t];
        if (f || dst.follow?.[t]) (dst.follow ??= p.tracks.map(() => null))[t] = f ? { ...f } : null;
        setTimbre(dst, t, structuredClone(src.timbre?.[t]), p.tracks.length);
      }
      dst.auto = (dst.auto ?? []).filter((e) => !tracks.includes(e.track)).concat(structuredClone((src.auto ?? []).filter((e) => tracks.includes(e.track))));
    });
    return to;
  }

  takeClip(track: number, scene: number): ClipCopy | null {
    const pt = this.project.patterns[scene];
    const t = this.project.tracks[track];
    if (!t || !pt?.has[track]) return null;
    return structuredClone({
      track, kind: t.kind, length: pt.length, trackLen: pt.trackLen[track], steps: pt.steps[track],
      auto: (pt.auto ?? []).filter((e) => e.track === track), follow: pt.follow?.[track] ?? null, timbre: pt.timbre?.[track] ?? null,
    });
  }

  /** Whether the clip can stand on this track: drums on drums, notes on melodic tracks, slices on samplers. */
  clipFits(c: ClipCopy, track: number): boolean {
    const t = this.project.tracks[track];
    return !!t && clipGroup(t.kind) === clipGroup(c.kind);
  }

  /**
   * Puts clips into slots, over what is there, and empties the slots in `from` first (a move): one undo step.
   * Nothing happens unless every clip fits its track.
   */
  putClips(list: { clip: ClipCopy; track: number; scene: number }[], from: { track: number; scene: number }[] = []): boolean {
    if (!list.length || list.some((x) => !this.project.patterns[x.scene] || !this.clipFits(x.clip, x.track))) return false;
    // in a sketch session nothing is lost: a move takes a clip away, and a paste may cover one
    const covers = list.some((x) => this.project.patterns[x.scene].has[x.track]);
    if ((from.length || covers) && this.sketching()) return false;
    this.edit((p) => {
      const clear = (track: number, scene: number) => {
        const pt = p.patterns[scene];
        pt.has[track] = false;
        pt.steps[track] = Array.from({ length: pt.length }, emptyStep);
        pt.trackLen[track] = pt.length;
        if (pt.auto) pt.auto = pt.auto.filter((e) => e.track !== track);
        if (pt.follow) pt.follow[track] = null;
        setTimbre(pt, track, null, p.tracks.length);
      };
      for (const x of from) clear(x.track, x.scene);
      for (const { clip, track, scene } of list) {
        const pt = p.patterns[scene];
        clear(track, scene);
        growTo(pt, clip.trackLen);
        pt.has[track] = true;
        pt.steps[track] = fitRow(structuredClone(clip.steps), pt.length);
        pt.trackLen[track] = Math.min(clip.trackLen, pt.length);
        // a curve of a device belongs to the track that has the device
        const auto = clip.auto.filter((e) => track === clip.track || !/^[a-z]:/.test(e.param)).map((e) => ({ ...structuredClone(e), track }));
        if (auto.length) pt.auto = [...(pt.auto ?? []), ...auto];
        if (clip.follow) (pt.follow ??= p.tracks.map(() => null))[track] = { ...clip.follow };
        // its sound comes along, onto a track that can have it
        setTimbre(pt, track, clip.timbre && p.tracks[track].kind === clip.kind ? structuredClone(clip.timbre) : null, p.tracks.length);
      }
    });
    return true;
  }

  /** The clips that play (a scene per track, null = silent) as a scene of their own: the first empty one after the current. Returns it, or -1. */
  captureScene(playing: (number | null)[]): number {
    const { patterns, current } = this.project;
    const clips = playing.flatMap((s, track) => { const clip = s === null ? null : this.takeClip(track, s); return clip ? [{ clip, track }] : []; });
    if (!clips.length) return -1;
    const scene = patterns.map((_, k) => (current + 1 + k) % patterns.length).find((i) => patterns[i].has.every((h) => !h)) ?? -1;
    if (scene < 0) return -1;
    return this.putClips(clips.map((x) => ({ ...x, scene }))) ? scene : -1;
  }

  /** Loop length of the clips of `tracks` in `scene` (16 / 32 / 64 / 128); the scene grows to fit, other tracks keep theirs. */
  setClipLen(tracks: number[], scene: number, length: number) {
    if (!LENGTHS.includes(length)) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (!pt) return;
      if (pt.length < length) { pt.length = length; ensureRows(pt, length); }
      for (const t of tracks) pt.trackLen[t] = length;
      // the scene shrinks back when no track needs its length any more
      const need = Math.max(16, ...pt.trackLen);
      if (need < pt.length && LENGTHS.includes(need)) pt.length = need;
    });
  }

  // --- automation: curves live in the scene's pattern, per track and parameter ---

  /** Puts a point on a curve (t in steps from the clip start); creates the curve if needed. Same-curve edits share an undo step. */
  setEnvPoint(scene: number, track: number, param: string, t: number, v: number, key = '') {
    const info = findParam(this.project.tracks[track], param);
    const pt0 = this.project.patterns[scene];
    if (!info || !pt0) return;
    const len = Math.max(1, Math.min(pt0.trackLen[track] ?? pt0.length, pt0.length));
    this.edit(
      (p) => {
        const pt = p.patterns[scene];
        pt.auto ??= [];
        let env = pt.auto.find((e) => e.track === track && e.param === param);
        if (!env) pt.auto.push((env = { track, param, points: [] }));
        const value = Math.min(info.max, Math.max(info.min, v));
        env.points = setPoint(env.points, snapT(t, len), value);
      },
      true,
      key || `auto:${scene}:${track}:${param}`,
    );
  }

  /** Drags one point of a curve. */
  moveEnvPoint(scene: number, track: number, param: string, index: number, t: number, v: number) {
    const info = findParam(this.project.tracks[track], param);
    const pt0 = this.project.patterns[scene];
    if (!info || !pt0) return;
    const len = Math.max(1, Math.min(pt0.trackLen[track] ?? pt0.length, pt0.length));
    this.edit(
      (p) => {
        const env = p.patterns[scene].auto?.find((e) => e.track === track && e.param === param);
        if (env) env.points = movePoint(env.points, index, snapT(t, len), Math.min(info.max, Math.max(info.min, v)));
      },
      true,
      `automove:${scene}:${track}:${param}`,
    );
  }

  removeEnvPoint(scene: number, track: number, param: string, index: number) {
    this.edit((p) => {
      const pt = p.patterns[scene];
      const env = pt.auto?.find((e) => e.track === track && e.param === param);
      if (!env) return;
      env.points = removePoint(env.points, index);
      if (!env.points.length) pt.auto = pt.auto!.filter((e) => e !== env);
    });
  }

  /** Removes a whole curve. */
  clearEnv(scene: number, track: number, param: string) {
    this.edit((p) => {
      const pt = p.patterns[scene];
      if (pt.auto) pt.auto = pt.auto.filter((e) => !(e.track === track && e.param === param));
    });
  }

  /**
   * While REC runs, a moved knob leaves a point on its curve at the clip's current step (several moves inside
   * one step leave the last); one pass is one undo entry.
   */
  recordMove(scene: number, track: number, param: string, t: number, v: number, pass: number) {
    const info = findParam(this.project.tracks[track], param);
    const pt0 = this.project.patterns[scene];
    if (!info || !pt0) return;
    const len = Math.max(1, Math.min(pt0.trackLen[track] ?? pt0.length, pt0.length));
    this.edit(
      (p) => {
        const pt = p.patterns[scene];
        pt.auto ??= [];
        let env = pt.auto.find((e) => e.track === track && e.param === param);
        if (!env) pt.auto.push((env = { track, param, points: [] }));
        const at = snapT(t, len);
        env.points = setPoint(env.points, at, Math.min(info.max, Math.max(info.min, v)));
      },
      true,
      `autorec:${pass}`,
    );
  }

  // --- device chain ---

  /** Appends a device; returns its id, or null when the chain is full. */
  addDevice(track: number, kind: DeviceKind, id?: string): string | null {
    if (!canAddDevice(this.project.tracks[track].devices)) return null;
    const d = defaultDevice(kind, id);
    this.edit((p) => { p.tracks[track].devices.push(d); });
    return d.id;
  }

  removeDevice(track: number, id: string) {
    if (this.sketching()) return;
    this.edit((p) => {
      const t = p.tracks[track];
      t.devices = t.devices.filter((d) => d.id !== id);
      dropLfos(t, (l) => l.target.startsWith(`d:${id}.`));
    });
  }

  // --- LFOs ---

  /** Returns the new one's id, or null when the track has all it can. */
  addLfo(track: number, set: Partial<Omit<Lfo, 'id'>> = {}, id: string = newDeviceId()): string | null {
    if (!canAddLfo(this.project.tracks[track])) return null;
    this.edit((p) => {
      const t = p.tracks[track];
      t.lfos = [...(t.lfos ?? []), { ...defaultLfo(t, id), ...set }];
    });
    return id;
  }

  removeLfo(track: number, id: string) {
    if (this.sketching()) return;
    this.edit((p) => { dropLfos(p.tracks[track], (l) => l.id === id); });
  }

  /** Changes some of its settings; a drag of the depth is one undo step. */
  setLfo(track: number, id: string, set: Partial<Omit<Lfo, 'id'>>) {
    this.edit(
      (p) => {
        const t = p.tracks[track];
        t.lfos = t.lfos?.map((l) => (l.id === id ? cleanLfo(t, { ...l, ...set }) ?? l : l));
      },
      true,
      'depth' in set ? `lfo:${track}:${id}` : '',
    );
  }

  moveDevice(track: number, id: string, delta: number) {
    this.edit((p) => { p.tracks[track].devices = moveDevice(p.tracks[track].devices, id, delta); });
  }

  toggleDevice(track: number, id: string) {
    this.edit((p) => {
      const d = p.tracks[track].devices.find((x) => x.id === id);
      if (d) d.on = !d.on;
    });
  }

  /** One parameter of a device; drags of the same knob share an undo step. */
  setDeviceParam(track: number, id: string, key: string, value: number) {
    this.setDeviceParams(track, id, { [key]: value });
  }

  /** Several at once, as one step: a handle that moves two knobs. */
  setDeviceParams(track: number, id: string, all: Record<string, number>) {
    // at a place of the map the knobs are the place's own; what cannot be, stays the track's
    const prefix = `d:${id}.`;
    const left = this.turnedHere(track, Object.fromEntries(Object.entries(all).map(([key, v]) => [prefix + key, v])));
    let set = Object.fromEntries(Object.entries(left).map(([param, v]) => [param.slice(prefix.length), v]));
    // a place took some: what is left and the track has already is no change of its own, and no undo step
    if (Object.keys(left).length < Object.keys(all).length) {
      const has = this.project.tracks[track].devices.find((x) => x.id === id)?.params;
      set = Object.fromEntries(Object.entries(set).filter(([key, v]) => has?.[key] !== v));
    }
    if (!Object.keys(set).length) return;
    this.edit(
      (p) => {
        const d = p.tracks[track].devices.find((x) => x.id === id);
        if (d) d.params = clampParams(d.kind, { ...d.params, ...set });
      },
      true,
      this.knobKey(`dev:${track}:${id}:${Object.keys(set).join('+')}`),
    );
    for (const [key, value] of Object.entries(set)) this.paramHook?.(track, `d:${id}.${key}`, value);
  }

  setQuant(steps: number) {
    this.editShallow((p) => { p.quant = steps; });
  }

  setTrackColor(track: number, color: number) {
    this.setTrackColors([track], color);
  }

  /** One colour for several tracks (the folded drums), one undo step. */
  setTrackColors(tracks: number[], color: number) {
    this.edit((p) => { for (const t of tracks) p.tracks[t].color = color; });
  }

  /** `byHand` false: the tempo follows other gear, which is nothing to undo. */
  setBpm(bpm: number, byHand = true) {
    this.editShallow((p) => { p.bpm = Math.min(300, Math.max(30, Math.round(bpm))); }, byHand ? 'knob:bpm' : '');
  }

  selectPattern(i: number) {
    this.editShallow((p) => { p.current = i; });
  }

  toggleMute(track: number) {
    this.editShallow((p) => { p.tracks[track].muted = !p.tracks[track].muted; });
  }

  toggleSolo(track: number) {
    this.editShallow((p) => { p.tracks[track].solo = !p.tracks[track].solo; });
  }

  // --- mute scenes: snapshots of mute/solo for the Live page ---

  saveMuteScene(i: number) {
    this.edit((p) => {
      p.muteScenes[i] = { muted: p.tracks.map((t) => t.muted), solo: p.tracks.map((t) => t.solo) };
    });
  }

  clearMuteScene(i: number) {
    this.edit((p) => { p.muteScenes[i] = null; });
  }

  applyMuteScene(i: number) {
    const scene = this.project.muteScenes[i];
    if (!scene) return;
    this.edit((p) => {
      p.tracks.forEach((t, k) => {
        t.muted = !!scene.muted[k];
        t.solo = !!scene.solo[k];
      });
    }, false);
  }

  clearPattern() {
    if (this.sketching()) return;
    this.edit((p) => {
      const cur = p.patterns[p.current];
      p.patterns[p.current] = { ...emptyPattern(cur.name, p.tracks.length, cur.length), trackLen: [...cur.trackLen] };
    });
  }

  /** Bar length of the current pattern (16/32/64/128). Tracks that filled the old bar follow it; shorter ones stay. */
  setLength(length: number) {
    if (!LENGTHS.includes(length)) return;
    this.edit((p) => {
      const pt = p.patterns[p.current];
      pt.trackLen = pt.trackLen.map((n) => (n === pt.length ? length : Math.min(n, length)));
      pt.length = length;
      ensureRows(pt, length);
    });
  }

  /** Own loop length of one track in the current pattern (polymeter). */
  setTrackLen(track: number, length: number) {
    this.edit(
      (p) => {
        const pt = p.patterns[p.current];
        pt.trackLen[track] = Math.min(pt.length, Math.max(1, Math.round(length)));
      },
      true,
      `tracklen:${this.project.current}:${track}`,
    );
  }

  // --- developing material (variation.ts): one undo step each ---

  /** A rule-based change of one clip (invert, retrograde, augment…). Augment may grow the scene to fit. */
  transformClip(track: number, scene: number, op: TransformOp) {
    const pt0 = this.project.patterns[scene];
    if (!pt0?.has[track]) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      const n = pt.trackLen[track] ?? pt.length;
      const r = transform(pt.steps[track], n, op, p.key, isMelodic(p.tracks[track].kind), MAX_CLIP);
      if (r.n > pt.length) growTo(pt, r.n);
      pt.steps[track] = fitRow(r.row, pt.length);
      pt.trackLen[track] = Math.min(r.n, pt.length);
    });
  }

  /** 16ths scattered over the slices of an audio track, in place of what the clip holds; one undo step. */
  scatterClip(track: number, scene: number, seed: number) {
    const t = this.project.tracks[track];
    if (t?.kind !== 'sampler' || t.slices < 2 || !this.project.patterns[scene]) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      const n = pt.has[track] ? (pt.trackLen[track] ?? pt.length) : pt.length;
      pt.steps[track] = fitRow(scatterSlices(p.tracks[track].slices, n, mulberry32(seed)), pt.length);
      pt.trackLen[track] = Math.min(n, pt.length);
      pt.has[track] = true;
    });
  }

  /**
   * Variations of a clip written into the next empty scenes of its column, picked by the critic for the scene the clip is
   * in (lab/develop.ts): a detail changed, the idea developed, or a contrast to it. 'clones' are written from the clip,
   * 'chain' from the one before. Returns the scenes written and what was done in each (may be fewer than `count` when
   * the column fills up).
   */
  variationsBelow(track: number, scene: number, mode: 'clones' | 'chain', count: number, seed: number, distance: Distance = 'develop', taste?: (role: Role) => PartTaste | null): { scene: number; moves: string[] }[] {
    const p0 = this.project;
    const src0 = p0.patterns[scene];
    if (!src0?.has[track]) return [];
    const to: number[] = [];
    for (let i = scene + 1; i < p0.patterns.length && to.length < count; i++) if (!p0.patterns[i].has[track]) to.push(i);
    if (!to.length) return [];
    let made: Developed[] = [];
    this.edit((p) => {
      const src = p.patterns[scene];
      const kind = p.tracks[track].kind;
      const n = src.trackLen[track] ?? src.length;
      // without a key set, new notes follow the key heard in the scene, or they would be any semitone
      const heard = (t: number) => src.steps[t].slice(0, src.trackLen[t] ?? src.length).flatMap((s) => (s.on ? s.notes : []));
      const tonal = p.tracks.flatMap((t, i) => (src.has[i] && isMelodic(t.kind) ? [i] : [])).sort((a, b) => +(p.tracks[b].kind === 'bass') - +(p.tracks[a].kind === 'bass'));
      const key = p.key.scale === 'chromatic' ? guessKey(tonal.flatMap(heard), p.key) : p.key;
      const bars = Math.max(1, Math.ceil(n / 16));
      const role = roleOf(kind);
      const others = beatTracks(p.tracks).filter((t) => t !== track && src.has[t]);
      const beat = role === 'beat' ? gatherBeat(p, others, (t) => hitsOf(tiled(p, scene, t, bars) ?? [])) : undefined;
      made = develop({ row: src.steps[track], n, kind, key, ctx: sceneContext(p, scene, bars, [track]), beat, distance, count: to.length, seed, chain: mode === 'chain', taste: role ? taste?.(role) : null });
      to.forEach((s, k) => {
        const dst = p.patterns[s];
        if (dst.length < src.length) growTo(dst, src.length);
        dst.has[track] = true;
        dst.steps[track] = fitRow(made[k].row, dst.length);
        dst.trackLen[track] = Math.min(n, dst.length);
      });
    });
    return to.map((s, k) => ({ scene: s, moves: made[k]?.moves ?? [] }));
  }

  /** Kick and bass as one line in a scene: the bass gets out of the kick's way. */
  kickBass(scene: number, kick: number, bass: number, mode: 'duck' | 'shift') {
    const pt0 = this.project.patterns[scene];
    if (!pt0?.has[kick] || !pt0.has[bass]) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      pt.steps[bass] = fitRow(kickBass(pt.steps[kick], pt.trackLen[kick], pt.steps[bass], pt.trackLen[bass], mode), pt.length);
    });
  }

  /** Linear drumming in a scene: no two of `tracks` on one step (earlier tracks win). */
  linearDrums(scene: number, tracks: number[], move: boolean) {
    const pt0 = this.project.patterns[scene];
    const ts = tracks.filter((t) => pt0?.has[t]);
    if (ts.length < 2) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      const out = linearDrums(ts.map((t) => pt.steps[t]), ts.map((t) => pt.trackLen[t]), move);
      ts.forEach((t, k) => (pt.steps[t] = out[k]));
    });
  }

  /** Splits the line of `from` between `from` and `to` (hocket / sound-colour melody); `to` gets the clip's length. */
  splitLine(scene: number, from: number, to: number, mode: SplitMode) {
    const pt0 = this.project.patterns[scene];
    if (!pt0?.has[from] || from === to || !this.project.tracks[to]) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      const [a, b] = splitLine(pt.steps[from], pt.trackLen[from], mode);
      pt.steps[from] = a;
      pt.steps[to] = b;
      pt.trackLen[to] = pt.trackLen[from];
      pt.has[to] = true;
    });
  }

  private clipboard: Project['patterns'][number] | null = null;

  copyPattern() {
    this.clipboard = structuredClone(this.project.patterns[this.project.current]);
  }

  pastePattern() {
    const clip = this.clipboard;
    if (!clip) return;
    this.edit((p) => {
      const { name, at } = p.patterns[p.current];
      // only the music is copied: not where it stands on the map, nor what it was a ride between
      const { at: _, between: _r, ...own } = structuredClone(clip);
      p.patterns[p.current] = { ...own, name, ...(at && { at }) };
    });
  }

  setKey(key: Key) {
    this.edit((p) => { p.key = { root: ((Math.round(key.root) % 12) + 12) % 12, scale: key.scale }; });
  }

  /**
   * Moves every note of the melodic tracks in the current pattern. `unit` 'step' is one degree of
   * the key (a semitone when the key is chromatic); 'octave' is 12 semitones. Notes stay in 0..127.
   */
  transpose(amount: number, unit: 'step' | 'octave') {
    this.edit(
      (p) => {
        const pt = p.patterns[p.current];
        pt.steps.forEach((row, t) => {
          if (!isMelodic(p.tracks[t].kind)) return;
          for (const s of row) {
            const moved = s.notes.map((n) => (unit === 'octave' ? n + 12 * amount : transposeInScale(n, amount, p.key)));
            if (moved.some((n) => n < 0 || n > 127)) continue; // leave a note at the edge where it is
            s.notes = [...new Set(moved)].sort((a, b) => a - b);
          }
        });
      },
      true,
      `transpose:${this.project.current}`,
    );
  }

  // --- sound / mixer: continuous controls, one undo entry per drag ---

  setParam(track: number, key: keyof SoundParams, value: number) {
    if (this.turnHere(track, key, value)) return;
    this.editShallow((p) => { p.tracks[track].params[key] = value; }, this.knobKey(`${track}:${key}`));
    this.paramHook?.(track, key, value);
  }

  setMaster(db: number) {
    this.editShallow((p) => { p.master = Math.max(-60, Math.min(6, db)); }, 'knob:master');
  }

  /** The warm master bus on or off; one undo step. */
  setGlue(on: boolean) {
    this.edit((p) => { if (on) p.glue = true; else delete p.glue; });
  }

  /** The automatic mix (automix.ts): every fader, low cut and sidechain in one undo step. */
  mixdown(write: (p: Project) => void) {
    this.edit(write);
  }

  setMix(track: number, key: 'vol' | 'pan' | 'sendA' | 'sendB', value: number) {
    if (this.turnHere(track, key, value)) return;
    this.editShallow((p) => { p.tracks[track][key] = value; }, this.knobKey(`${track}:${key}`));
    this.paramHook?.(track, key, value);
  }

  /** One fader over several tracks (the drums): one undo step however many it moves. */
  setVols(vols: { track: number; vol: number }[]) {
    if (!vols.length) return;
    this.editShallow((p) => { for (const v of vols) p.tracks[v.track].vol = v.vol; }, this.knobKey(`${vols.map((v) => v.track).join('+')}:vol`));
    for (const v of vols) this.paramHook?.(v.track, 'vol', v.vol);
  }

  /** Switch a track to a built-in preset; its macros reset to the preset's starting values. */
  setPreset(track: number, presetId: string) {
    const scene = this.soundScene(track);
    if (scene !== null) {
      const preset = getPreset(this.project.tracks[track].kind, presetId);
      this.giveSounds([{ track, scene, sound: { preset: preset.id }, knobs: presetParams(preset) }]);
      return;
    }
    this.edit((p) => {
      const t = p.tracks[track];
      const preset = getPreset(t.kind, presetId);
      t.preset = preset.id;
      t.params = presetParams(preset);
      delete t.patch;
      dropSample(t);
    });
  }

  /** Give a track its own (evolved) sound, or null to go back to its built-in preset. One undo step. */
  setPatch(track: number, cfg: VoiceConfig | null) {
    const t0 = this.project.tracks[track];
    if (!t0) return;
    const clean = cfg ? clampPatch(cfg, t0.kind) : null;
    if (cfg && !clean) return;
    const scene = this.soundScene(track);
    if (scene !== null) {
      this.giveSounds([{ track, scene, sound: this.patched(track, scene, clean) }]);
      return;
    }
    this.edit((p) => {
      if (clean) { p.tracks[track].patch = clean; dropSample(p.tracks[track]); }
      else delete p.tracks[track].patch;
    });
  }

  /** The sound of a scene with this patch over the preset it has there. */
  private patched(track: number, scene: number, patch: VoiceConfig | null): Timbre {
    const { preset } = timbreOf(this.project.patterns[scene], track) ?? this.project.tracks[track];
    return { preset, ...(patch && { patch }) };
  }

  /** One knob (`key`) of the track's own sound; a drag is one undo step. */
  turnPatch(track: number, cfg: VoiceConfig, key: string) {
    const kind = this.project.tracks[track]?.kind;
    const clean = kind && clampPatch(cfg, kind);
    if (!clean) return;
    const scene = this.soundScene(track);
    if (scene !== null) {
      const patterns = this.sounded(this.project, [{ track, scene, sound: this.patched(track, scene, clean) }]);
      if (patterns) this.editShallow((p) => { p.patterns = patterns; }, this.knobKey(`patch:${scene}:${track}:${key}`));
      return;
    }
    this.editShallow((p) => { p.tracks[track].patch = clean; }, this.knobKey(`patch:${track}:${key}`));
  }

  /** Swap kick, snare and hat to the same kit (808 / 909 / lofi) in one undo step; see kitTracks. */
  applyKit(kitId: string) {
    if (!KITS.some((k) => k.id === kitId)) return;
    // the drums silent at the place where you stand are left as they are
    const all = kitTracks(this.project.tracks).filter((i) => !this.here || this.here[i] !== null);
    const there = all.flatMap((track) => {
      const scene = this.soundScene(track);
      if (scene === null) return [];
      const preset = getPreset(this.project.tracks[track].kind, kitId);
      return [{ track, scene, sound: { preset: preset.id }, knobs: presetParams(preset) }];
    });
    const whole = all.filter((i) => !there.some((x) => x.track === i));
    if (there.length && !this.sounded(this.project, there)) return;
    this.edit((p) => {
      if (there.length) p.patterns = this.sounded(p, there)!;
      for (const i of whole) {
        const t = p.tracks[i];
        const preset = getPreset(t.kind, kitId);
        t.preset = preset.id;
        t.params = presetParams(preset);
        delete t.patch;
        dropSample(t);
      }
    });
  }

  /** Apply a saved sound to a track of the same kind. */
  applySound(track: number, sound: Pick<UserPreset, 'kind' | 'preset' | 'params' | 'arp' | 'config' | 'sample' | 'root' | 'loop'> & { name?: string }) {
    if (this.project.tracks[track].kind !== sound.kind) return;
    const scene = this.soundScene(track);
    // a sample is the track's own, everywhere; any other sound can be a place's
    if (scene !== null && !sound.sample) {
      const patch = sound.config ? clampPatch(sound.config, sound.kind) : null;
      this.giveSounds([{ track, scene, sound: { preset: getPreset(sound.kind, sound.preset).id, ...(patch && { patch }) }, knobs: sound.params }]);
      return;
    }
    this.edit((p) => {
      if (scene !== null) p.patterns[scene] = withTimbre(p, scene, track, null, 'drop');
      const t = p.tracks[track];
      t.preset = getPreset(t.kind, sound.preset).id;
      const patch = sound.config ? clampPatch(sound.config, t.kind) : null;
      if (patch) t.patch = patch;
      else delete t.patch;
      t.params = { ...sound.params };
      t.arp = sound.arp as ArpMode;
      dropSample(t);
      if (sound.sample) putSample(t, { id: sound.sample, name: sound.name ?? '', root: sound.root, loop: sound.loop });
    });
  }

  setArp(track: number, mode: ArpMode) {
    this.edit((p) => { p.tracks[track].arp = mode; });
  }

  setDuck(track: number, amount: number) {
    this.editShallow((p) => { p.tracks[track].duck = Math.min(1, Math.max(0, amount)); }, `knob:${track}:duck`);
  }

  setDuckRelease(seconds: number) {
    this.editShallow((p) => { p.duckRelease = Math.min(0.5, Math.max(0.05, seconds)); }, 'knob:release');
  }

  /**
   * The sidechain's curve; undefined goes back to the plain duck. With a track: that track's own curve; undefined goes back to the
   * project's. `key`: edits under one key are one undo step. */
  setPump(pump: Pump | undefined, key = `pump:${Date.now()}:${this.past.length}`, track?: number) {
    this.editShallow((p) => {
      const on = track === undefined ? p : p.tracks[track];
      if (pump) on.pump = { ...pump, shape: [...pump.shape] };
      else delete on.pump;
    }, key);
  }

  setSwing(amount: number) {
    this.editShallow((p) => { p.swing = Math.min(0.6, Math.max(0, amount)); }, 'knob:swing');
  }

  /** Another sample, or none (null). Cuts made by hand belonged to the old one. */
  setSample(track: number, id: string | null, name: string) {
    this.edit((p) => {
      const t = p.tracks[track];
      t.sample = id;
      t.sampleName = name;
      delete t.cuts;
      if (!id) { delete t.root; delete t.loop; }
    });
  }

  /** The track plays this sound from now on: a melodic one at every pitch, a drum as it is, a sampler as one slice. */
  useSample(track: number, s: OwnSound) {
    if (!this.project.tracks[track]) return;
    this.edit((p) => {
      const t = p.tracks[track];
      dropSample(t);
      if (t.kind === 'sampler') { t.sample = s.id; t.sampleName = s.name; t.slices = 1; delete t.cuts; }
      else putSample(t, s);
    });
  }

  /**
   * A bank of sounds (one sample, cut between them: lab/chopper.ts) on `track`, whose steps go on playing the sounds they
   * played by number; -1 adds a sampler track for it, with a clip in scene `scene`. Returns the track, or -1 when there is no room.
   */
  setBank(track: number, s: OwnSound, cuts: number[], fresh: { name: string; vol: number; scene: number }): number {
    if (track < 0 && this.project.tracks.length >= MAX_TRACKS) return -1;
    const at = track < 0 ? this.project.tracks.length : track;
    this.edit((p) => {
      if (track < 0) {
        addTrack(p, 'sampler');
        p.tracks[at].name = uniqueName(p, fresh.name);
        p.tracks[at].vol = fresh.vol;
        p.patterns[fresh.scene].has[at] = true;
      }
      Object.assign(p.tracks[at], { sample: s.id, sampleName: s.name, slices: cuts.length + 1, cuts: [...cuts] });
    });
    return at;
  }

  /** The hits of some slices of a sampler in one clip, in place of the ones they had; a step another slice holds is left to it. */
  setSliceHits(scene: number, track: number, slices: { slice: number; hits: SliceHit[] }[]) {
    if (!this.project.patterns[scene]?.steps[track]) return;
    this.edit((p) => {
      const pt = p.patterns[scene];
      const row = pt.steps[track];
      const gone = new Set(slices.map((s) => s.slice));
      row.forEach((s, i) => { if (s.on && gone.has(s.notes[0])) row[i] = emptyStep(); });
      for (const { slice, hits } of slices) for (const h of hits) if (row[h.step] && !row[h.step].on) row[h.step] = { ...hit([slice], h.vel), ratchet: h.ratchet ?? 1 };
      pt.has[track] = true;
    });
  }

  /**
   * A phrase said by the app (one sample, a slice per word: lab/speech.ts) in scene `scene`, every word on its step.
   * On `track`, or on a new sampler track (-1). When only the voice changed (`keep`), the steps stay as they are in every
   * clip. One undo step. Returns the track, or -1 when there is no room.
   */
  putPhrase(track: number, s: OwnSound, placed: { cuts: number[]; hits: { step: number; slice: number }[]; length: number }, o: { name: string; scene: number; keep: boolean }): number {
    const at = track < 0 ? this.project.tracks.length : track;
    if ((track < 0 && at >= MAX_TRACKS) || !this.project.patterns[o.scene]) return -1;
    this.edit((p) => {
      if (track < 0) {
        addTrack(p, 'sampler');
        p.tracks[at].name = uniqueName(p, o.name);
      }
      const t = p.tracks[at];
      Object.assign(t, { sample: s.id, sampleName: s.name, slices: placed.cuts.length + 1 });
      if (placed.cuts.length) t.cuts = [...placed.cuts]; else delete t.cuts;
      if (o.keep) return;
      const pt = p.patterns[o.scene];
      pt.steps[at].forEach((_, i, row) => { row[i] = emptyStep(); });
      for (const h of placed.hits) if (pt.steps[at][h.step]) pt.steps[at][h.step] = hit([h.slice], 0.9);
      pt.trackLen[at] = Math.min(pt.length, placed.length);
      pt.has[at] = true;
    });
    return at;
  }

  /** Which note the track's sample is (with cents), when it was heard wrong. */
  setSampleRoot(track: number, root: number) {
    this.editShallow((p) => { p.tracks[track].root = Math.round(Math.min(127, Math.max(0, root)) * 100) / 100; }, `knob:${track}:root`);
  }

  setSampleLoop(track: number, on: boolean) {
    this.edit((p) => { if (on) p.tracks[track].loop = true; else delete p.tracks[track].loop; });
  }

  setSlices(track: number, n: number) {
    this.edit((p) => { p.tracks[track].slices = n; delete p.tracks[track].cuts; });
  }

  /** Moves cut `i` to `x` (0..1); a drag shares one `key`. `min`: the shortest slice. */
  moveCut(track: number, i: number, x: number, min: number, key: string) {
    this.edit((p) => { p.tracks[track].cuts = moveCut(p.tracks[track], i, x, min); }, true, `cut:${key}`);
  }

  /** One more cut at `x`; steps keep their audio, those of the slice that was cut play its first part. False when there is no room. */
  addCut(track: number, x: number, min: number): boolean {
    if (!canCut(this.project.tracks[track], x, min)) return false;
    this.edit((p) => {
      const t = p.tracks[track];
      const k = sliceOf(t, x);
      renumber(p.patterns, track, t.slices, (n) => (n > k ? n + 1 : n));
      t.cuts = [...cutsOf(t), x].sort((a, b) => a - b);
      t.slices = t.cuts.length + 1;
    });
    return true;
  }

  /** Takes cut `i` away: the slices on its two sides become one, and steps with either play it. */
  removeCut(track: number, i: number) {
    if (!(i in cutsOf(this.project.tracks[track]))) return;
    this.edit((p) => {
      const t = p.tracks[track];
      renumber(p.patterns, track, t.slices, (n) => (n > i ? n - 1 : n));
      t.cuts = cutsOf(t).filter((_, k) => k !== i);
      t.slices = t.cuts.length + 1;
    });
  }

  // --- arrangement: blocks on the timeline ---

  /** Puts a block on a track's lane (overwriting what it covers). A block never changes the clip, only when it plays. */
  arrPlace(block: ArrBlock) {
    this.edit((p) => { p.arr = placeBlock(p.arr, block); });
  }

  arrMove(track: number, start: number, delta: number) {
    this.edit((p) => { p.arr = moveBlock(p.arr, track, start, delta); });
  }

  arrResize(track: number, start: number, bars: number) {
    this.edit((p) => { p.arr = resizeBlock(p.arr, track, start, bars); });
  }

  /** Cuts the block of `track` in two at the start of bar `at`; the song sounds as before. False when there is nothing to cut. */
  arrSplit(track: number, at: number): boolean {
    const next = splitBlock(this.project.arr, track, at);
    if (next === this.project.arr) return false;
    this.edit((p) => { p.arr = splitBlock(p.arr, track, at); });
    return true;
  }

  /** Another scene's clip in the same block slot. */
  arrSetScene(track: number, start: number, scene: number) {
    if (!this.project.patterns[scene]) return;
    this.edit((p) => {
      const b = p.arr.find((x) => x.track === track && x.start === start);
      if (b) b.scene = scene;
    });
  }

  arrRemove(track: number, start: number) {
    if (this.sketching()) return;
    this.edit((p) => { p.arr = removeBlock(p.arr, track, start); });
  }

  /** The scene's clips, each as one block, after the end of the arrangement. Returns the bar where it starts, or -1 if nothing fits. */
  arrAppendScene(scene: number): number {
    const pt = this.project.patterns[scene];
    if (!pt) return -1;
    const start = arrBars(this.project.arr);
    const bars = Math.max(1, Math.ceil(pt.length / BAR_STEPS));
    if (start + bars > MAX_BARS) return -1;
    const tracks = this.project.tracks.map((_, i) => i).filter((i) => pt.has[i]);
    if (!tracks.length) return -1;
    this.edit((p) => { for (const track of tracks) p.arr = placeBlock(p.arr, { track, scene, start, bars }); });
    return start;
  }

  /**
   * The song from the rows of the clip grid: the given scenes one after another from bar 0, each clip a block as long as its
   * scene, replacing what was on the timeline, as ONE undo step. Scenes with no clips are skipped, and so is any that would run
   * past the end of the timeline. Returns how many scenes were placed (0 changes nothing).
   */
  arrFromScenes(scenes: number[]): number {
    if (this.sketching()) return 0;
    const placed: ArrBlock[] = [];
    let start = 0;
    let n = 0;
    for (const scene of scenes) {
      const pt = this.project.patterns[scene];
      if (!pt) continue;
      const tracks = this.project.tracks.map((_, i) => i).filter((i) => pt.has[i]);
      if (!tracks.length) continue;
      const bars = Math.max(1, Math.ceil(pt.length / BAR_STEPS));
      if (start + bars > MAX_BARS) break;
      for (const track of tracks) placed.push({ track, scene, start, bars });
      start += bars;
      n++;
    }
    if (!n) return 0;
    this.editSong((p) => {
      p.arr = placed.reduce((arr, blk) => placeBlock(arr, blk), [] as ArrBlock[]);
      delete p.marks; // the sections of the song that was there
      p.arrLoop = null;
    });
    return n;
  }

  /**
   * The timeline as an edit of its parts left it (`src/parts.ts`), or a way across the map (`src/rides.ts`): with the scenes it
   * writes, one undo step. The rides see to their new neighbours. False when a sketch session refuses a removal.
   */
  arrSetSong(next: SongEdit & Partial<RouteEdit>, removes = false): boolean {
    if (removes && this.sketching()) return false;
    this.writeSong(throughRides(this.project, next));
    return true;
  }

  /** What a command of the Board makes of a part (`src/live/change.ts`), one undo step. False when a sketch session refuses a removal. */
  applyChange(next: Change, removes = false): boolean {
    return this.arrSetSong({ ...next, arrLoop: this.project.arrLoop ?? null }, removes);
  }

  /** The song and its scenes written as they are: the rides in them are new, or seen to already. */
  private writeSong(next: RouteEdit, also: (p: Project) => void = () => {}) {
    this.edit((p) => {
      for (const { scene, pattern } of next.scenes) p.patterns[scene] = structuredClone(pattern);
      p.arr = next.arr.map((b) => ({ ...b }));
      if (next.marks.length) p.marks = next.marks.map((m) => ({ ...m }));
      else delete p.marks;
      p.arrLoop = p.arr.length && next.arrLoop ? { ...next.arrLoop } : null;
      if (!p.arr.length) p.mode = 'session';
      also(p);
    }, true, '', false);
  }

  // --- the map (src/map.ts): one undo step each ---

  /** A way across the map as the song (`suggestRoute`, `setRide`, `dropRide`). `play`: it is what plays from now on. */
  setRoute(next: RouteEdit, play = false): boolean {
    if (play && this.project.arr.length && this.sketching()) return false;
    this.writeSong(next, (p) => { if (play) p.mode = 'arrangement'; });
    return true;
  }

  /** Places made on the map (`placeAt`, `neighbours`), each in a scene that was empty; `open` is the one on screen from now on. */
  addPlaces(made: { scene: number; pattern: Pattern }[], open = this.project.current) {
    if (!made.length) return;
    this.edit((p) => {
      for (const { scene, pattern } of made) p.patterns[scene] = structuredClone(pattern);
      p.current = open;
    });
  }

  /** A place was dragged to (x, y) of the map; null: it stands where its sound puts it. `gesture` is the number of the drag. */
  movePlace(scene: number, at: [number, number] | null, gesture = '') {
    this.editShallow((p) => {
      p.patterns = p.patterns.map((pt, s) => {
        if (s !== scene) return pt;
        const { at: _, ...rest } = pt;
        return at ? { ...rest, at } : rest;
      });
    }, gesture ? `place:${gesture}` : 'knob:place');
  }

  /** A track that plays the clip of one scene wherever you are on the map; null: it goes with the places again. */
  pinTrack(track: number, scene: number | null) {
    const tracks = this.project.tracks.map((t, i) => {
      if (i !== track) return t;
      const { pin: _, ...rest } = t;
      return scene === null ? rest : { ...rest, pin: scene };
    });
    this.writeSong(remadeRides({ ...this.project, tracks }), (p) => { p.tracks = structuredClone(tracks); });
  }

  /** A planned song (`planSong`): the varied copy of the loop in its scene, the timeline and its sections. One undo step; the timeline plays. */
  arrSong(plan: SongPlan) {
    this.editSong((p) => {
      const src = p.patterns[plan.scene];
      if (plan.alt >= 0) {
        const pt = emptyPattern(p.patterns[plan.alt].name, p.tracks.length, src.length);
        for (const { track, row, n } of plan.rows) {
          pt.steps[track] = structuredClone(fitRow(row, src.length));
          pt.trackLen[track] = n;
          pt.has[track] = true;
        }
        if (src.auto) pt.auto = structuredClone(src.auto);
        if (src.timbre) pt.timbre = structuredClone(src.timbre);
        p.patterns[plan.alt] = pt;
      }
      p.arr = plan.arr.map((b) => ({ ...b }));
      p.marks = cleanMarks(plan.marks);
      p.arrLoop = null;
      p.mode = 'arrangement';
    });
  }

  /** A ready-made track (`trackIdeas`): the timeline and its sections replaced, in one undo step; the timeline plays. */
  arrIdea(arr: ArrBlock[], marks: Mark[]): boolean {
    if (this.project.arr.length && this.sketching()) return false;
    this.editSong((p) => {
      p.arr = arr.map((b) => ({ ...b }));
      p.marks = cleanMarks(marks);
      p.arrLoop = null;
      p.mode = 'arrangement';
    });
    return true;
  }

  arrClear() {
    if (this.sketching()) return;
    this.editSong((p) => { p.arr = []; p.mode = 'session'; p.arrLoop = null; });
  }

  /** Moves and resizes a block in one undo step (a drag on the timeline). */
  arrSet(track: number, start: number, to: number, bars: number) {
    const b = this.project.arr.find((x) => x.track === track && x.start === start);
    if (!b || (to === start && bars === b.bars)) return;
    this.edit((p) => {
      const rest = p.arr.filter((x) => !(x.track === track && x.start === start));
      p.arr = placeBlock(rest, { ...b, start: Math.max(0, Math.min(MAX_BARS - 1, to)), bars });
    });
  }

  /** The timeline loops this range; null loops the whole arrangement. Not an undo step, like a locator. */
  arrSetLoop(loop: ArrLoop | null) {
    this.editShallow((p) => { p.arrLoop = validLoop(loop); });
  }

  /** Recording Session launches into the timeline: one take (`pass`) is one undo step. */
  arrRecord(bars: { track: number; scene: number }[], bar: number, pass: number) {
    if (!bars.length || bar >= MAX_BARS) return;
    this.edit((p) => { for (const b of bars) p.arr = recordBar(p.arr, b.track, b.scene, bar); }, true, `arrrec:${pass}`);
  }

  // --- arranging by subtraction ---

  /** Every track plays its clip through `bars` bars at once (replacing the timeline): then take things away. */
  arrFillAll(scene: number, bars: number) {
    const arr = fillAll(this.project, scene, bars);
    if (!arr.length) return;
    this.editSong((p) => { p.arr = arr; p.arrLoop = null; });
  }

  /** The layering form (tracks come in one by one, then leave in reverse), replacing the timeline. */
  arrLayer(scene: number, bars: number, every = 4) {
    const arr = layering(this.project, scene, bars, every);
    if (!arr.length) return;
    this.editSong((p) => { p.arr = arr; p.arrLoop = null; });
  }

  /** Cuts bars [from, to) out of one track (an erase drag); one undo step. */
  arrErase(track: number, from: number, to: number) {
    if (this.sketching()) return;
    const next = eraseRange(this.project.arr, track, from, to);
    if (next.length === this.project.arr.length && next.every((b, i) => b === this.project.arr[i])) return;
    this.edit((p) => { p.arr = eraseRange(p.arr, track, from, to); });
  }

  /** Section markers (empty list = none). */
  arrSetMarks(marks: Mark[]) {
    this.edit((p) => {
      const m = cleanMarks(marks);
      if (m.length) p.marks = m;
      else delete p.marks;
    });
  }

  /** Markers of a form over the arrangement's length (or `bars` when it is empty). */
  arrSkeleton(form: FormId, bars: number) {
    this.arrSetMarks(skeleton(form, bars));
  }

  // --- finishing ---

  /**
   * An ending after the arrangement, from what plays in its last bar:
   *  - 'loop': that bar, copied into an empty scene, repeated `bars` times (a short loop as an ending)
   *  - 'strip': every track goes on and one leaves each bar, top line first, until the pulse is alone
   *  - 'stop': one last hit of everything on a downbeat
   * Returns the bar it starts at, or an error: 'empty' (no arrangement), 'full' (no room / no empty scene).
   */
  arrEnding(kind: 'loop' | 'strip' | 'stop', bars = 4, name = 'Ending'): number | 'empty' | 'full' {
    const p0 = this.project;
    const at = arrBars(p0.arr);
    if (!at) return 'empty';
    const playing = blocksAt(p0.arr, at - 1);
    if (!playing.length) return 'empty';
    const need = kind === 'stop' ? 1 : kind === 'loop' ? bars : playing.length;
    if (at + Math.min(need, 1) > MAX_BARS) return 'full';
    const scene = kind === 'strip' ? -1 : emptyScene(p0.patterns);
    if (kind !== 'strip' && scene < 0) return 'full';
    this.edit((p) => {
      if (kind === 'strip') {
        p.arr = stripDown(p.arr, playing.map((b) => ({ track: b.track, kind: p.tracks[b.track].kind, scene: b.scene })), at);
        return;
      }
      const pt = p.patterns[scene];
      pt.name = name;
      pt.length = BAR_STEPS;
      for (const b of playing) {
        const src = p.patterns[b.scene];
        const bar = barOfClip(src.steps[b.track], src.trackLen[b.track] ?? src.length, clipBar(b, at - 1));
        pt.steps[b.track] = kind === 'stop' ? stopHit(bar, isMelodic(p.tracks[b.track].kind)) : bar;
        pt.trackLen[b.track] = BAR_STEPS;
        pt.has[b.track] = true;
        p.arr = placeBlock(p.arr, { track: b.track, scene, start: at, bars: kind === 'stop' ? 1 : Math.min(bars, MAX_BARS - at) });
      }
      pt.trackLen = pt.trackLen.map((n) => Math.min(n, BAR_STEPS));
    });
    return at;
  }

  /**
   * Something that happens only once, in bar `bar` of the arrangement:
   *  - 'vary': every clip playing there changes one thing for that bar only (a new scene holds the copies)
   *  - 'drums': the drums drop out for that bar
   *  - 'silence': everything stops for that bar (the effects ring on)
   * Returns false when nothing plays there (or 'vary' finds no empty scene).
   */
  arrOneOff(bar: number, kind: 'vary' | 'drums' | 'silence', seed = 1, name = 'Once'): boolean {
    const playing = blocksAt(this.project.arr, bar);
    const drums = (t: number) => ['kick', 'snare', 'hat'].includes(this.project.tracks[t].kind);
    const hit = kind === 'drums' ? playing.filter((b) => drums(b.track)) : playing;
    if (!hit.length) return false;
    const scene = kind === 'vary' ? emptyScene(this.project.patterns) : -1;
    if (kind === 'vary' && scene < 0) return false;
    this.edit((p) => {
      if (kind !== 'vary') {
        for (const b of hit) p.arr = eraseRange(p.arr, b.track, bar, bar + 1);
        return;
      }
      const pt = p.patterns[scene];
      pt.name = name;
      pt.length = BAR_STEPS;
      const rng = mulberry32(seed);
      for (const b of hit) {
        const src = p.patterns[b.scene];
        const one = barOfClip(src.steps[b.track], src.trackLen[b.track] ?? src.length, clipBar(b, bar));
        pt.steps[b.track] = mutate(one, BAR_STEPS, 'any', rng, p.key, isMelodic(p.tracks[b.track].kind)).row;
        pt.trackLen[b.track] = BAR_STEPS;
        pt.has[b.track] = true;
        p.arr = placeBlock(p.arr, { track: b.track, scene, start: bar, bars: 1 });
      }
      pt.trackLen = pt.trackLen.map((n) => Math.min(n, BAR_STEPS));
    });
    return true;
  }

  /**
   * Rendering as commitment: the audio of `track`'s clip in `scene` (already rendered and registered as
   * sample `sampleId`, `bars` bars long) goes onto a new sampler track as one slice per bar, playing in
   * that scene; the original track is muted. One undo step. Returns the new track, or -1.
   */
  freezeClip(track: number, scene: number, sampleId: string, name: string, bars: number): number {
    if (this.project.tracks.length >= 16 || !this.project.patterns[scene]?.has[track]) return -1;
    let made = -1;
    this.edit((p) => {
      if (!addTrack(p, 'sampler')) return;
      made = p.tracks.length - 1;
      const t = p.tracks[made];
      t.name = name.slice(0, 24);
      t.sample = sampleId;
      t.sampleName = name;
      t.slices = bars;
      t.vol = 0;
      t.sendA = 0;
      t.sendB = 0;
      t.duck = 0;
      t.params = { ...t.params, decay: 1, tone: 1, tune: 0 };
      const pt = p.patterns[scene];
      const row = Array.from({ length: pt.length }, emptyStep);
      for (let b = 0; b < bars && b * BAR_STEPS < pt.length; b++) row[b * BAR_STEPS] = { ...emptyStep(), on: true, notes: [b], vel: 1 };
      pt.steps[made] = row;
      pt.trackLen[made] = pt.length;
      pt.has[made] = true;
      p.tracks[track].muted = true;
    });
    return made;
  }

  /** Arrangement plays the timeline, Session plays what you launch. Switching is not an undo step. */
  setMode(mode: 'session' | 'arrangement') {
    this.editShallow((p) => { p.mode = mode === 'arrangement' && p.arr.length ? 'arrangement' : 'session'; });
  }
}
