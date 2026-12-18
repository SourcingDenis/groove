<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { TourStep } from '../tour';

  interface Props {
    /** open the tab (and Session sub-view) a step needs */
    onShow: (step: TourStep) => void;
    /** finished = reached the end; false = skipped */
    onClose: (finished: boolean) => void;
    /** the steps to walk through (the whole tour, or only what is new) */
    steps: TourStep[];
  }
  let { onShow, onClose, steps: TOUR }: Props = $props();

  let i = $state(0);
  let rect = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let cardAtTop = $state(false);
  let nextBtn: HTMLButtonElement | undefined = $state();
  let token = 0;

  const step = $derived(TOUR[i]);
  const last = $derived(i === TOUR.length - 1);
  const shown = (el: HTMLElement | null) => (el && el.getClientRects().length ? el : null);
  /** the target, or the visible control that stands in for it while it is folded away (the phone top bar's ⋯) */
  const find = (s: TourStep) =>
    s.target
      ? shown(document.querySelector<HTMLElement>(`[data-tour="${s.target}"]`)) ?? shown(document.querySelector<HTMLElement>(`[data-tour-alt~="${s.target}"]`))
      : null;

  /** keep the highlighted element in the part of the screen the card does not cover */
  function place() {
    const el = find(step);
    if (!el) { rect = null; return; }
    const vh = window.innerHeight;
    // desktop panes scroll on their own: bring the target into its pane and keep the hole inside it
    let pane: HTMLElement | null = el.parentElement;
    while (pane && !(/(auto|scroll)/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight + 1)) pane = pane.parentElement;
    if (pane) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    let r = el.getBoundingClientRect();
    if (pane) {
      const pr = pane.getBoundingClientRect();
      r = new DOMRect(r.left, Math.max(r.top, pr.top), r.width, Math.max(24, Math.min(r.bottom, pr.bottom) - Math.max(r.top, pr.top)));
    }
    const fixed = getComputedStyle(el).position === 'fixed' || !!el.closest('.tabs, .dock');
    if (!fixed && !pane && (r.top < 72 || r.bottom > vh * 0.58)) {
      window.scrollBy(0, r.top - 76);
      r = el.getBoundingClientRect();
    }
    cardAtTop = r.top + r.height / 2 > vh * 0.5;
    const pad = 5;
    const x = Math.max(2, r.left - pad);
    const y = Math.max(2, r.top - pad);
    rect = { x, y, w: Math.min(window.innerWidth - 2, r.right + pad) - x, h: Math.min(vh - 2, r.bottom + pad) - y };
  }

  async function show(n: number, dir: 1 | -1) {
    const my = ++token;
    i = n;
    rect = null;
    onShow(TOUR[n]);
    await tick();
    // the tab has just switched: give the new page a few frames to appear
    for (let f = 0; f < 24 && TOUR[n].target && !find(TOUR[n]); f++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (my !== token) return;
    }
    if (my !== token) return;
    if (TOUR[n].optional && !find(TOUR[n])) {
      // not on this device (e.g. no motion sensors): step over it
      const nx = n + dir;
      if (nx < 0) void show(n + 1, 1);
      else if (nx >= TOUR.length) onClose(true);
      else void show(nx, dir);
      return;
    }
    place();
    nextBtn?.focus({ preventScroll: true });
  }

  function go(dir: 1 | -1) {
    // a missing optional target is only known once its tab is shown, so show() does the skipping
    const n = i + dir;
    if (n < 0) return;
    if (n >= TOUR.length) { onClose(true); return; }
    void show(n, dir);
  }

  onMount(() => { void show(0, 1); return () => { token++; }; });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onClose(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  }
</script>

<svelte:window onkeydown={onKey} onresize={place} onscroll={place} />

<div class="tour" role="dialog" aria-modal="true" aria-label={tl('Welcome tour')}>
  {#if rect}
    <div class="hole" style:left="{rect.x}px" style:top="{rect.y}px" style:width="{rect.w}px" style:height="{rect.h}px"></div>
  {:else}
    <div class="dim"></div>
  {/if}
  <div class="card" class:top={cardAtTop} class:mid={!rect}>
    <span class="count">{tl('Step {i} of {n}', { i: i + 1, n: TOUR.length })}</span>
    <h2>{tl(step.title)}</h2>
    <p>{tl(step.body)}</p>
    <div class="btns">
      <button class="skip" onclick={() => onClose(false)}>{tl('Skip tour')}</button>
      <button onclick={() => go(-1)} disabled={i === 0}>{tl('Back')}</button>
      <button class="next" bind:this={nextBtn} onclick={() => go(1)}>{last ? tl('Finish') : i === 0 ? tl('Start') : tl('Next')}</button>
    </div>
  </div>
</div>

<style>
  /* the whole overlay swallows touches, so nothing underneath is hit by accident */
  .tour { position: fixed; inset: 0; z-index: 50; }
  .dim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.66); }
  .hole { position: absolute; border-radius: 8px; box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.66); outline: 2px solid var(--accent); pointer-events: none; }
  .card {
    position: absolute; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom)); max-width: 460px; margin: 0 auto;
    max-height: 40vh; overflow-y: auto; box-sizing: border-box;
    background: var(--surface-1); color: var(--text-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 12px;
    display: flex; flex-direction: column; gap: 6px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
  }
  .card.top { bottom: auto; top: calc(8px + env(safe-area-inset-top)); }
  .card.mid { bottom: auto; top: 50%; transform: translateY(-50%); max-height: 80vh; }
  .count { font-size: var(--fs-label); color: var(--text-2); }
  h2 { margin: 0; font-size: var(--fs-value); }
  p { margin: 0; font-size: var(--fs-body); line-height: 1.4; }
  .btns { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; margin-top: 4px; }
  .btns button { min-height: var(--ctl); min-width: 64px; }
  /* sideways the screen is wide and short: a wider card needs fewer lines, and may use more of the height */
  @media (orientation: landscape) and (max-height: 500px) { .card { max-width: 640px; max-height: 62vh; } }
  .skip { background: transparent; color: var(--text-2); }
  .next { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
</style>
