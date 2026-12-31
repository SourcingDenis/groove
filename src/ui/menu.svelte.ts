import type { IconName } from './Icon.svelte';

/** A row of a menu, a row of track colours, or a line between groups. */
export type MenuEntry =
  | { name: string; icon?: IconName; /** as in SHORTCUTS */ keys?: string; danger?: boolean; off?: boolean; /** a switch: whether it is on */ on?: boolean; run: () => void }
  | { colours: number; pick: (n: number) => void }
  | 'line';

interface Open { x: number; y: number; title: string; entries: MenuEntry[]; /** a name being typed in place of the rows */ ask?: { value: string; done: (v: string) => void }; back: HTMLElement | null }

/** The one menu of the app, opened by the right button, the Menu key or Shift + F10 (`ContextMenu.svelte`). */
export const menu = $state<{ open: Open | null }>({ open: null });

/** Several clips are selected in the grid: the tour waits for it. */
export const picked = $state({ many: false });

const place = (at: MouseEvent | HTMLElement) => {
  // a menu opened from the keyboard has no pointer to stand at
  if (at instanceof MouseEvent && (at.clientX || at.clientY)) return { x: at.clientX, y: at.clientY };
  const el = at instanceof MouseEvent ? (at.target as HTMLElement) : at;
  const r = el.getBoundingClientRect();
  return { x: r.left + 8, y: r.bottom };
};
export function openMenu(at: MouseEvent | HTMLElement, title: string, entries: MenuEntry[]) {
  if (at instanceof MouseEvent) at.preventDefault();
  menu.open = { ...place(at), title, entries, back: document.activeElement as HTMLElement | null };
}
/** Asks for a name where the menu was. */
export function askName(title: string, value: string, done: (v: string) => void) {
  const was = last;
  menu.open = { x: was.x, y: was.y, title, entries: [], ask: { value, done }, back: was.back };
}
let last: { x: number; y: number; back: HTMLElement | null } = { x: 80, y: 80, back: null };
export function closeMenu(focus = true) {
  if (!menu.open) return;
  last = { x: menu.open.x, y: menu.open.y, back: menu.open.back };
  menu.open = null;
  if (focus) last.back?.focus?.({ preventScroll: true });
}
