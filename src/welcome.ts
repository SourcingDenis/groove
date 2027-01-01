/**
 * The phone's first run: when to open the start screen ("What shall we start with?"), the lean project it starts
 * from, and the one-time hints that replace the modal tour. Pure; the screen is ui/simple/Welcome.svelte.
 */
import type { Project } from './model';
import { Store } from './store/store';
import { dismissHint, markTourSeen, tourSeenVersion } from './tour';

const KEY = 'groove.welcome';

export interface WelcomeEnv {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** the simple (phone) interface is showing */
  phone: boolean;
  /** automated browsers: no start screen, so the overlay never gets in the way of scripted checks */
  webdriver?: boolean;
  /** the address holds a shared beat (#beat=…): that visit is about the beat someone sent */
  sharedLink?: boolean;
}

export function welcomeSeen(storage: WelcomeEnv['storage']): boolean {
  try { return storage?.getItem(KEY) === '1'; } catch { return false; }
}

/**
 * Whether this visit might be a first run, known before the library has looked at what is saved: a phone, nothing
 * remembered about a start screen or a tour, no shared link, no bot. Storage that cannot be read never qualifies,
 * since nothing could be remembered and the screen would come back every time.
 */
export function welcomeLikely(env: WelcomeEnv): boolean {
  if (!env.phone || env.webdriver || env.sharedLink || !env.storage) return false;
  try {
    return env.storage.getItem(KEY) === null && tourSeenVersion(env.storage) === 0;
  } catch { return false; }
}

/** Open the start screen: a likely first run, and the library confirms nothing was saved here yet. */
export const welcomeToOffer = (env: WelcomeEnv, firstRun: boolean) => firstRun && welcomeLikely(env);

/** The start screen was answered, whichever way: it never comes back, and neither does the modal tour. */
export function markWelcomeSeen(storage: WelcomeEnv['storage']) {
  try { storage?.setItem(KEY, '1'); } catch { /* no storage: it is not offered again anyway */ }
  markTourSeen(storage);
  // a newcomer never knew the old way of tapping
  if (storage) dismissHint(PHONE_HINTS.tap.id, storage);
}

/** A hint the phone shows once, in place. `text` and `action` are English source text, passed through `tl()` by Hint.svelte. */
export interface PhoneHint { id: string; text: string; action?: string }

export const PHONE_HINTS = {
  /** on the map, from the second place on, until the dot is walked or the card is closed; for everyone, since the map was not always the first screen */
  map: { id: 'p-map', text: 'Drag the amber dot: the music flows from place to place. Your clips are one tap away, in Clips.' },
  /** on the clip grid, until a clip is opened or the card is closed */
  grid: { id: 'p-grid', text: 'Tap a clip to play it. Its notes and sound are under the grid; hold it for more.' },
  /** for someone who used Groove while a second tap opened a clip */
  tap: { id: 'p-tap', text: 'A tap now always plays a clip. To change its notes press Notes under the grid, or hold the clip.' },
  /** once two rows hold clips: they can become a song in one tap */
  song: { id: 'p-song', text: 'Each row is a part of the song. Line the rows up under Song to play it start to finish.', action: 'Make a song' },
} as const satisfies Record<string, PhoneHint>;

/** The hints belong to people who came through the start screen; someone who already had beats here sees nothing new. */
export const phoneHintsOn = (storage: WelcomeEnv['storage']) => welcomeSeen(storage);

const AUTOGEN_KEY = 'groove.autogen';
/** How many of the first empty clips a newcomer opens come with the generator already open, holding a take. */
export const AUTOGEN_CLIPS = 2;

/** Without storage nothing could be counted, so it stays off rather than opening on every empty clip. */
export function autoGenerateLeft(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  if (!storage) return false;
  try { return Number(storage.getItem(AUTOGEN_KEY) ?? 0) < AUTOGEN_CLIPS; } catch { return false; }
}

export function usedAutoGenerate(storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined) {
  try { storage?.setItem(AUTOGEN_KEY, String(Math.min(AUTOGEN_CLIPS, (Number(storage.getItem(AUTOGEN_KEY)) || 0) + 1))); } catch { /* private mode */ }
}

/** The grid hint that offers to put Groove on the home screen: no nagging, so it waits for a third visit. */
export const INSTALL_HINT = {
  id: 'p-install',
  /** the browser can show its own install prompt */
  prompt: { text: 'Install Groove: its own window, an icon on the screen, works offline.', action: 'Install' },
  /** iPhone and iPad have no prompt: the person does it from Safari's Share menu */
  ios: { text: 'On iPhone: the Share button in Safari → “Add to Home Screen”. After the first open it works offline.' },
} as const;
export const INSTALL_AFTER_LAUNCHES = 3;
const LAUNCHES_KEY = 'groove.launches';

/** Count this visit and say how many there have been, this one included. Without storage it stays 1 and the offer never comes. */
export function countLaunch(storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined): number {
  try {
    const n = (Number(storage?.getItem(LAUNCHES_KEY)) || 0) + 1;
    storage?.setItem(LAUNCHES_KEY, String(n));
    return n;
  } catch { return 1; }
}

export interface InstallEnv {
  launches: number;
  /** already running as an installed app */
  installed: boolean;
  /** the browser handed over an install prompt */
  canInstall: boolean;
  ios: boolean;
  /** never over music */
  playing: boolean;
  /** the person closed this card before */
  dismissed: boolean;
}

/** What to offer, if anything: the browser's prompt, the iPhone's two-step instructions, or nothing. */
export function installOffer(e: InstallEnv): 'prompt' | 'ios' | null {
  if (e.launches < INSTALL_AFTER_LAUNCHES || e.installed || e.playing || e.dismissed) return null;
  return e.canInstall ? 'prompt' : e.ios ? 'ios' : null;
}

/**
 * The project the phone starts from: the clip grid shows every instrument as a column, so empty Bell and Sample
 * columns are a wall of "+" before the first note. They are dropped (an instrument is added when a part needs
 * it) and the rest is put in the order the generator walks: Beat, Bass, Chords, Lead. The input is not changed.
 */
export function phoneProject(p: Project): Project {
  const store = new Store(p);
  for (let i = store.get().tracks.length - 1; i >= 0; i--) {
    const q = store.get();
    const t = q.tracks[i];
    if ((t.kind === 'bell' || t.kind === 'sampler') && !t.sample && q.patterns.every((pt) => !pt.has[i])) store.removeTrack(i);
  }
  const q = store.get();
  const lead = q.tracks.findIndex((t) => t.kind === 'lead');
  const chord = q.tracks.findIndex((t) => t.kind === 'chord');
  if (lead >= 0 && chord > lead) store.moveTrack(chord, lead);
  return store.get();
}
