import type { ScreenId } from '../../help/screens';
import { BEATS_HREF, GO_HASH, MAKE_HASH } from '../site/route';

/** The two screens that are pages of the site have addresses of their own; the rest are in the app. */
export const screenHref = (id: ScreenId): string => (id === 'make' ? MAKE_HASH : id === 'beats' ? BEATS_HREF : GO_HASH + id);
