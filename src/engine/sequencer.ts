import type { ArpMode, Project, SongEntry, Step, StepLocks, TrackKind } from '../model';

export interface Trigger {
  track: number;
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
  const plays = (s: Step | undefined) => !!s?.on && (s.cond === 'fill' ? !!opts.fill : s.cond === 'nofill' ? !opts.fill : true);
  const s = row[trackStep(pattern, track, pos)];
  if (!plays(s) || !audible[track]) return null;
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
    legato: mono && ratchet === 1 && plays(next) && !!next.slide,
    accent: !!s.accent,
    locks: s.locks,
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

/** Next position in the song chain after finishing one pass of the current entry. Wraps to the start. */
export function advanceSong(song: SongEntry[], idx: number, rep: number): { idx: number; rep: number } {
  if (song.length === 0) return { idx: 0, rep: 0 };
  const entry = song[idx];
  if (entry && rep + 1 < Math.max(1, entry.repeats)) return { idx, rep: rep + 1 };
  return { idx: (idx + 1) % song.length, rep: 0 };
}

/** Total length of one run through the song, in steps. */
export function songSteps(project: Project): number {
  return project.song.reduce((sum, e) => {
    const len = project.patterns[e.pattern]?.length ?? 0;
    return sum + len * Math.max(1, e.repeats);
  }, 0);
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
