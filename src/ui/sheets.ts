/**
 * The sheets open right now, newest last. The phone's Back closes the top one instead of changing the screen under it
 * (SimpleShell's popstate handler asks here first). Pure, so it is tested.
 */
const open: (() => void)[] = [];

/** Register an open sheet; the returned function takes it off the list. */
export function sheetOpened(close: () => void): () => void {
  open.push(close);
  return () => {
    const i = open.lastIndexOf(close);
    if (i >= 0) open.splice(i, 1);
  };
}

/** Close the newest sheet. False when none is open. */
export function closeTopSheet(): boolean {
  const close = open.pop();
  close?.();
  return !!close;
}
