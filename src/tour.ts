/** The welcome tour: what to show, and when to offer it. Pure data and logic; the overlay is ui/Tour.svelte. */

export type TourTab = 'session' | 'steps' | 'sound' | 'mixer' | 'live' | 'more';

export interface TourStep {
  id: string;
  /** tab that must be open for the target to exist */
  tab: TourTab;
  /** Session sub-view, for the steps that need Arrangement or Clips */
  view?: 'clips' | 'arr';
  /** `data-tour` value of the element to highlight; none = a centred card */
  target?: string;
  /** skipped instead of shown centred when the target is not on this device (e.g. Motion without sensors) */
  optional?: boolean;
  /** English source text; the overlay passes both through tl() */
  title: string;
  body: string;
}

export const TOUR: TourStep[] = [
  { id: 'welcome', tab: 'session', title: 'Welcome to Groove', body: 'A groovebox for jamming and making beats on your phone or computer. This one-minute tour shows what each part does. You can skip it any time.' },
  { id: 'tabs', tab: 'session', target: 'tabs', title: 'Six tabs', body: 'Session launches clips, Steps edits notes, Sound shapes the instrument, Mixer balances tracks, Live is for performing and More exports your work. UA / EN switches the language.' },
  { id: 'transport', tab: 'session', target: 'transport', title: 'Transport', body: 'Play starts and stops. Tap the BPM number to type a tempo. REC writes what you play and every knob you move while the music runs. The arrows undo and redo.' },
  { id: 'clips', tab: 'session', view: 'clips', target: 'clips', title: 'Session: clips and scenes', body: 'Each column is a track, each row a scene. Tap a clip to launch it on the next beat or bar; ▶ launches a whole scene and ■ stops a track. Tap an empty slot to make a clip, hold a clip for more.' },
  { id: 'arrangement', tab: 'session', view: 'clips', target: 'arr-switch', title: 'Arrangement', body: 'Switch to Arrangement to lay scenes out on a timeline and play a whole song from the first bar.' },
  { id: 'grid', tab: 'steps', target: 'grid', title: 'Steps', body: 'Tap steps to switch them on. Hold a step to open its editor: chance, ratchets, slide, accent, FILL and per-step sound changes. Melodic tracks also have a piano roll with long notes.' },
  { id: 'automation', tab: 'steps', target: 'automation', title: 'Automation', body: 'Draw a curve for a fader or knob under the clip and it repeats with the clip. With REC on, moving a control while playing records the curve for you.' },
  { id: 'presets', tab: 'sound', target: 'presets', title: 'Sound: presets', body: 'Pick a preset or a drum kit, shape it with the sliders and set the key for all melodic tracks. Your own sounds are saved under My presets.' },
  { id: 'devices', tab: 'sound', target: 'devices', title: 'Effects chain', body: 'Add up to six effects after the instrument: EQ, compressor, filter, saturation, delay, reverb and chorus. Reorder or bypass them with the buttons.' },
  { id: 'evolve', tab: 'sound', target: 'evolve', title: 'Evolve: breed sounds', body: 'Tap tiles to hear random variations, ♥ the ones you like and press Breed to grow the next generation from them.' },
  { id: 'voice', tab: 'sound', target: 'voice', title: 'Voice: play with your mouth', body: 'Beatbox a rhythm or hum a melody and it becomes steps in the current scene. Use headphones so the click stays out of the microphone.' },
  { id: 'mixer', tab: 'mixer', target: 'mixer', title: 'Mixer', body: 'Faders in dB, pan, delay and reverb sends, sidechain ducking from the kick, and Master with swing.' },
  { id: 'surface', tab: 'live', target: 'play-surface', title: 'Play live', body: 'Pads and the keyboard play the selected track. With REC on they are written into the pattern, on the grid or just as you played.' },
  { id: 'xy', tab: 'live', target: 'xy', title: 'Performance effects', body: 'Hold the XY pad for filter, delay or reverb sweeps. The FILL and repeat buttons below add fills and stutters on the fly.' },
  { id: 'motion', tab: 'live', target: 'motion', optional: true, title: 'Motion', body: 'Tilt the phone to drive the effect, knock on it to hit the selected instrument and shake it to change the sound.' },
  { id: 'export', tab: 'more', target: 'export', title: 'Export', body: 'Render the arrangement or record a live set as a WAV file. MIDI keyboards, theme and install options live here too.' },
  { id: 'done', tab: 'more', target: 'tour-again', title: "You're ready", body: 'Start by tapping a clip in Session, then press Play. You can replay this tour from here at any time.' },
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
