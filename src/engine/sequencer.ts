import type { ArpMode, Follow, Project, Step, StepLocks, TrackKind } from '../model';

export interface Trigger {
  track: number;
  /** which of the scene's sounds the note has (timbre.ts) */
  of?: number;
  notes: number[];
  vel: number;
  prob: number;
  ratchet: number;
  nudge: number;
  /** glide into this note from the previous one (bass/lead) */
  slide: boolean;
  /** the next step of this track slides in: hold this note into it */
  legato: boolean;
  /** steps the note sounds for (1 = the usual single step) */
  len: number;
  accent: boolean;
  locks?: StepLocks;
}

/** Monophonic tracks that can glide between notes. */
export const canSlide = (kind: TrackKind) => kind === 'bass' || kind === 'lead';

export interface TriggerOptions {
  /** FILL held on the Live page */
  fill?: boolean;
}

/** One actual sound to start: `offset` seconds after the step's clock time. */
export interface Hit {
  offset: number;
  vel: number;
  notes: number[];
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** each ratchet hit is a little quieter than the last */
export const RATCHET_DECAY = 0.85;

/** Which of `notes` (sorted ascending) the arpeggiator plays at sub-step `i`. */
export function arpNote(notes: number[], mode: ArpMode, i: number, rng: () => number = Math.random): number {
  const n = notes.length;
  if (n <= 1 || mode === 'off') return notes[0];
  if (mode === 'random') return notes[Math.min(n - 1, Math.floor(rng() * n))];
  const cycle = mode === 'updown' ? 2 * n - 2 : n;
  const k = ((i % cycle) + cycle) % cycle;
  if (mode === 'up') return notes[k];
  if (mode === 'down') return notes[n - 1 - k];
  return notes[k < n ? k : cycle - k]; // updown: 0..n-1, then back down to 1
}

export interface ArpOptions {
  mode: ArpMode;
  /** step position in the pattern; the arp advances one note per hit, so it runs across steps */
  stepIndex: number;
}

/**
 * Turns one triggered step into the hits that should sound: applies the probability roll,
 * splits the step into `ratchet` equal sub-hits and shifts everything by `nudge`.
 * `rng` returns [0, 1); pass a fixed one in tests.
 */
export function expandHits(t: Trigger, stepSeconds: number, rng: () => number = Math.random, arp?: ArpOptions): Hit[] {
  if (rng() >= clamp(t.prob, 0, 1)) return [];
  const n = clamp(Math.round(t.ratchet), 1, 4);
  const nudge = clamp(t.nudge, -0.5, 0.5) * stepSeconds;
  const arpeggiate = !!arp && arp.mode !== 'off' && t.notes.length > 1;
  return Array.from({ length: n }, (_, k) => ({
    offset: nudge + (k * stepSeconds) / n,
    vel: t.vel * Math.pow(RATCHET_DECAY, k),
    notes: arpeggiate ? [arpNote(t.notes, arp!.mode, arp!.stepIndex * n + k, rng)] : t.notes,
  }));
}

/** Which tracks are audible given mute/solo state. */
export function audibleTracks(project: Project): boolean[] {
  const anySolo = project.tracks.some((t) => t.solo);
  return project.tracks.map((t) => (anySolo ? t.solo : !t.muted));
}

/**
 * Which tracks drive the sidechain: every kick that is audible or only silenced by someone else's solo.
 * So a soloed track, a stem and a frozen clip keep the pumping they have in the mix; muting the kick removes it.
 */
export function duckSources(project: Project): boolean[] {
  const audible = audibleTracks(project);
  return project.tracks.map((t, i) => t.kind === 'kick' && (audible[i] || !t.muted));
}

/** Dice for one step of one track that fall the same way every time. */
export function seededDice(track: number, step: number): () => number {
  let x = (Math.imul(track + 2, 0x9e3779b1) ^ Math.imul(step + 1, 0x85ebca6b)) >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Loop length of one track inside its pattern. */
export const trackLength = (pattern: Project['patterns'][number], track: number) => Math.max(1, Math.min(pattern.trackLen?.[track] ?? pattern.length, pattern.length));

/**
 * How many steps the note at `i` sounds: its own `len`, cut short on a mono track by the next
 * switched-on step (a mono voice can't hold two notes). Chords may overlap freely.
 */
export function noteGate(row: Step[], i: number, trackLen: number, len: number, mono: boolean): number {
  const want = Math.max(1, Math.min(Math.round(len), trackLen));
  if (!mono || want === 1) return want;
  for (let k = 1; k < want; k++) if (row[(i + k) % trackLen]?.on) return k;
  return want;
}

/** Longest cycle a step's a:b condition may have. */
export const MAX_EVERY = 8;

/**
 * Pure: does switched-on step `s` play on pass `pass` (0 = the first time through the track's loop
 * since its clip started) with FILL held or not? Combines the FILL / first condition with the a:b cycle.
 */
export function stepPlays(s: Step | undefined, pass: number, fill: boolean): boolean {
  if (!s?.on) return false;
  switch (s.cond) {
    case 'fill': if (!fill) return false; break;
    case 'nofill': if (fill) return false; break;
    case 'first': if (pass !== 0) return false; break;
    case 'notfirst': if (pass === 0) return false; break;
  }
  if (s.every) {
    const b = Math.max(1, Math.min(MAX_EVERY, Math.round(s.every[1])));
    const a = Math.max(1, Math.min(b, Math.round(s.every[0])));
    if (((pass % b) + b) % b !== a - 1) return false;
  }
  return true;
}

/** Short label of a step's condition for the grid ("1:2", "1st", "F"…), empty when it always plays. */
export function condLabel(s: Step): string {
  const c = s.cond === 'fill' ? 'F' : s.cond === 'nofill' ? '¬F' : s.cond === 'first' ? '1st' : s.cond === 'notfirst' ? '¬1st' : '';
  const e = s.every ? `${s.every[0]}:${s.every[1]}` : '';
  return [c, e].filter(Boolean).join(' ');
}

/** Which step of track `track` plays at `pos` steps into the pattern: each track loops over its own length. */
export function trackStep(pattern: Project['patterns'][number], track: number, pos: number): number {
  const len = Math.max(1, Math.min(pattern.trackLen?.[track] ?? pattern.length, pattern.length));
  return ((pos % len) + len) % len;
}

/**
 * Pure: what track `track` plays `pos` steps after its clip (scene `patternIndex`) started.
 * Null when the clip has nothing there or the track is silenced.
 */
export function triggerForTrack(project: Project, patternIndex: number, track: number, pos: number, opts: TriggerOptions = {}, audible = audibleTracks(project)): Trigger | null {
  const pattern = project.patterns[patternIndex];
  const row = pattern?.steps[track];
  if (!pattern || !row) return null;
  const loop = trackLength(pattern, track);
  const plays = (s: Step | undefined, at: number) => stepPlays(s, Math.floor(Math.max(0, at) / loop), !!opts.fill);
  const s = row[trackStep(pattern, track, pos)];
  if (!plays(s, pos) || !audible[track]) return null;
  const kind = project.tracks[track].kind;
  const mono = canSlide(kind);
  const ratchet = s.ratchet ?? 1;
  const len = ratchet === 1 ? noteGate(row, trackStep(pattern, track, pos), trackLength(pattern, track), s.len ?? 1, mono) : 1;
  const next = row[trackStep(pattern, track, pos + len)];
  return {
    track,
    notes: s.notes,
    vel: s.vel,
    prob: s.prob ?? 1,
    ratchet: s.ratchet ?? 1,
    nudge: s.nudge ?? 0,
    slide: mono && !!s.slide,
    len,
    legato: mono && ratchet === 1 && plays(next, pos + len) && !!next.slide,
    accent: !!s.accent,
    locks: s.locks,
    of: s.of,
  };
}

/**
 * Pure: what should sound `pos` steps after the whole scene started (every track on the same clock).
 * `pos` keeps counting across repeats of the pattern so shorter tracks drift against the bar.
 */
export function triggersAt(project: Project, patternIndex: number, pos: number, opts: TriggerOptions = {}): Trigger[] {
  const pattern = project.patterns[patternIndex];
  if (!pattern) return [];
  const audible = audibleTracks(project);
  const out: Trigger[] = [];
  pattern.steps.forEach((_, track) => {
    const t = triggerForTrack(project, patternIndex, track, pos, opts, audible);
    if (t) out.push(t);
  });
  return out;
}

/** Which tracks of a scene hold a clip: the flag, or any switched-on step (a pattern built without the flag still plays). */
export function clipsOf(pattern: Project['patterns'][number] | undefined): boolean[] {
  if (!pattern) return [];
  return pattern.steps.map((row, t) => !!pattern.has?.[t] || row.some((s) => s.on));
}

/** A clip with at least one note in it. Generate writes only where there is none; what is there already is for Develop. */
export function holdsNotes(pattern: Project['patterns'][number] | undefined, track: number): boolean {
  if (!pattern?.steps[track]) return false;
  return pattern.steps[track].slice(0, trackLength(pattern, track)).some((s) => s.on);
}

/** The scene where these tracks can all get a new clip: `from` when nothing is written there, else the next with free slots (around the end). -1: none. */
export function newClipScene(project: Project, tracks: number[], from: number): number {
  const { patterns } = project;
  if (tracks.every((t) => !holdsNotes(patterns[from], t))) return from;
  for (let k = 1; k < patterns.length; k++) {
    const i = (from + k) % patterns.length;
    const has = clipsOf(patterns[i]);
    if (tracks.every((t) => !has[t])) return i;
  }
  return -1;
}

/** What one Session track is doing: playing scene `clip` (null = stopped) since global step `started`. */
export interface TrackLaunch {
  clip: number | null;
  started: number;
  /** waiting for the launch boundary: a scene index, STOP, or null for nothing */
  queued: number | null;
}

/** queued value meaning "stop this track at the boundary" */
export const STOP = -1;

/** Does a queued launch fire at global step `g`? `quant` = 1 means at once. */
export const isBoundary = (g: number, quant: number) => quant <= 1 || g % quant === 0;

/** Applies queued launches that are due at global step `g`; tracks without a due queue are returned unchanged. */
export function applyLaunches(tracks: TrackLaunch[], g: number, quant: number): TrackLaunch[] {
  if (!isBoundary(g, quant)) return tracks;
  return tracks.map((t) => {
    if (t.queued === null) return t;
    if (t.queued === STOP) return { clip: null, started: g, queued: null };
    // launching the clip that is already playing keeps it going
    if (t.queued === t.clip) return { ...t, queued: null };
    return { clip: t.queued, started: g, queued: null };
  });
}

/** Queue scene `scene` on every track that has a clip there; tracks without one stop. */
export function queueScene(tracks: TrackLaunch[], has: boolean[], scene: number): TrackLaunch[] {
  return tracks.map((t, i) => ({ ...t, queued: has[i] ? scene : STOP }));
}

/**
 * Pure: the clip track `track` moves to when the follow action `f` of scene `from` fires — a scene index,
 * STOP, or null to keep looping (no other clip to go to). `has[s]` = scene s holds a clip on this track.
 */
export function followTarget(f: Follow, from: number, has: boolean[], rng: () => number): number | null {
  const scenes = has.flatMap((h, s) => (h ? [s] : []));
  const n = has.length;
  const step = (dir: number) => {
    for (let k = 1; k < n; k++) {
      const s = (((from + dir * k) % n) + n) % n;
      if (has[s]) return s;
    }
    return null;
  };
  switch (f.action) {
    case 'stop': return STOP;
    case 'next': return step(1);
    case 'prev': return step(-1);
    case 'first': return scenes.length ? scenes[0] : null;
    case 'random': return scenes.length ? scenes[Math.floor(rng() * scenes.length) % scenes.length] : null;
    case 'other': {
      const others = scenes.filter((s) => s !== from);
      return others.length ? others[Math.floor(rng() * others.length) % others.length] : null;
    }
  }
}

/**
 * Pure: applies the follow actions that are due at global step `g`. A playing clip with a follow action and
 * nothing queued by hand moves on every `bars` bars after it started (if its chance roll passes): the new clip
 * starts at `g`, and a 'random' landing on the same clip restarts it.
 */
export function applyFollow(tracks: TrackLaunch[], project: Project, g: number, rng: () => number = Math.random): TrackLaunch[] {
  let hasCache: boolean[][] | null = null;
  const column = (track: number) => {
    hasCache ??= project.patterns.map((pt) => clipsOf(pt));
    return hasCache.map((h) => !!h[track]);
  };
  return tracks.map((t, track) => {
    if (t.clip === null || t.queued !== null) return t;
    const f = project.patterns[t.clip]?.follow?.[track];
    if (!f) return t;
    const every = Math.max(1, Math.round(f.bars)) * 16;
    const ran = g - t.started;
    if (ran <= 0 || ran % every !== 0) return t;
    if (rng() >= Math.max(0, Math.min(1, f.chance))) return t;
    const to = followTarget(f, t.clip, column(track), rng);
    if (to === null) return t;
    if (to === STOP) return { clip: null, started: g, queued: null };
    return { clip: to, started: g, queued: null };
  });
}

/** The scene all queued tracks agree on, or null. */
export function queuedSceneOf(tracks: TrackLaunch[]): number | null {
  const q = tracks.filter((t) => t.queued !== null && t.queued !== STOP);
  if (!q.length) return null;
  return q.every((t) => t.queued === q[0].queued) ? q[0].queued : null;
}

/** Step sound for one hit: the track's macros with the step's locks and accent on top. */
export function effectiveParams(params: { tune: number; decay: number; tone: number }, locks: StepLocks | undefined, accent: boolean, drum: boolean) {
  const tone = locks?.tone ?? params.tone;
  return {
    tune: params.tune + (locks?.tune ?? 0),
    decay: locks?.decay ?? params.decay,
    tone: accent && !drum ? Math.min(1, tone + ACCENT_TONE) : tone,
  };
}

export const ACCENT_TONE = 0.2;
export const ACCENT_VEL = 0.3;
/** a held note overlaps the sliding one by this much, so the glide starts before any release */
export const LEGATO_OVERLAP = 0.03;

/**
 * Pattern changes are quantised to the bar: a queued pattern takes over when the
 * playhead wraps to step 0. Returns the pattern to play at `step`.
 */
export function resolvePattern(current: number, queued: number | null, step: number): number {
  return step === 0 && queued !== null ? queued : current;
}

export interface DuckPoint {
  time: number;
  gain: number;
}

export const DUCK_ATTACK = 0.004;

/**
 * Gain automation for one kick: dive to `1 - amount` almost at once, then ramp back to 1
 * over `release` seconds. Returns the two ramp targets after the kick's own time.
 */
export function duckPoints(time: number, amount: number, release: number): [DuckPoint, DuckPoint] {
  const a = Math.min(1, Math.max(0, amount));
  const r = Math.max(0.01, release);
  return [
    { time: time + DUCK_ATTACK, gain: 1 - a },
    { time: time + DUCK_ATTACK + r, gain: 1 },
  ];
}

/**
 * How many steps a key held for `seconds` lasts. `nudge` is how far off the grid it went down, in steps: a note
 * snapped to the grid has its end snapped too, one that keeps its own timing keeps its own length.
 */
export function heldSteps(seconds: number, stepSeconds: number, nudge: number, keepTiming: boolean): number {
  return Math.max(1, Math.round(seconds / stepSeconds + (keepTiming ? 0 : nudge)));
}

/** Where the sequencer was at a moment of the audio clock: kept for the last few steps. */
export interface TickMark {
  time: number;
  pattern: number;
  /** steps since the pattern started */
  pos: number;
}

export interface Placement {
  pattern: number;
  pos: number;
  /** how far off the grid the hit was, in steps (-0.5..0.5) */
  nudge: number;
  /** the step has not been played yet, so the sequencer would play this hit a second time */
  ahead: boolean;
}

/**
 * Live recording: the step a hit at audio-clock time `t` belongs to. `ticks` are the steps
 * played most recently (oldest first); the step after the last one is a candidate too, so a
 * hit a little early lands on the beat it was meant for. Null when nothing has played yet.
 */
export function quantizeHit(t: number, ticks: TickMark[], stepSeconds: number): Placement | null {
  if (!ticks.length) return null;
  const last = ticks[ticks.length - 1];
  const next = { time: last.time + stepSeconds, pattern: last.pattern, pos: last.pos + 1 };
  let best = next;
  for (const c of ticks) if (Math.abs(t - c.time) < Math.abs(t - best.time)) best = c;
  const nudge = clamp((t - best.time) / stepSeconds, -0.5, 0.5);
  return { pattern: best.pattern, pos: best.pos, nudge, ahead: best === next };
}
