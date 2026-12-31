import { tl } from '../i18n.svelte';
import { isMac } from './feel.svelte';

/** What is printed on the keys: `Mod` is ⌘ on a Mac and Ctrl elsewhere. */
export const keyLabel = (keys: string): string => (keys === 'Delete' ? keys : tl(keys)).replace(/Mod/g, isMac ? '⌘' : 'Ctrl').replace(/Alt/g, isMac ? '⌥' : 'Alt');
