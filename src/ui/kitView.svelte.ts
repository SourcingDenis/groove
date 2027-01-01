import { readAcross, readFolded, writeAcross, writeFolded } from './kitView';
import { isDesktop } from './layout.svelte';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

// the simple interface (a phone, a tablet) starts folded
export const kitView = $state({ folded: readFolded(storage(), !isDesktop()), across: readAcross(storage()) });

export function setFolded(folded: boolean) {
  kitView.folded = folded;
  writeFolded(storage(), folded);
}

export function setAcross(across: boolean) {
  kitView.across = across;
  writeAcross(storage(), across);
}
