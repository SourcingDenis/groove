/** Whether the drums are shown as one column or each by itself. A way of looking, kept on the device: the project is the same either way. */
export const KIT_KEY = 'groove.kit';

/** `fallback`: how they stand until someone chooses. A phone or tablet starts folded, so the bass and the chords are on its screen too. */
export function readFolded(storage: Pick<Storage, 'getItem'> | null, fallback = false): boolean {
  try {
    const v = storage?.getItem(KIT_KEY);
    return v === 'folded' ? true : v === 'spread' ? false : fallback;
  } catch { return fallback; }
}

export function writeFolded(storage: Pick<Storage, 'setItem'> | null, folded: boolean) {
  try { storage?.setItem(KIT_KEY, folded ? 'folded' : 'spread'); } catch { /* storage blocked: the choice holds until the page closes */ }
}

/** Which way the clip grid of a computer lies: tracks down the left side with their clips to the right, or a column each. Kept like the fold. */
export const GRID_KEY = 'groove.grid';

export function readAcross(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return storage?.getItem(GRID_KEY) !== 'columns'; } catch { return true; }
}

export function writeAcross(storage: Pick<Storage, 'setItem'> | null, across: boolean) {
  try { storage?.setItem(GRID_KEY, across ? 'rows' : 'columns'); } catch { /* storage blocked: the choice holds until the page closes */ }
}
