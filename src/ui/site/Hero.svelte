<script lang="ts">
  /**
   * The first screen: a wall of pads that spells GROOVE. Each letter plays one track of the story's beat, the kick sends
   * a wave through the wall, a touch sends another. With reduced motion it is one still picture.
   */
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../i18n.svelte';
  import { hit, STEP, wall } from './hero';
  import SignInCta from './SignInCta.svelte';
  import { APP_HASH, HOW_HASH } from './route';

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const touch = new MediaQuery('(pointer: coarse)');
  let box: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();

  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  /** 0 → 1 with a little too much on the way */
  const pop = (k: number) => (k >= 1 ? 1 : k <= 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2);

  $effect(() => {
    const g = canvas?.getContext('2d');
    if (!canvas || !box || !g) return;
    const el = box;
    const still = reduced.current;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const COLOURS = [0, 1, 2, 4, 5, 3].map((c) => v(`--track-${c}`));
    const INK = v('--text-1'), ACCENT = v('--accent'), FLASH = v('--on');

    let w = 0, h = 0;
    let pads = wall(1, 1);
    /** touches on the wall: where, in pads, and when */
    let taps: { x: number; y: number; t: number; c: string }[] = [];
    let mouse: { x: number; y: number } | null = null;

    function draw(t: number) {
      if (!g) return;
      const { cell, cols, cx, cy, left, top } = pads;
      g.clearRect(0, 0, w, h);
      const gone = still ? 0 : clamp(scrollY / Math.max(1, h));
      const beat = t % (STEP * 4);
      const wave = beat * 34;
      const waveUp = Math.exp(-beat * 4) * 0.3;
      const head = ((t / STEP / 16) % 1) * (cols + 10);
      for (const p of pads.pads) {
        const x = left + p.x * cell, y = top + p.y * cell;
        let glow = 0, tint = ACCENT;
        if (!still) {
          const d = Math.hypot(p.x - cx, (p.y - cy) * 1.15);
          glow = waveUp * Math.exp(-((d - wave) ** 2) / 5);
          const behind = head - p.x;
          if (behind >= 0 && behind < 8) glow += 0.16 * (1 - behind / 8) ** 2;
          if (mouse) glow += 0.3 * Math.exp(-((p.x - mouse.x) ** 2 + (p.y - mouse.y) ** 2) / 7);
          for (const q of taps) {
            const a = t - q.t;
            const k = Math.exp(-a * 2.4) * Math.exp(-((Math.hypot(p.x - q.x, p.y - q.y) - a * 20) ** 2) / 3);
            if (k > glow) { glow = k; tint = q.c; }
          }
        }
        // the word is laid pad by pad from the left; scrolled away, the wall comes apart in no order
        const come = still ? 1 : pop(clamp((t - 0.1 - (p.x / cols) * 0.7 - p.seed * 0.25) / 0.35));
        const size = come * clamp(1 - (gone * 1.9 - p.seed * 0.7));
        if (size <= 0.01) continue;
        const on = p.letter >= 0;
        const e = on && !still ? hit(p.letter, t - p.row * 0.014) : 0;
        const s = cell * size * (on ? 0.8 + 0.17 * e : 0.72 + 0.16 * Math.min(1, glow));
        g.beginPath();
        g.roundRect(x + (cell - s) / 2, y + (cell - s) / 2, s, s, s * 0.2);
        const paint = (c: string, a: number) => { g.fillStyle = c; g.globalAlpha = a; g.fill(); };
        if (on) {
          paint(COLOURS[p.letter], still ? 1 : 0.72 + 0.28 * e);
          if (e > 0.05 || glow > 0.05) paint(FLASH, Math.min(0.8, e * 0.55 + glow * 0.5));
        } else {
          paint(INK, 0.055);
          if (glow > 0.01) paint(tint, Math.min(0.85, glow));
        }
      }
      g.globalAlpha = 1;
    }

    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;
    let raf = 0;
    const frame = () => {
      const t = now();
      taps = taps.filter((q) => t - q.t < 2);
      draw(t);
      raf = requestAnimationFrame(frame);
    };
    const size = () => {
      w = el.clientWidth;
      h = el.clientHeight;
      const dpr = Math.min(2, devicePixelRatio || 1);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      pads = wall(w, h);
      draw(still ? 0 : now());
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    if (still) return () => ro.disconnect();

    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) raf = requestAnimationFrame(frame);
    });
    io.observe(el);
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: (e.clientX - r.left - pads.left) / pads.cell - 0.5, y: (e.clientY - r.top - pads.top) / pads.cell - 0.5 };
    };
    const down = (e: PointerEvent) => { taps = [...taps.slice(-5), { ...at(e), t: now(), c: COLOURS[Math.floor(Math.random() * COLOURS.length)] }]; };
    const move = (e: PointerEvent) => { mouse = e.pointerType === 'mouse' ? at(e) : null; };
    const out = () => { mouse = null; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', out);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', out);
    };
  });
</script>

<section class="hero" bind:this={box}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <h1 class="sr">Groove. {tl('Make beats and jam live, right in the browser')}</h1>
  <div class="cta">
    <a class="btn primary big" href={APP_HASH}>{tl('Open Groove')} →</a>
    <a class="btn big how" href={HOW_HASH}>{tl('How it works')}</a>
  </div>
  <div class="cta google"><SignInCta /></div>
  <button class="down" onclick={() => document.getElementById('story')?.scrollIntoView({ behavior: reduced.current ? 'auto' : 'smooth', block: 'start' })}>
    {touch.current ? tl('Swipe up') : tl('Scroll on')}
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={touch.current ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} /></svg>
  </button>
</section>

<style>
  /* the whole first screen, edge to edge */
  .hero { position: relative; width: 100vw; margin-inline: calc(50% - 50vw); height: 100svh; min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: var(--s-2); padding: 0 var(--pad) max(16px, env(safe-area-inset-bottom)); box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  /* the wall goes dark towards the buttons */
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; mask: linear-gradient(#000 62%, rgba(0, 0, 0, .25) 88%, transparent); -webkit-mask: linear-gradient(#000 62%, rgba(0, 0, 0, .25) 88%, transparent); }
  .cta { position: relative; display: flex; gap: var(--s-3); animation: up .5s ease-out .9s both; }
  .cta .btn { white-space: nowrap; }
  .google { justify-content: center; }
  .google:not(:has(button)) { display: none; }
  .how { background: color-mix(in srgb, var(--surface-1) 60%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
  .down { position: relative; display: inline-flex; align-items: center; gap: var(--s-2); min-height: 44px; padding: 0 var(--s-4); font: 600 13px var(--mono); color: var(--text-1); background: none; border: 0; animation: up .5s ease-out 1.2s both; }
  .down svg { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.4s ease-in-out infinite; }
  @media (max-width: 520px) { .cta { width: 100%; gap: var(--s-2); } .hero .cta .btn.big { flex: 1 1 auto; padding: 0 var(--s-3); font-size: 15px; } }
  @media (max-width: 350px) { .hero .cta .btn.big { padding: 0 var(--s-2); font-size: 13px; } }
  @media (max-height: 500px) { .google { display: none; } .hero { padding-bottom: var(--s-1); gap: 0; } .hero .cta .btn.big { min-height: 44px; } .down { min-height: 36px; } }
  @keyframes up { from { opacity: 0; transform: translateY(12px); } }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
  @media (prefers-reduced-motion: reduce) { .cta, .down, .down svg { animation: none; } }
</style>
