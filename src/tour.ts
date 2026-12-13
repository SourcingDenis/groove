/** The welcome tour: what to show, and when to offer it. Pure data and logic; the overlay is ui/Tour.svelte. */

export type TourTab = 'create' | 'arrange' | 'mix' | 'perform';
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
  /** English source text; the overlay passes both through tl() */
  title: string;
  body: string;
}

export const TOUR: TourStep[] = [
  { id: 'welcome', tab: 'create', title: 'Welcome to Groove', body: 'A groovebox for jamming and making beats on your phone or computer. This one-minute tour shows what each part does. You can skip it any time.' },
  { id: 'tabs', tab: 'create', target: 'tabs', title: 'Four views', body: 'Create launches clips and edits notes and sounds, Arrange lays out the song, Mix balances tracks and Perform is for playing live.' },
  { id: 'transport', tab: 'create', target: 'transport', title: 'Top bar', body: 'Play starts and stops, the counter shows bar.beat, and tempo, swing and key are always in reach. Tap the BPM number to type a tempo. The project name opens the project menu.' },
  { id: 'clips', tab: 'create', pane: 'clips', target: 'clips', title: 'Create: clips and scenes', body: 'Each column is a track, each row a scene. Tap a clip to launch it on the next beat or bar; ▶ launches a whole scene and ■ stops a track. Tap an empty slot to make a clip, hold a clip for more.' },
  { id: 'arrangement', tab: 'arrange', target: 'arr-switch', title: 'Arrangement', body: 'Open Arrange to lay scenes out on a timeline and play a whole song from the first bar.' },
  { id: 'grid', tab: 'create', pane: 'steps', target: 'grid', title: 'Steps', body: 'Tap steps to switch them on. Hold a step to open its editor: chance, ratchets, slide, accent, FILL and per-step sound changes. Melodic tracks also have a piano roll with long notes.' },
  { id: 'automation', tab: 'create', pane: 'steps', target: 'automation', title: 'Automation', body: 'Draw a curve for a fader or knob under the clip and it repeats with the clip. With REC on, moving a control while playing records the curve for you.' },
  { id: 'presets', tab: 'create', pane: 'sound', target: 'presets', title: 'Sound: presets', body: 'Pick a preset or a drum kit and shape it with the sliders. Your own sounds are saved under My presets.' },
  { id: 'devices', tab: 'create', pane: 'sound', target: 'devices', title: 'Effects chain', body: 'Add up to six effects after the instrument: EQ, compressor, filter, saturation, delay, reverb and chorus. Reorder or bypass them with the buttons.' },
  { id: 'evolve', tab: 'create', pane: 'sound', target: 'evolve', title: 'Evolve: breed sounds', body: 'Tap tiles to hear random variations, ♥ the ones you like and press Breed to grow the next generation from them.' },
  { id: 'voice', tab: 'create', pane: 'sound', target: 'voice', title: 'Voice: play with your mouth', body: 'Beatbox a rhythm or hum a melody and it becomes steps in the current scene. Use headphones so the click stays out of the microphone.' },
  { id: 'mixer', tab: 'mix', target: 'mixer', title: 'Mixer', body: 'Faders in dB, pan, delay and reverb sends, sidechain ducking from the kick, and Master.' },
  { id: 'surface', tab: 'perform', target: 'play-surface', title: 'Play live', body: 'Pads and the keyboard play the selected track. With REC on they are written into the pattern, on the grid or just as you played.' },
  { id: 'xy', tab: 'perform', target: 'xy', title: 'Performance effects', body: 'Hold the XY pad for filter, delay or reverb sweeps. The FILL and repeat buttons below add fills and stutters on the fly.' },
  { id: 'motion', tab: 'perform', target: 'motion', optional: true, title: 'Motion', body: 'Tilt the phone to drive the effect, knock on it to hit the selected instrument and shake it to change the sound.' },
  { id: 'export', tab: 'perform', target: 'record', title: 'Record and export', body: 'The Record menu records the notes you play, records a whole live set, or renders the song to a WAV file.' },
  { id: 'done', tab: 'create', target: 'settings', title: "You're ready", body: 'Settings holds language, theme, MIDI and this tour. Start by tapping a clip in Create, then press Play.' },
];

const KEY = 'groove.tour';

export interface Env {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** automated browsers: no auto-start, so the overlay never gets in the way of scripted checks */
  webdriver?: boolean;
}

export function tourSeen(storage: Env['storage']): boolean {
  try { return storage?.getItem(KEY) === 'done'; } catch { return false; }
}

export function markTourSeen(storage: Env['storage']) {
  try { storage?.setItem(KEY, 'done'); } catch { /* no storage: it will be offered again next time */ }
}

/** Offer the tour on the first visit only. */
export function shouldAutoStart(env: Env): boolean {
  return !env.webdriver && !tourSeen(env.storage);
}
