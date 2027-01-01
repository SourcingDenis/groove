import type { ArticleId } from '../../help';
import type { ScreenId } from '../../help/screens';

/**
 * The knowledge base inside the app: closed (null), open at its contents ('') or at an article.
 * It is a sheet over the running app and never touches the address: leaving `#/app` reloads the page and stops the music.
 */
/** `show` is set while the app runs: it takes the reader from an article to a screen of it. */
export const help = $state<{ open: ArticleId | '' | null; show?: (screen: ScreenId) => void }>({ open: null });
export const openHelp = (article: ArticleId | '' = ''): void => { help.open = article; };

/**
 * A press on a way to a screen. In the running app the sheet closes and the app goes there, the music playing on; on the
 * site the link is followed and the app opens at that screen.
 */
export function openScreen(e: MouseEvent, screen: ScreenId): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button || !help.show) return;
  e.preventDefault();
  help.open = null;
  help.show(screen);
}
