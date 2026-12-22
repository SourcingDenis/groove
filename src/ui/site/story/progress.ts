import { clamp01 } from '../clock.svelte';

/**
 * How far the story has been scrolled, in chapters: 0 when its top reaches the reading line, `n` when its bottom does.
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

interface Scrub {
  n: number;
  /** the reading line, in px from the top of the viewport */
  line: () => number;
  onProgress: (p: number) => void;
}

/** Svelte action: reports storyProgress of the element while it is near the screen, eased a little so a mouse wheel does not jerk. */
export function scrub(node: HTMLElement, opts: Scrub) {
  let raf = 0;
  let shown = -1;
  let last = 0;
  const target = () => {
    const r = node.getBoundingClientRect();
    return storyProgress(r.top, r.height, opts.line(), opts.n);
  };
  const frame = (now: number) => {
    const to = target();
    // the same easing at any frame rate; the first reading and a jump of over a chapter land at once
    const k = shown < 0 || Math.abs(to - shown) > 1.2 ? 1 : 1 - Math.exp(-(now - last) / 70);
    last = now;
    shown += (to - shown) * k;
    if (Math.abs(to - shown) < 0.0008) shown = to;
    opts.onProgress(shown);
    raf = shown === to ? 0 : requestAnimationFrame(frame);
  };
  const wake = () => {
    if (raf) return;
    last = performance.now() - 16;
    raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) addEventListener('scroll', wake, { passive: true });
    else removeEventListener('scroll', wake);
    wake();
  }, { rootMargin: '20% 0px' });
  io.observe(node);
  addEventListener('resize', wake);
  return {
    destroy() {
      io.disconnect();
      cancelAnimationFrame(raf);
      removeEventListener('scroll', wake);
      removeEventListener('resize', wake);
    },
  };
}
