/** Whether the drums are shown as one column or each by itself. A way of looking, kept on the device: the project is the same either way. */
export const KIT_KEY = 'groove.kit';

export function readFolded(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return storage?.getItem(KIT_KEY) === 'folded'; } catch { return false; }
}

export function writeFolded(storage: Pick<Storage, 'setItem'> | null, folded: boolean) {
  try { storage?.setItem(KIT_KEY, folded ? 'folded' : 'spread'); } catch { /* storage blocked: the choice holds until the page closes */ }
}
