/** The welcome tour: what to show, and when to offer it. Pure data and logic; the overlay is ui/Tour.svelte. */

export type TourTab = 'ideas' | 'create' | 'arrange' | 'mix' | 'perform';
export type TourPane = 'clips' | 'steps' | 'sound';

export interface TourStep {
  id: string;
  /** view that must be open for the target to exist */
  tab: TourTab;
  /** part of Create that must be showing on a narrow screen */
  pane?: TourPane;
  /** `data-tour` value of the element to highlight; none = a centred card */
  target?: string;
  /** skipped instead of shown centred when the target is not on this device (e.g. Motion without sensors) */
  optional?: boolean;
  /** tour version that introduced the step (default 1); returning visitors are shown only the newer ones */
  since?: number;
  /** only in the "what's new" tour, as its opening card */
  newOnly?: boolean;
  /** English source text; the overlay passes both through tl() */
  title: string;
  body: string;
}

/** Raise this when steps are added: people who saw an older tour are offered just the new steps once. */
export const TOUR_VERSION = 4;

export const TOUR: TourStep[] = [
  { id: 'welcome', tab: 'create', title: 'Welcome to Groove', body: 'A groovebox for jamming and making beats on your phone or computer. This one-minute tour shows what each part does. You can skip it any time.' },
  { id: 'whatsnew', tab: 'create', newOnly: true, since: 2, title: "What's new", body: 'Since your last visit: an Ideas sketchbook to record, spark and keep ideas, several projects and beat links, generated drums, bass, melody and chords, MIDI knob learn with clock sync, and a draggable arrangement with loop and launch recording. A few steps show where they are.' },
  { id: 'ideas', tab: 'ideas', target: 'ideas', since: 3, title: 'Ideas: catch it first', body: 'Record a phrase or a hum in one tap, Spark a random line with a random sound, or keep the loop that is playing. Every idea plays back instantly; the good ones go into the sampler, into this project or start a project of their own.' },
  { id: 'tabs', tab: 'create', target: 'tabs', title: 'The views', body: 'Ideas catches sketches, Create launches clips and edits notes and sounds, on a computer Rack shows the parts as devices wired together, Arrange lays out the song, Mix balances tracks and Perform is for playing live.' },
  { id: 'transport', tab: 'create', target: 'transport', title: 'Top bar', body: 'Play starts and stops, the counter shows bar.beat, and tempo, swing and key are always in reach. Tap the BPM number to type a tempo. The project name opens the project menu.' },
  { id: 'clips', tab: 'create', pane: 'clips', target: 'clips', title: 'Create: clips and scenes', body: 'Each column is a track, each row a scene. Tap a clip to launch it on the next beat or bar; ▶ launches a whole scene and ■ stops a track. Tap an empty slot to make a clip, hold a clip for more.' },
  { id: 'arrangement', tab: 'arrange', target: 'arr-switch', title: 'Arrangement', body: 'Open Arrange to lay scenes out on a timeline and play a whole song from the first bar.' },
  { id: 'arrangement2', tab: 'arrange', target: 'arr-switch', since: 2, title: 'Edit the timeline', body: 'Tap a block, then drag it to move it or drag its right edge to stretch it. Drag across the bar numbers to loop part of the song. ● Record launches writes the clips you launch in Create onto the timeline.' },
  { id: 'grid', tab: 'create', pane: 'steps', target: 'grid', title: 'Steps', body: 'Tap steps to switch them on. Hold a step to open its editor: chance, ratchets, slide, accent, FILL and per-step sound changes. Melodic tracks also have a piano roll with long notes.' },
  { id: 'develop', tab: 'create', pane: 'steps', target: 'develop', since: 4, title: 'Develop a clip', body: 'Under the steps, Develop turns a clip around (inverted, backwards, slower, faster), writes very different variations into the scenes below, lines up kick and bass, and freezes a clip to audio when it is done.' },
  { id: 'shape', tab: 'arrange', target: 'arr-shape', since: 4, title: 'Arrange by taking away', body: 'Fill everything plays every clip at once; Erase cuts what is not needed. Sections marks a form above the lanes, and Finish adds an ending or a bar that happens only once. ✎ Sketch in the top bar is a timer during which nothing can be deleted.' },
  { id: 'automation', tab: 'create', pane: 'steps', target: 'automation', title: 'Automation', body: 'Draw a curve for a fader or knob under the clip and it repeats with the clip. With REC on, moving a control while playing records the curve for you.' },
  { id: 'generate', tab: 'create', pane: 'steps', target: 'gen-steps', since: 2, title: 'Generate: bass, melody, chords, drums', body: 'Open Generate on an empty clip to get a line in the project key: it plays over the parts that are there, and Use puts it in a new clip. Generate all makes drums, chords, bass and melody that fit together; 🔒 keeps one while you re-roll the rest. A clip that has notes shows Develop instead.' },
  { id: 'presets', tab: 'create', pane: 'sound', target: 'presets', title: 'Sound: presets', body: 'Pick a preset or a drum kit and shape it with the sliders. Your own sounds are saved under My presets.' },
  { id: 'devices', tab: 'create', pane: 'sound', target: 'devices', title: 'Effects chain', body: 'Add up to six effects after the instrument: EQ, compressor, filter, saturation, bitcrusher, delay, reverb, chorus, phaser and stereo width. Reorder or bypass them with the buttons.' },
  { id: 'evolve', tab: 'create', pane: 'sound', target: 'evolve', title: 'Evolve: breed sounds', body: 'Tap tiles to hear random variations, ♥ the ones you like and press Breed to grow the next generation from them.' },
  { id: 'voice', tab: 'create', pane: 'sound', target: 'voice', title: 'Voice: play with your mouth', body: 'Beatbox a rhythm or hum a melody and it becomes steps in the current scene. Use headphones so the click stays out of the microphone.' },
  { id: 'mixer', tab: 'mix', target: 'mixer', title: 'Mixer', body: 'Faders in dB, pan, delay and reverb sends, sidechain ducking from the kick, and Master.' },
  { id: 'surface', tab: 'perform', target: 'play-surface', title: 'Play live', body: 'Pads and the keyboard play the selected track. With REC on they are written into the pattern; Quantize pulls them to the grid, even afterwards.' },
  { id: 'xy', tab: 'perform', target: 'xy', title: 'Performance effects', body: 'Hold the XY pad for filter, delay or reverb sweeps. The FILL and repeat buttons below add fills and stutters on the fly.' },
  { id: 'motion', tab: 'perform', target: 'motion', optional: true, title: 'Motion', body: 'Tilt the phone to drive the effect, knock on it to hit the selected instrument and shake it to change the sound.' },
  { id: 'export', tab: 'perform', target: 'record', title: 'Record and export', body: 'The Record menu records the notes you play, records a whole live set, or renders the song to a WAV file.' },
  { id: 'projects', tab: 'create', target: 'project', since: 2, title: 'Projects and sharing', body: 'The project name opens your beats: keep several, start from a style (Techno, House, Hip-hop…), export a .groove file with its samples, or share a beat as a link.' },
  { id: 'midi', tab: 'create', target: 'settings', since: 2, title: 'MIDI controllers', body: 'In Settings, connect MIDI to play notes, learn knobs for the XY pad, master and mixer, and send or follow a tempo clock from other gear.' },
  { id: 'done', tab: 'create', target: 'settings', title: "You're ready", body: 'Settings holds language, theme, MIDI and this tour. Start by tapping a clip in Create, then press Play.' },
];

/** The phone's simple interface has three screens and one menu: a short tour of its own. */
export const PHONE_TOUR: TourStep[] = [
  { id: 'p-welcome', tab: 'create', title: 'Welcome to Groove', body: 'Four places at the bottom, with ▶ between them: clips, pads, song and mix. Everything else is under ⋯.' },
  { id: 'p-grid', tab: 'create', target: 'simple-grid', title: 'Clips', body: 'Each column is an instrument, each row a part of the song. Tap + to make a clip, tap a clip to play it. Its notes and sound are in the strip under the grid; hold a clip for more.' },
  { id: 'p-rail', tab: 'create', target: 'simple-rail', title: 'Rows', body: 'Tap a row number to play the whole row at once; ■ at the top stops everything. Rows are the parts of your song.' },
  { id: 'p-head', tab: 'create', target: 'simple-head', title: 'Sounds', body: 'Tap an instrument at the top of its column to pick a sound or a drum kit and try it on the pads.' },
  { id: 'p-add', tab: 'create', target: 'simple-add', title: 'Add instruments', body: 'The + column adds a drum, a synth or audio.' },
  { id: 'p-gen', tab: 'create', title: 'Let Groove write it', body: 'Open an empty clip and press ✨ Generate below: a line appears on the roll and plays. Roll again, or press Use: it goes on looping, and the next part is made over it. A clip that has notes shows Develop instead: turn it around or write variations. Beat, bass, chords and lead go in that order.' },
  { id: 'p-pads', tab: 'create', target: 'simple-pads', title: 'Pads', body: 'Play any instrument with pads, keys, an XY pad or the scenes. ● records what you play into a clip, Capture keeps what you have just played.' },
  { id: 'p-play', tab: 'create', target: 'simple-play', title: 'Play', body: 'Start and stop here. On the clips it plays the clips, on Song the song.' },
  { id: 'p-song', tab: 'create', target: 'simple-song-tab', title: 'Song', body: 'Song lines your rows up as parts. Tap a scene to add it, tap a cell to switch an instrument on or off, tap a part’s name for its length, a copy or to remove it.' },
  { id: 'p-more', tab: 'create', target: 'simple-more', title: 'Everything else', body: 'Ideas (hum or record a sound), sharing and export, tempo and key, tracks, history and settings.' },
];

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
  return TOUR.filter((s) => (s.since ?? 1) > seen && s.id !== 'done');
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
