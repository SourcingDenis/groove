// The app's own synth panel on the stage, and a finger that works it through real pointer events.
import { mount, flushSync } from 'svelte';
import '../../src/ui/app.css';
import Host from './Host.svelte';
import SynthPanel from '../../src/ui/SynthPanel.svelte';
import { Store } from '../../src/store/store.ts';

export function synthPanel(project, trackName, trace) {
  const store = new Store(structuredClone(project));
  const index = project.tracks.findIndex((t) => t.name === trackName);
  const engine = { isPlaying: true, traceOf: () => trace(), untrace() {}, noteOn: () => ({}), noteOff() {}, noteKept: () => true, audition: async () => {}, sinceDuck: () => null };
  const root = document.getElementById('panel'), dot = document.getElementById('finger');
  mount(Host, { target: root, props: { Panel: SynthPanel, store, props: { engine, index } } });
  flushSync();
  let down = false, place = { x: 0, y: 0, s: 1 };
  const send = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: 1, clientX: x, clientY: y, pointerType: 'touch' }));
  const api = {
    store, index, root,
    patch: () => store.get().tracks[index].patch,
    set(cfg) { store.setPatch(index, cfg); flushSync(); },
    show(x, y, s, o = {}) { place = { x, y, s }; root.style.visibility = 'visible'; root.style.opacity = o.alpha ?? 1; root.style.transform = `translate(${x}px,${y}px) scale(${s}) ${o.turn ?? ''}`; root.style.clipPath = o.clip ?? ''; },
    hide() { root.style.visibility = 'hidden'; dot.style.visibility = 'hidden'; },
    click(sel, text) { const b = [...root.querySelectorAll(sel)].find((e) => e.textContent.trim() === text); if (!b) throw new Error(`no button ${text}`); b.click(); flushSync(); },
    /** finger over an element at (u, v) of its box, touching or not */
    finger(sel, u, v, touch, seen = 1) {
      const el = root.querySelector(sel), r = el.getBoundingClientRect();
      const x = r.left + u * r.width, y = r.top + v * r.height;
      if (touch && !down) { send('pointerdown', el, x, y); down = true; } else if (touch) send('pointermove', el, x, y); else if (down) { send('pointerup', el, x, y); down = false; }
      flushSync();
      dot.style.visibility = seen > 0 ? 'visible' : 'hidden'; dot.style.opacity = seen;
      dot.style.transform = `translate(${x}px,${y}px) scale(${touch ? 1 : 1.35})`;
    },
    rest() { dot.style.visibility = 'hidden'; },
  };
  return api;
}
