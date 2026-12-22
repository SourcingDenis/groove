import { clamp01 } from '../clock.svelte';

/**
 * How far the story has been scrolled, in chapters: 0 when its top reaches the line, `n` after `height` more px.
 * The whole part is the chapter being read, the fraction is the place inside it.
 */
export function storyProgress(top: number, height: number, line: number, n: number): number {
  if (!(height > 0)) return 0;
  return clamp01((line - top) / height) * n;
}

/** The chapter at `p`; the very end still belongs to the last one. */
export const chapterAt = (p: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(p)));

/** A chapter's own animation runs in the middle of it: the edges are for flying in and out. */
export const sceneTime = (p: number, chapter: number) => clamp01((p - chapter - 0.05) / 0.7);

/** From here to the end of a chapter the blocks travel to their places in the next one. */
export const TRAVEL = 0.8;

/** How visible a chapter's drawing is: it leaves as the blocks take off and the next one is there when they land. */
export function sceneOpacity(p: number, chapter: number, n: number): number {
  const enter = chapter === 0 ? 1 : clamp01((p - (chapter - 0.1)) / 0.1);
  const leave = chapter === n - 1 ? 1 : 1 - clamp01((p - (chapter + TRAVEL)) / 0.1);
  return Math.min(enter, leave);
}

/** Where a chapter comes to rest: its scene has played out and the blocks have not taken off yet. */
export const REST = 0.77;
/** chapters per second while a scene plays, and the least while the blocks travel */
const PLAY = 0.2;
const FLY = 0.4;

/**
 * One frame of the story's own time. The scroll only picks the chapter: from there the picture runs by itself, so it is
 * never left half way between two scenes. `rush` is how fast it hurries to the chapter that was picked.
 */
export function advance(p: number, chapter: number, rush: number, dt: number): number {
  const rest = chapter + REST;
  if (p > rest) return Math.max(rest, p - rush * dt);
  if (p < chapter) return Math.min(chapter, p + rush * dt);
  return Math.min(rest, p + PLAY * dt);
}
/** Any distance is covered in about 0.6 s, so the picture lands with its text. */
export const rushTo = (p: number, chapter: number) => Math.max(FLY, (p > chapter ? p - chapter - REST : chapter - p) / 0.6);
