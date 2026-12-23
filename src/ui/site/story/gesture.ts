/** The landing page moves one step per gesture (hold.ts). These rules tell where one gesture ends and the next begins. */

/** ms without a wheel event that end a gesture */
const GAP = 160;
/** px of wheel a gesture needs before it counts, so a resting finger turns nothing */
const ENOUGH = 12;
/** how much faster than its fading tail the wheel must turn to be a new push */
const RISE = 2.5;
/** a wheel that keeps turning at full speed for this many ms is asking for the next step: a tail fades, a hand does not */
const AGAIN = 450;
const FULL = 0.9;

/**
 * Splits a stream of wheel events into gestures. A trackpad goes on sending events for a second or more after the
 * fingers are gone; that tail belongs to the swipe that started it and must not turn another chapter.
 */
export class WheelGesture {
  private last = -Infinity;
  private pace = 0;
  private sum = 0;
  private used = false;
  /** the fastest event of the gesture, and when it last made a step */
  private top = 0;
  private stepped = 0;

  /** The direction to step in (1 down, -1 up), once per gesture, or 0. While `busy` the gesture is spent for nothing. */
  push(delta: number, time: number, busy: boolean): -1 | 0 | 1 {
    if (!delta) return 0;
    const size = Math.abs(delta);
    const turned = this.sum !== 0 && Math.sign(delta) !== Math.sign(this.sum);
    if (time - this.last > GAP || turned || (size >= ENOUGH && size > this.pace * RISE)) {
      this.sum = 0;
      this.used = false;
      this.pace = size;
      this.top = 0;
    }
    this.top = Math.max(this.top, size);
    if (this.used && size >= ENOUGH && size >= this.top * FULL && time - this.stepped >= AGAIN) this.used = false;
    this.last = time;
    this.pace += (size - this.pace) * 0.4;
    this.sum += delta;
    if (busy) {
      this.used = true;
      this.stepped = time;
    }
    if (this.used || Math.abs(this.sum) < ENOUGH) return 0;
    this.used = true;
    this.stepped = time;
    return delta > 0 ? 1 : -1;
  }
}

/** px a finger travels to turn a chapter */
export const SWIPE = 28;

/** px between an end of the track and the anchor of its first or last chapter: from there the page scrolls straight out */
const EDGE = 2;
/** Where the page is held for a chapter, in px from the top of a track with `room` px to scroll. A lone step is held as the last one. */
export const anchorOf = (chapter: number, n: number, room: number) => EDGE + (n > 1 ? chapter / (n - 1) : 1) * Math.max(0, room - 2 * EDGE);
/** The chapter held nearest to `pos`. */
export const nearest = (pos: number, n: number, room: number) =>
  room > 2 * EDGE ? Math.min(n - 1, Math.max(0, Math.round(((pos - EDGE) / (room - 2 * EDGE)) * (n - 1)))) : 0;

/** What a key does to a page: 1 down, -1 up, 0 nothing the story minds. */
export function keyStep(key: string, shift: boolean): -1 | 0 | 1 {
  if (key === 'ArrowDown' || key === 'PageDown' || (key === ' ' && !shift)) return 1;
  if (key === 'ArrowUp' || key === 'PageUp' || (key === ' ' && shift)) return -1;
  return 0;
}
