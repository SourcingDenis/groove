import type { ArticleId } from '../../help';

/**
 * The knowledge base inside the app: closed (null), open at its contents ('') or at an article.
 * It is a sheet over the running app and never touches the address: leaving `#/app` reloads the page and stops the music.
 */
export const help = $state<{ open: ArticleId | '' | null }>({ open: null });
export const openHelp = (article: ArticleId | '' = ''): void => { help.open = article; };
