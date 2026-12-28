import { emptyData, restore, type Leaf, type MuseData } from '../lab/explore';
import { newSeed } from '../lab/generate';
import { readMuse, writeMuse } from '../store/persist';

export type Node = Leaf;

/** What the Muse page holds. It is saved on this device after every change, and is there after a reload. */
export const muse = $state<MuseData & { ready: boolean }>({ ...emptyData(newSeed()), ready: false });

let loading: Promise<void> | null = null;
export function loadMuse(): Promise<void> {
  loading ??= readMuse().then((raw) => { Object.assign(muse, restore(raw, muse.worldSeed), { ready: true }); });
  return loading;
}

export function saveMuse() {
  // before it is read, saving would write over what is there
  if (!muse.ready) return;
  const { ready: _, ...data } = $state.snapshot(muse);
  void writeMuse(data);
}
