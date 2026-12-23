import { readFolded, writeFolded } from './kitView';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

export const kitView = $state({ folded: readFolded(storage()) });

export function setFolded(folded: boolean) {
  kitView.folded = folded;
  writeFolded(storage(), folded);
}
