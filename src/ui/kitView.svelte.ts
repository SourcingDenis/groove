import { readFolded, writeFolded } from './kitView';
import { layout } from './layout.svelte';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

export const kitView = $state({ folded: readFolded(storage(), layout.phone) });

export function setFolded(folded: boolean) {
  kitView.folded = folded;
  writeFolded(storage(), folded);
}
