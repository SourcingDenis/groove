/** The welcome tour: what to show, and when to offer it. Pure data and logic; the overlay is ui/Tour.svelte. */

export type TourTab = 'ideas' | 'create' | 'arrange' | 'mix' | 'perform';
/** A place of the phone's interface. */
export type TourPlace = 'map' | 'clips' | 'pads' | 'song' | 'mix';

/**
 * What the person is asked to do on a step. `play`: something sounds; `clip`: a clip is made; `edit`: the project changed;
 * `menu`: a right-click menu was opened; `many`: several clips are selected; `find`: the command palette was opened; `hit`: a pad was played; `walk`: the dot of the map was moved.
 */
export type TourDeed = 'play' | 'clip' | 'edit' | 'menu' | 'many' | 'find' | 'hit' | 'walk';

export interface TourStep {
  id: string;
  /** view that must be open for the target to exist */
  tab: TourTab;
  /** the same on a phone or tablet */
  place?: TourPlace;
  /** `data-tour` value of the element to highlight; none = a centred card */
  target?: string;
  /** the card stands at the top of a phone: what is pressed is in the lower part */
  high?: boolean;
  /** tab of the sound page it is on */
  sound?: 'sound' | 'effects' | 'create';
  /** skipped instead of shown centred when the target is not on the screen (e.g. the strip under a grid without clips) */
  optional?: boolean;
  /** the step is over once this is done; the way on without it is always there */
  until?: TourDeed;
  /** what to do, one line: shown apart from the text and ticked off */
  task?: string;
  /** in a project without a single clip there is nothing to press yet */
  empty?: { task: string; until: TourDeed };
  /** tour version that introduced the step (default 1); returning visitors are shown only the newer ones */
  since?: number;
  /** only in the "what's new" tour */
  newOnly?: boolean;
  /** English source text; the overlay passes all of it through tl(). `{find}` is the key of the palette, `{mod}` is Ctrl or ⌘ */
  title: string;
  body: string;
}

/** Raise this when steps are added: people who saw an older tour are offered just the new steps once. */
export const TOUR_VERSION = 5;

/** The computer's tour: done with the hands, in the order a beat is made. What each thing is for in full is in the help. */
export const TOUR: TourStep[] = [
  { id: 'welcome', tab: 'create', title: 'Welcome to Groove', body: 'Let us make a little music: a few short steps, and you do each one yourself. Whatever you change, Undo brings back.' },
  { id: 'whatsnew', tab: 'create', newOnly: true, since: 5, title: "What's new", body: 'Clips show their notes, one search finds everything, the right button opens a menu, and the notes and the sound are at hand in Song and Mix. Try it in a minute.' },
  { id: 'clips', tab: 'create', target: 'clips', until: 'play', title: 'Clips', body: 'Each cell is a clip: a track in a scene. A clip starts in time with the rest and goes round until you stop it.', task: 'Start a clip, or a whole scene with ▶', empty: { task: 'Click an empty slot to make a clip', until: 'clip' } },
  { id: 'grid', tab: 'create', target: 'grid', until: 'edit', title: 'Its notes', body: 'The notes of the chosen clip are under the grid, and you can change them while it plays. Hold a step for its chance, accent and repeats.', task: 'Click a few empty steps' },
  { id: 'presets', tab: 'create', target: 'presets', sound: 'sound', since: 5, until: 'edit', title: 'Its sound', body: 'The sound of the same track is on the right. The triangle only plays a preset, its name takes it. Effects and Create are the tabs beside it.', task: 'Take another preset' },
  { id: 'menu', tab: 'create', target: 'clips', since: 5, until: 'menu', title: 'The right button', body: 'A clip, a scene number, a track name, a block of the song, a mixer strip: each has a menu of what can be done with it.', task: 'Right-click a clip' },
  { id: 'many', tab: 'create', target: 'clips', since: 5, newOnly: true, until: 'many', title: 'Several clips at once', body: 'Move, copy or delete them together: one Undo brings all of them back. {mod} + click adds one at a time.', task: 'Click a clip, then Shift + click another slot' },
  { id: 'song', tab: 'arrange', target: 'arr-switch', since: 5, until: 'edit', title: 'Song', body: 'Clips become blocks on a timeline. Double-click a block and its notes open right under it.', task: 'Take a ready-made track, or click an empty bar' },
  { id: 'mixer', tab: 'mix', target: 'mixer', until: 'edit', title: 'Mix', body: 'A strip for every track: level, pan, delay, reverb and the kick’s push. Balance the mix sets the levels for you.', task: 'Move a fader' },
  { id: 'tabs', tab: 'create', target: 'tabs', title: 'The other views', body: 'Ideas records a hum or a sound. Muse and Rack are other ways to look for music and to see it. Pads are for playing by hand, with effects.' },
  { id: 'find', tab: 'create', target: 'find', since: 5, until: 'find', title: 'Find anything', body: 'A command, a track to mute, a sound, an article of the help: type a word or two and press Enter.', task: 'Press {find}' },
  { id: 'done', tab: 'create', target: 'settings', title: "You're ready", body: 'This tour can be started again in Settings, and every screen has a ? that explains it. The project name on the left opens your other beats, Export takes the music out.' },
];

/** The simple interface of phones and tablets has a map, four places around it and one menu: a short tour of its own, played with a finger. */
export const PHONE_TOUR: TourStep[] = [
  { id: 'p-welcome', tab: 'create', place: 'map', title: 'Welcome to Groove', body: 'Four places at the bottom: Map, Clips, Pads and Mix, with ▶ between them. Try each one: whatever you change, Undo brings back.' },
  { id: 'p-map', tab: 'create', place: 'map', target: 'simple-map', until: 'walk', title: 'Map', body: 'The whole track at once: every place is a state of your beat, and the amber dot is you. Between two places you hear a bit of both.', task: 'Drag the dot, or tap a place' },
  { id: 'p-grid', tab: 'create', place: 'clips', target: 'simple-grid', until: 'play', title: 'Clips', body: 'A column is an instrument, a row is a part of the song.', task: 'Tap a clip: it starts to play', empty: { task: 'Tap + to make a clip', until: 'clip' } },
  { id: 'p-strip', tab: 'create', place: 'clips', target: 'simple-strip', optional: true, title: 'The clip you tapped', body: 'Stop it, open its notes, change its sound or copy it one row down. Holding a clip shows more.' },
  { id: 'p-rail', tab: 'create', place: 'clips', target: 'simple-rail', title: 'Rows', body: 'A number with ▶ plays the whole row at once. ■ at the top stops everything.' },
  { id: 'p-gen', tab: 'create', place: 'clips', target: 'simple-grid', title: 'Let Groove write it', body: 'In an empty clip press Generate: a line appears on the notes and plays. Another rolls again, Use keeps it. A clip that has notes shows Develop instead.' },
  { id: 'p-pads', tab: 'create', place: 'pads', target: 'simple-surface', until: 'hit', title: 'Pads', body: 'Play along by hand: pads, keys, an XY pad for effects. ● records it into a clip, Capture keeps what you have just played.', task: 'Tap the pads' },
  { id: 'p-song', tab: 'create', place: 'song', target: 'simple-song', high: true, until: 'edit', title: 'Song', body: 'The line under the map is your song, and Song beside it opens this screen: its parts, one under another. Tap a cell to switch an instrument on or off in a part.', task: 'Make a song from the rows, or tap a scene below' },
  { id: 'p-mix', tab: 'create', place: 'mix', target: 'simple-mix', until: 'edit', title: 'Mix', body: 'A fader for every instrument, as many at once as you have fingers. A double tap returns it to 0 dB.', task: 'Move a fader' },
  { id: 'p-more', tab: 'create', place: 'map', target: 'simple-more', title: 'Everything else', body: 'Ideas, sharing and export, tempo and key, history, help and settings. This tour is in the settings too.' },
];

/** The task of a step in this project, if it has one. A deed that is already done is not asked for. */
export function taskOf(s: TourStep, hasClips: boolean): { task: string; until: TourDeed } | null {
  if (s.empty && !hasClips) return s.empty;
  return s.task && s.until ? { task: s.task, until: s.until } : null;
}

export interface Box { x: number; y: number; w: number; h: number }
/** Where the card stands: beside what it is about, on the first side with room. null: over it, at the far end of the screen. */
export function cardSpot(hole: Box, card: { w: number; h: number }, vw: number, vh: number, gap = 12): { x: number; y: number } | null {
  const hold = (at: number, size: number, room: number) => Math.max(gap, Math.min(room - size - gap, at));
  const midX = hold(hole.x + hole.w / 2 - card.w / 2, card.w, vw);
  if (vw >= 600) {
    const y = hold(hole.y, card.h, vh);
    if (hole.x + hole.w + gap + card.w + gap <= vw) return { x: hole.x + hole.w + gap, y };
    if (hole.x - gap - card.w >= gap) return { x: hole.x - gap - card.w, y };
  }
  if (hole.y + hole.h + gap + card.h + gap <= vh) return { x: midX, y: hole.y + hole.h + gap };
  if (hole.y - gap - card.h >= gap) return { x: midX, y: hole.y - gap - card.h };
  return null;
}

const KEY = 'groove.tour';
const VERSION_KEY = 'groove.tour.v';

export interface Env {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** automated browsers: no auto-start, so the overlay never gets in the way of scripted checks */
  webdriver?: boolean;
}

/** The newest tour version this browser has seen: 0 = never. A tour finished before versions existed counts as 1. */
export function tourSeenVersion(storage: Env['storage']): number {
  try {
    if (storage?.getItem(KEY) !== 'done') return 0;
    const v = Number(storage.getItem(VERSION_KEY));
    return Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1;
  } catch { return 0; }
}

export const tourSeen = (storage: Env['storage']) => tourSeenVersion(storage) >= TOUR_VERSION;

export function markTourSeen(storage: Env['storage']) {
  try {
    storage?.setItem(KEY, 'done');
    storage?.setItem(VERSION_KEY, String(TOUR_VERSION));
  } catch { /* no storage: it will be offered again next time */ }
}

export type TourMode = 'full' | 'new';

/** The whole tour for a first visit, only what came after the version seen for a returning one. */
export function tourSteps(mode: TourMode, seen = 0): TourStep[] {
  if (mode === 'full') return TOUR.filter((s) => !s.newOnly);
  return TOUR.filter((s) => (s.since ?? 1) > seen);
}

/** What to offer on start-up: the full tour once, the "what's new" steps once per tour version, else nothing. */
export function tourToOffer(env: Env): TourMode | null {
  if (env.webdriver) return null;
  const seen = tourSeenVersion(env.storage);
  if (seen === 0) return 'full';
  return seen < TOUR_VERSION ? 'new' : null;
}

/** Offer the tour on the first visit only. */
export function shouldAutoStart(env: Env): boolean {
  return tourToOffer(env) === 'full';
}

/** One-time hints on a panel: dismissed once, remembered in localStorage. */
export function hintSeen(id: string, storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): boolean {
  try { return storage?.getItem('groove.hint.' + id) === '1'; } catch { return false; }
}
export function dismissHint(id: string, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try { storage?.setItem('groove.hint.' + id, '1'); } catch { /* private mode */ }
}
