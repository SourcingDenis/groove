/**
 * The landing page moves by stops: the first screen, the chapters of the story, the phone's screens. One gesture is one
 * step. While a stop is on screen the page is held at the anchor of its step. Nothing has to be waited for: a gesture made in
 * the middle of a scene or a glide goes straight on to the next anchor. A gesture past its first or last step
 * glides to the neighbour, and past the last stop the page scrolls as usual. One set of listeners serves all the stops.
 */
import { anchorOf, keyStep, nearest, SWIPE, WheelGesture } from './story/gesture';

/** A tall track with a sticky screen (`pin`) in it, stepped through `n` steps. */
export interface Stop {
  track: HTMLElement;
  pin: HTMLElement;
  readonly n: number;
  cur: number;
  /** its steps lie side by side: a sideways gesture turns them too */
  sideways?: boolean;
}

const GLIDE = 900;

const stops: Stop[] = [];
/** the ends the page was last seen beyond; a stop that is missing here has not been passed yet */
const sides = new Map<Stop, -1 | 1>();
/** the stop that holds the page */
let at: Stop | null = null;
/** on the way out of a stop over this end: not to be caught again before it is out */
let exit: { stop: Stop; dir: number } | null = null;
/** a step picked by hand, or the end of a glide, in a stop that does not hold the page yet */
let aim: { stop: Stop; i: number } | null = null;
/** a wheel or a finger moves the page, not a key or the scrollbar */
let pushed = false;
/** Home or End was pressed: the page goes past everything without a stop */
let passing = false;
/** until when the page glides by itself */
let gliding = 0;

const room = (s: Stop) => s.track.offsetHeight - s.pin.offsetHeight;
/** how far the page is into the track, in px */
const place = (s: Stop) => -s.track.getBoundingClientRect().top;
const busy = () => performance.now() < gliding;
const below = () => stops.find((s) => place(s) < 0);
/** between two stops, or above the first: nothing to read there, a gesture glides on */
const between = () => !at && !!below();

/** The screen is pinned, so moving the page inside the track cannot be seen. */
function anchor(s: Stop) {
  const by = anchorOf(s.cur, s.n, room(s)) - place(s);
  if (Math.abs(by) > 1) scrollTo({ top: scrollY + by, behavior: 'instant' });
}

function onScroll() {
  for (const s of stops) {
    const pos = place(s);
    const max = room(s);
    if (pos < 0 || pos > max) {
      // a busy browser scrolls without asking the handlers: a gesture that was not let out is brought back
      if (at === s && pushed && Math.max(-pos, pos - max) < innerHeight / 2) return anchor(s);
      sides.set(s, pos < 0 ? -1 : 1);
      if (at === s) at = null;
      if (exit?.stop === s) exit = null;
      if (aim?.stop !== s) s.cur = pos < 0 ? 0 : s.n - 1;
      continue;
    }
    // on the way to a step picked further on, the stops between are passed
    if (passing || (aim && aim.stop !== s)) continue;
    if (at !== s) {
      if (exit?.stop === s && (exit.dir < 0 ? pos : max - pos) < 12) continue;
      const side = sides.get(s);
      s.cur = aim?.stop === s ? aim.i : side === undefined ? nearest(pos, s.n, max) : side < 0 ? 0 : s.n - 1;
      at = s;
      exit = aim = null;
      gliding = 0;
    }
    // whatever still moves the page (the tail of a fling, a dragged scrollbar) does not turn steps
    return anchor(s);
  }
}

function release(dir: number) {
  if (at) exit = { stop: at, dir };
  at = null;
}

function glide(dir: number) {
  if (busy()) return;
  const from = at;
  release(dir);
  const to = dir > 0 ? below() : stops.filter((s) => s !== from && place(s) >= 0).at(-1);
  if (to) go(to, dir > 0 ? 0 : to.n - 1);
  else if (dir < 0) scrollTo({ top: 0, behavior: 'smooth' });
  gliding = performance.now() + GLIDE;
}

/** Shows a step without waiting for the one on screen. */
export function go(s: Stop, i: number) {
  s.cur = i;
  passing = false;
  if (at === s) return anchor(s);
  aim = { stop: s, i };
  if (exit?.stop === s) exit = null;
  scrollTo({ top: scrollY + anchorOf(i, s.n, room(s)) - place(s), behavior: 'smooth' });
}
/** Is a step of this stop being travelled to? */
export const aimed = (s: Stop | undefined) => !!s && aim?.stop === s;

/** the gesture leaves the last stop: the page scrolls by itself from here */
const leaves = (dir: number) => !!at && dir > 0 && at.cur === at.n - 1 && !below();

function turn(dir: number, sideways = false) {
  if (!at) return;
  const i = at.cur + dir;
  if (i >= 0 && i < at.n) go(at, i);
  else if (!sideways) glide(dir);
}

/** One gesture. A glide it interrupts lands at once, and the gesture counts from there. */
function step(dir: number, sideways = false) {
  if (busy() && aim) {
    const { stop, i } = aim;
    at = stop;
    stop.cur = i;
    exit = aim = null;
    anchor(stop);
  }
  gliding = 0;
  if (at) turn(dir, sideways);
  else glide(dir);
}

/** The hint's button: what the next gesture would do. */
export function next(s: Stop) {
  if (at !== s) return go(s, Math.min(s.n - 1, s.cur + 1));
  if (!leaves(1)) return turn(1);
  release(1);
  scrollTo({ top: scrollY + room(s) - place(s) + s.pin.offsetHeight * 0.8, behavior: 'smooth' });
}

const wheel = new WheelGesture();
function onWheel(e: WheelEvent) {
  const across = Math.abs(e.deltaX) > Math.abs(e.deltaY);
  if (e.ctrlKey || (across && !at?.sideways)) return;
  aim = busy() ? aim : null;
  passing = false;
  const d = (across ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  const dir = wheel.push(d, e.timeStamp, !(at || busy() || between()));
  if (busy() || between()) {
    if (e.cancelable) e.preventDefault();
    if (dir) step(dir);
    return;
  }
  if (!at) {
    if (exit && d * exit.dir < 0) exit = null;
    return;
  }
  if (!across && dir && leaves(dir)) return release(dir);
  pushed = true;
  if (e.cancelable) e.preventDefault();
  if (dir) step(dir, across);
}

let x0 = 0;
let y0 = 0;
let spent = true;
function onStart(e: TouchEvent) {
  aim = busy() ? aim : null;
  passing = false;
  x0 = e.touches[0].clientX;
  y0 = e.touches[0].clientY;
  // a finger that brings a stop in does not turn it as well
  spent = !(at || between() || busy()) || e.touches.length > 1;
}
function onMove(e: TouchEvent) {
  if (e.touches.length > 1) return;
  const dx = x0 - e.touches[0].clientX;
  const dy = y0 - e.touches[0].clientY;
  const gap = busy() || (!spent && between());
  if (!gap) {
    if (!at) return;
    // the browser takes the whole touch or none of it, so the way out is decided on the first move
    if (!spent && dy > Math.abs(dx) && leaves(1)) return release(1);
    pushed = true;
  }
  if (e.cancelable) e.preventDefault();
  const across = !gap && !!at?.sideways && Math.abs(dx) > Math.abs(dy);
  const d = across ? dx : dy;
  if (spent || Math.abs(d) < SWIPE) return;
  spent = true;
  step(Math.sign(d), across);
}

const onMouse = () => { pushed = false; };
function onKey(e: KeyboardEvent) {
  pushed = false;
  if (e.key === 'Home' || e.key === 'End') {
    passing = true;
    at = exit = aim = null;
    return;
  }
  const across = !!at?.sideways && (e.key === 'ArrowRight' || e.key === 'ArrowLeft');
  const dir = across ? (e.key === 'ArrowRight' ? 1 : -1) : keyStep(e.key, e.shiftKey);
  if (dir) passing = false;
  if (!(at || between() || busy()) || !dir || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && (e.target as Element).closest?.('a, button')) return;
  if (!across && !e.repeat && leaves(dir)) return release(dir);
  e.preventDefault();
  if (e.repeat) return;
  step(dir, across);
}

function listen(on: boolean) {
  const f = (on ? addEventListener : removeEventListener) as typeof addEventListener;
  f('scroll', onScroll, { passive: true });
  f('resize', onScroll);
  f('wheel', onWheel, { passive: false });
  f('touchstart', onStart, { passive: true });
  f('touchmove', onMove, { passive: false });
  f('keydown', onKey);
  f('mousedown', onMouse);
}

/** Adds a stop to the page; returns what takes it away again. */
export function addStop(s: Stop): () => void {
  if (!stops.length) listen(true);
  stops.push(s);
  stops.sort((a, b) => (a.track.compareDocumentPosition(b.track) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  onScroll();
  return () => {
    stops.splice(stops.indexOf(s), 1);
    sides.delete(s);
    if (at === s) at = null;
    if (exit?.stop === s) exit = null;
    if (aim?.stop === s) aim = null;
    if (stops.length) return;
    listen(false);
    passing = pushed = false;
    gliding = 0;
  };
}
