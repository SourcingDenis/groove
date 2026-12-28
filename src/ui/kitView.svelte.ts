import { readFolded, writeFolded } from './kitView';
import { isDesktop } from './layout.svelte';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

// the simple interface (a phone, a tablet) starts folded
export const kitView = $state({ folded: readFolded(storage(), !isDesktop()) });

export function setFolded(folded: boolean) {
  kitView.folded = folded;
  writeFolded(storage(), folded);
}
