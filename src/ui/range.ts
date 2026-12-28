/**
 * How every horizontal slider (`<input type="range">`) behaves under a mouse, on top of the browser's own:
 * Shift slows the drag down ten times (also when pressed half way), taking the handle does not make it jump,
 * and a double click, or a double tap on a touch screen, puts back the value in `data-reset`.
 * Changes are sent as ordinary `input` events, so nothing else has to know.
 */
export const FINE = 0.1;
const DOUBLE_MS = 350;
const DOUBLE_PX = 12;
/** the width of the cap, inside the slider's box: ::-webkit-slider-thumb in app.css */
const THUMB = 8;

/** A pointer travel of `d` along a control `size` long, as a change of a value ranging over `span`. */
export const travel = (d: number, size: number, span: number, fine: boolean) => (d / Math.max(1, size)) * span * (fine ? FINE : 1);
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Tells the second of two quick presses at one place from any other. */
export function doublePress() {
  let last: { id: unknown; t: number; x: number; y: number } | null = null;
  return (id: unknown, t: number, x: number, y: number): boolean => {
    const twice = !!last && last.id === id && t - last.t < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < DOUBLE_PX;
    last = twice ? null : { id, t, x, y };
    return twice;
  };
}

export function installRanges(root: Document): () => void {
  const isDouble = doublePress();
  let drag: { el: HTMLInputElement; id: number; x: number; v: number } | null = null;
  const range = (e: Event) => {
    const el = e.target as HTMLInputElement | null;
    return el?.tagName === 'INPUT' && el.type === 'range' && !el.disabled ? el : null;
  };
  const num = (s: string, or: number) => (s === '' ? or : +s);
  const lim = (el: HTMLInputElement) => ({ min: num(el.min, 0), max: num(el.max, 100) });
  function set(el: HTMLInputElement, v: number) {
    const was = el.value;
    el.value = String(v); // the browser rounds it to the slider's step
    if (el.value !== was) el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function down(e: PointerEvent) {
    const el = range(e);
    if (!el || e.button !== 0) return;
    const reset = el.dataset.reset;
    const back = isDouble(el, e.timeStamp, e.clientX, e.clientY) && reset !== undefined && reset !== '';
    if (e.pointerType !== 'mouse') {
      // the browser moves the handle to the finger first
      if (back) el.addEventListener('pointerup', () => setTimeout(() => set(el, +reset!)), { once: true });
      return;
    }
    if (back) { set(el, +reset!); return; }
    const { min, max } = lim(el);
    const r = el.getBoundingClientRect();
    const size = r.width - THUMB;
    const at = r.left + THUMB / 2 + ((+el.value - min) / (max - min || 1)) * size;
    let v = +el.value;
    if (!e.shiftKey && Math.abs(e.clientX - at) > THUMB / 2 + 2) v = clamp(min + travel(e.clientX - r.left - THUMB / 2, size, max - min, false), min, max);
    drag = { el, id: e.pointerId, x: e.clientX, v };
    el.setPointerCapture(e.pointerId);
    set(el, v);
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { min, max } = lim(drag.el);
    drag.v = clamp(drag.v + travel(e.clientX - drag.x, drag.el.getBoundingClientRect().width - THUMB, max - min, e.shiftKey), min, max);
    drag.x = e.clientX;
    set(drag.el, drag.v);
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.el.dispatchEvent(new Event('change', { bubbles: true }));
    drag = null;
  }
  // the browser's own drag would fight this one
  function mouse(e: MouseEvent) {
    const el = range(e);
    if (!el || e.button !== 0 || (e as PointerEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }).sourceCapabilities?.firesTouchEvents) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
  }
  root.addEventListener('pointerdown', down, true);
  root.addEventListener('pointermove', move, true);
  root.addEventListener('pointerup', up, true);
  root.addEventListener('pointercancel', up, true);
  root.addEventListener('mousedown', mouse, true);
  return () => {
    root.removeEventListener('pointerdown', down, true);
    root.removeEventListener('pointermove', move, true);
    root.removeEventListener('pointerup', up, true);
    root.removeEventListener('pointercancel', up, true);
    root.removeEventListener('mousedown', mouse, true);
  };
}
