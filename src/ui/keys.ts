import { typing } from '../live/input';

/**
 * Who a key press belongs to: the app's shortcuts or the control that has the focus. A control keeps the focus after
 * it was used with the mouse, and Space must still start the track then.
 */
export type KeyScope =
  /** the app takes everything */
  | 'all'
  /** the app takes Space, undo and redo; the control needs the letters */
  | 'global'
  /** the app takes Space only; the control has an undo of its own */
  | 'space'
  /** text is being typed */
  | 'none';

interface Focused { tagName: string; type?: string; isContentEditable?: boolean }

/** `byKeyboard`: the control was reached with Tab, so Space is how it is pressed; `inDialog`: buttons too, in the app they never took it. */
export function keyScope(el: Focused | null, byKeyboard = false, inDialog = false): KeyScope {
  if (!el) return 'all';
  if (el.isContentEditable) return 'none';
  switch (el.tagName) {
    case 'TEXTAREA': return 'none';
    case 'SELECT': return byKeyboard ? 'none' : 'global';
    case 'SUMMARY': return byKeyboard ? 'none' : 'all';
    case 'BUTTON': case 'A': return byKeyboard && inDialog ? 'none' : 'all';
    case 'INPUT':
      if (el.type === 'range') return 'all';
      if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return byKeyboard ? 'none' : 'all';
      return el.type === 'number' ? 'space' : 'none';
  }
  return 'all';
}

let tabbed = false;
/** The focus was last moved with Tab, not with a press. */
export const byKeyboard = () => tabbed;
export function installFocusWatch(root: Document): () => void {
  const key = (e: KeyboardEvent) => { if (e.key === 'Tab') tabbed = true; };
  const press = () => (tabbed = false);
  root.addEventListener('keydown', key, true);
  root.addEventListener('pointerdown', press, true);
  return () => {
    root.removeEventListener('keydown', key, true);
    root.removeEventListener('pointerdown', press, true);
  };
}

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
