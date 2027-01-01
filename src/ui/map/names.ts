import { tl } from '../../i18n.svelte';
import type { Neighbour } from '../../neighbours';

/** What the places made around another one are called, in the language of the interface. */
export const neighbourNames = (): Record<Neighbour, string> => ({ bare: tl('Bare'), denser: tl('Denser'), darker: tl('Darker'), contrast: tl('Contrast') });
