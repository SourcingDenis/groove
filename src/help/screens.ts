/**
 * The screens of the app an article can take a reader to. Names are interface strings; a control an article names
 * with one of them (`[[Muse]]`) is a way there too. App.svelte does the going.
 */
import type { ArticleId } from './index';

export const SCREENS = {
  clips: 'Clips', map: 'Map', song: 'Song', mix: 'Mix', pads: 'Pads', ideas: 'Ideas', muse: 'Muse', rack: 'Rack',
  visuals: 'Visuals', notes: 'Notes', sound: 'Sound', effects: 'Effects', create: 'Create', generate: 'Generate', develop: 'Develop',
  projects: 'Projects', settings: 'Settings', history: 'History', find: 'Find a command',
  share: 'Share a link to this beat', release: 'Release package', export: 'Export',
  make: 'A track that writes itself', beats: 'Beats',
} as const;

export type ScreenId = keyof typeof SCREENS;
export const isScreen = (s: string): s is ScreenId => s in SCREENS;

/** Controls that lead to a screen: the screen's own name, and other words for the same door. */
const LABELS: Record<string, ScreenId> = {
  ...Object.fromEntries(Object.entries(SCREENS).map(([id, name]) => [name, id as ScreenId])),
  'Make a track': 'make',
};
export const screenOf = (label: string): ScreenId | undefined => LABELS[label];

/** The buttons under the title of each article: where to try what it tells about. */
export const ARTICLE_SCREENS: Record<ArticleId, ScreenId[]> = {
  'first-beat': ['clips', 'projects'], screens: ['clips', 'map', 'song', 'mix', 'pads', 'ideas', 'muse', 'rack'], guide: ['projects'],
  ready: ['make', 'beats'], find: ['find', 'clips'],
  ideas: ['ideas'], voice: ['create'], speech: ['ideas'], muse: ['muse'], classics: ['ideas'], 'vocal-fx': ['create'],
  generate: ['generate'], moods: ['generate'], shapes: ['generate'], 'generate-all': ['generate'], 'generate-phone': ['generate'], acid: ['generate'], 'drum-machine': ['generate'],
  clips: ['clips'], rack: ['rack'], steps: ['notes'], 'piano-roll': ['notes'], polymeter: ['notes'], develop: ['develop'],
  presets: ['sound'], synth: ['sound'], sampler: ['sound'], 'sound-words': ['create'], effects: ['effects', 'mix'], lfo: ['effects'], automation: ['notes'], evolve: ['create'],
  arrangement: ['song'], map: ['map'], mixer: ['mix'],
  perform: ['pads'], controller: ['settings'], 'to-live': ['settings'], visuals: ['visuals'], 'share-link': ['share'], versions: ['history'],
  daw: ['export'], release: ['release'], projects: ['projects', 'export'],
};
