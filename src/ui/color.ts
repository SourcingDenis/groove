import { CLIP_COLORS } from '../model';

/** the colour a track is known by, on every screen */
export const trackColor = (t: { color: number }) => `var(--clip-${t.color % CLIP_COLORS})`;
