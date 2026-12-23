import { typing } from '../live/input';

/**
 * Whether a key pressed anywhere on the page may go to the notes shown in `editor`: nothing else took it, no text is being
 * typed, no sheet lies over the page, the editor is on screen, and a copy is not meant for marked text.
 */
export function keysFree(e: KeyboardEvent, editor: HTMLElement | undefined): boolean {
  if (e.defaultPrevented || typing(e.target as HTMLElement | null)) return false;
  if (!editor?.offsetParent || document.querySelector('dialog[open], [aria-modal="true"]')) return false;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyC' || e.code === 'KeyX') && getSelection()?.isCollapsed === false) return false;
  return true;
}

/** Sliders, lists and dividers move with the arrow keys themselves. */
export const usesArrows = (el: HTMLElement | null): boolean =>
  !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || ['slider', 'separator', 'tab', 'radio', 'spinbutton'].includes(el.getAttribute?.('role') ?? ''));
