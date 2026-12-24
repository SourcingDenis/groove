import { i18n } from '../i18n.svelte';
import { knobsOf, type SpeechSettings } from '../lab/speech';
import type { Cyrillic } from '../lab/letters';

/** What is typed and how it is said (ui/SpeechPanel.svelte). Kept outside the component: another view must not lose it. */
export const speech = $state<{ open: boolean; text: string | null; set: SpeechSettings; loop: boolean; /** how Cyrillic is read, once chosen by hand */ cyr: Cyrillic | null }>({
  open: false,
  /** null = nothing was typed yet */
  text: null,
  set: { voice: 'chip', reverse: false, ...knobsOf('chip') },
  loop: true,
  cyr: null,
});
export const speechText = () => speech.text ?? (i18n.lang === 'uk' ? 'Лови цей ґрув.' : 'Welcome to the machine.');

/** The samples this panel put into projects: a track with one of them is the phrase's track, also after undo. */
export const saidSamples = new Set<string>();
