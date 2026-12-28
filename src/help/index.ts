/**
 * The knowledge base: which articles there are, in what order, and where each thing lives in the app.
 * The texts are in `en/` and `uk/` and load only when the base is opened (`loadArticles`).
 */
import { tl, type Lang } from '../i18n.svelte';
import type { ArticleText } from './types';

export type GroupId = 'start' | 'ideas' | 'generate' | 'clips' | 'sound' | 'song' | 'play';

export interface ArticleMeta {
  id: string;
  group: GroupId;
  /** the way to it, screen by screen, as interface labels: on a computer or tablet, and on a phone */
  where: string[];
  phone: string[];
  next: string[];
}

export const ARTICLES = [
  { id: 'first-beat', group: 'start', where: ['Create'], phone: ['Clips'], next: ['screens', 'clips', 'generate'] },
  { id: 'screens', group: 'start', where: ['Ideas', 'Create', 'Arrange', 'Mix', 'Perform'], phone: ['Clips', 'Pads', 'Song', 'Mix', '⋯'], next: ['clips', 'steps', 'presets'] },
  { id: 'guide', group: 'start', where: ['Projects', '+ New beat'], phone: ['Projects', '+ New beat'], next: ['generate', 'arrangement', 'projects'] },

  { id: 'ideas', group: 'ideas', where: ['Ideas'], phone: ['⋯', 'Ideas'], next: ['voice', 'sampler', 'projects'] },
  { id: 'voice', group: 'ideas', where: ['Create', 'Sound', 'Voice'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Voice'], next: ['steps', 'vocal-fx', 'develop'] },
  { id: 'speech', group: 'ideas', where: ['Ideas', 'Text to speech'], phone: ['⋯', 'Ideas', 'Text to speech'], next: ['sampler', 'steps', 'vocal-fx'] },
  { id: 'vocal-fx', group: 'ideas', where: ['Create', 'Sound', 'Vocal FX'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Vocal FX'], next: ['sampler', 'effects', 'voice'] },

  { id: 'generate', group: 'generate', where: ['Create', 'Steps', 'Generate'], phone: ['Clips', 'Notes', 'Generate'], next: ['moods', 'shapes', 'generate-all'] },
  { id: 'moods', group: 'generate', where: ['Create', 'Steps', 'Generate', 'Mood'], phone: ['Clips', 'Notes', 'Generate', 'Mood'], next: ['shapes', 'generate-all'] },
  { id: 'shapes', group: 'generate', where: ['Create', 'Steps', 'Generate', 'Shape'], phone: ['Clips', 'Notes', 'Generate', 'Shape'], next: ['moods', 'develop', 'piano-roll'] },
  { id: 'generate-all', group: 'generate', where: ['Create', 'Steps', 'Generate', 'Generate all: bass + melody + chords'], phone: ['Projects', '+ New beat', 'Finish for me'], next: ['develop', 'arrangement', 'generate-phone'] },
  { id: 'generate-phone', group: 'generate', where: [], phone: ['Clips', 'Notes', 'Generate'], next: ['shapes', 'develop', 'arrangement'] },
  { id: 'acid', group: 'generate', where: ['Create', 'Steps', 'Generate', 'Acid line: the critic picks 3 of 500'], phone: [], next: ['presets', 'effects', 'lfo'] },

  { id: 'drum-machine', group: 'generate', where: ['Create', 'Steps', 'Generate', 'Drum machine: a groove with variations'], phone: ['Clips', 'Notes', 'Generate', 'Drum machine'], next: ['generate', 'mixer', 'arrangement'] },

  { id: 'clips', group: 'clips', where: ['Create', 'Clips'], phone: ['Clips'], next: ['steps', 'arrangement', 'generate'] },
  { id: 'rack', group: 'clips', where: ['Rack'], phone: [], next: ['clips', 'arrangement', 'mixer'] },
  { id: 'steps', group: 'clips', where: ['Create', 'Steps', 'Step'], phone: ['Clips', 'Notes'], next: ['piano-roll', 'polymeter', 'automation'] },
  { id: 'piano-roll', group: 'clips', where: ['Create', 'Steps', 'Roll'], phone: ['Clips', 'Notes'], next: ['steps', 'develop', 'automation'] },
  { id: 'polymeter', group: 'clips', where: ['Create', 'Steps', 'Tools'], phone: [], next: ['steps', 'develop', 'shapes'] },
  { id: 'develop', group: 'clips', where: ['Create', 'Steps', 'Develop'], phone: ['Clips', 'Notes', 'Develop'], next: ['clips', 'arrangement', 'generate'] },

  { id: 'presets', group: 'sound', where: ['Create', 'Sound'], phone: ['Instrument icon', 'Presets'], next: ['synth', 'effects', 'mixer'] },
  { id: 'synth', group: 'sound', where: ['Create', 'Sound', 'Synth'], phone: ['Instrument icon', 'Synth'], next: ['presets', 'evolve', 'lfo'] },
  { id: 'sampler', group: 'sound', where: ['Create', 'Sound'], phone: ['Instrument icon', 'Effects, Evolve, sampler'], next: ['steps', 'vocal-fx', 'develop'] },
  { id: 'sound-words', group: 'sound', where: ['Create', 'Sound', 'Sound from words'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Sound from words'], next: ['presets', 'sampler', 'effects'] },
  { id: 'effects', group: 'sound', where: ['Create', 'Sound', 'Devices'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Devices'], next: ['lfo', 'automation', 'mixer'] },
  { id: 'lfo', group: 'sound', where: ['Create', 'Sound', 'Movement (LFO)'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Movement (LFO)'], next: ['automation', 'effects', 'steps'] },
  { id: 'automation', group: 'sound', where: ['Create', 'Steps', 'Automation'], phone: [], next: ['lfo', 'steps', 'arrangement'] },
  { id: 'evolve', group: 'sound', where: ['Create', 'Sound', 'Evolve'], phone: ['Instrument icon', 'Effects, Evolve, sampler', 'Evolve'], next: ['presets', 'effects'] },

  { id: 'arrangement', group: 'song', where: ['Arrange'], phone: ['Song'], next: ['mixer', 'projects', 'develop'] },
  { id: 'mixer', group: 'song', where: ['Mix'], phone: ['Mix'], next: ['effects', 'projects', 'arrangement'] },

  { id: 'perform', group: 'play', where: ['Perform'], phone: ['Pads'], next: ['clips', 'arrangement', 'controller'] },
  { id: 'controller', group: 'play', where: ['Settings', 'Ableton Link'], phone: ['⋯', 'Settings', 'Ableton Live'], next: ['perform', 'clips', 'projects'] },
  { id: 'projects', group: 'play', where: ['Projects'], phone: ['⋯', 'Share and export'], next: ['first-beat', 'ideas', 'arrangement'] },
] as const satisfies readonly ArticleMeta[];

export type ArticleId = (typeof ARTICLES)[number]['id'];
export const ARTICLE_IDS: readonly string[] = ARTICLES.map((a) => a.id);
export const metaOf = (id: string): ArticleMeta | undefined => ARTICLES.find((a) => a.id === id);

export type Articles = Record<ArticleId, ArticleText>;

export const loadArticles = (lang: Lang): Promise<Articles> =>
  (lang === 'uk' ? import('./uk') : import('./en')).then((m) => m.default);

/** Call inside a component, so that the language switch re-renders it. */
export function groups(): { id: GroupId; title: string; text: string }[] {
  return [
    { id: 'start', title: tl('Get started'), text: tl('The first beat and the map of the screens') },
    { id: 'ideas', title: tl('Ideas and voice'), text: tl('Catch a sound, a hum or a beatbox') },
    { id: 'generate', title: tl('Generate'), text: tl('Let Groove write parts that fit together') },
    { id: 'clips', title: tl('Clips and notes'), text: tl('Loops, steps, the piano roll and variations') },
    { id: 'sound', title: tl('Sound'), text: tl('Presets, effects, LFO, automation') },
    { id: 'song', title: tl('Song and mix'), text: tl('From loops to a finished track') },
    { id: 'play', title: tl('Play and export'), text: tl('Pads, MIDI, files and links') },
  ];
}

/** The articles that tell more about a feature page of the site (`FEATURE_IDS`). */
export const FEATURE_ARTICLES: Record<string, ArticleId[]> = {
  generate: ['generate', 'moods', 'shapes', 'generate-all', 'generate-phone', 'drum-machine', 'acid', 'guide'],
  voice: ['voice', 'vocal-fx', 'speech', 'ideas'],
  clips: ['clips', 'rack', 'first-beat'],
  steps: ['steps', 'piano-roll', 'polymeter', 'automation', 'develop'],
  sound: ['presets', 'synth', 'sampler', 'sound-words', 'effects', 'lfo', 'evolve'],
  arrange: ['arrangement'],
  mix: ['mixer', 'effects'],
  perform: ['perform'],
  keep: ['projects', 'ideas'],
};
