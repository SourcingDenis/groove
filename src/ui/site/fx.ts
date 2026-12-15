/** Small Svelte actions for the site's motion. All of them do nothing under prefers-reduced-motion. */

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver === 'undefined';

/** Fades and lifts an element in when it scrolls into view. `delay` (ms) staggers siblings. Content stays visible without JS. */
export function reveal(node: HTMLElement, delay = 0) {
  if (calm()) return;
  node.classList.add('rv');
  node.style.setProperty('--rd', `${delay}ms`);
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    node.classList.add('rv-in');
    io.disconnect();
  }, { threshold: 0.12 });
  io.observe(node);
  return { destroy: () => io.disconnect() };
}

/** Counts a number up from 0 once it is on screen. The element's text must be the final number. */
export function countUp(node: HTMLElement, ms = 900) {
  const to = Number(node.textContent);
  if (calm() || !Number.isFinite(to) || to <= 0) return;
  node.textContent = '0';
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      node.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, { threshold: 0.6 });
  io.observe(node);
  return { destroy: () => io.disconnect() };
}

/** A soft light that follows the pointer over a card: sets --mx / --my for the CSS to paint. */
export function spotlight(node: HTMLElement) {
  if (calm()) return;
  const move = (e: PointerEvent) => {
    const r = node.getBoundingClientRect();
    node.style.setProperty('--mx', `${e.clientX - r.left}px`);
    node.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  node.addEventListener('pointermove', move);
  return { destroy: () => node.removeEventListener('pointermove', move) };
}
