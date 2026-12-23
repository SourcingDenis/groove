import { MOODS, STYLES } from '../lab/generate';
import { FX } from '../lab/vocalfx';
import { LFO_SHAPES } from '../lfo';
import type { SetId } from './types';

/** The options the app offers for each list an article explains: names and descriptions as interface strings. */
export function optionsOf(id: SetId): { id: string; label: string; hint?: string }[] {
  switch (id) {
    case 'moods': return MOODS;
    case 'waves': return LFO_SHAPES;
    case 'vocal': return FX;
    default: return STYLES[id];
  }
}
