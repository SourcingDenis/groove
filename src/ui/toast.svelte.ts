/**
 * One message at a time with an Undo button. Two kinds of delete use it:
 *  - an edit the store can already undo: `notifyUndo` (the toast goes away as soon as another edit lands on the undo stack)
 *  - a delete from storage: `notifyDeferred` hides the item at once and only really deletes it when the toast ends
 */
export interface Toast { message: string; undo: () => void; commit?: () => void; valid?: () => boolean; /** a notice only: no Undo button */ info?: boolean }

export const toast = $state<{ current: Toast | null }>({ current: null });
let timer: ReturnType<typeof setTimeout> | undefined;
export const TOAST_MS = 8000;

/** Ends the toast the normal way: a deferred delete is carried out. */
export function dismissToast() {
  const t = toast.current;
  if (!t) return;
  clearTimeout(timer);
  toast.current = null;
  t.commit?.();
}

export function showToast(t: Toast, ms = TOAST_MS) {
  dismissToast();
  toast.current = t;
  timer = setTimeout(dismissToast, ms);
}

/** The Undo button. */
export function undoToast() {
  const t = toast.current;
  if (!t) return;
  clearTimeout(timer);
  toast.current = null;
  t.undo();
}

/** For an edit already made in the store: Undo is `store.undo()`, offered only while that edit is still the latest. */
/** A short notice without Undo. */
export function notify(message: string, ms = 4000) {
  showToast({ message, undo: () => {}, info: true }, ms);
}

export function notifyUndo(message: string, store: { undoStamp: unknown; undo(): void; blockedOn?: { stamp: unknown } | null }) {
  const after = store.undoStamp;
  // the edit was refused (a sketch session): its own notice is showing, and Undo would undo something else
  if (store.blockedOn && store.blockedOn.stamp === after) return;
  showToast({ message, undo: () => store.undo(), valid: () => store.undoStamp === after });
}

/** Hide-now, delete-later: `restore` brings the item back; `commit` runs when the toast ends without Undo. */
export function notifyDeferred(message: string, commit: () => void, restore: () => void) {
  showToast({ message, undo: restore, commit });
}

/** Call after every project change: a store Undo that would now undo something else is withdrawn. */
export function revalidateToast() {
  const t = toast.current;
  if (t?.valid && !t.valid()) { clearTimeout(timer); toast.current = null; }
}
