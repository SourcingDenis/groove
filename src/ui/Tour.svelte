<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { cardSpot, taskOf, type Box, type TourDeed, type TourStep } from '../tour';
  import Icon from './Icon.svelte';
  import { keyLabel } from './shortcut';

  /**
   * The tour is done with the hands: what a step is about stays live under the dimmed page, the card says what to try,
   * and once it is done the tour goes on by itself. "Next" is always there for those who only want to look.
   */
  interface Props {
    /** open the view a step needs */
    onShow: (step: TourStep) => void;
    /** finished = reached the end; false = skipped */
    onClose: (finished: boolean) => void;
    /** the steps to walk through (the whole tour, or only what is new) */
    steps: TourStep[];
    /** what the person has done: a step is over when its value becomes another one, and not false */
    deeds: Record<TourDeed, unknown>;
    /** something the person opened lies over the page: the tour waits for it to close */
    busy: boolean;
  }
  let { onShow, onClose, steps, deeds, busy }: Props = $props();

  let i = $state(0);
  let rect = $state<Box | null>(null);
  let spot = $state<{ x: number; y: number } | null>(null);
  let cardAtTop = $state(false);
  let card: HTMLElement | undefined = $state();
  let nextBtn: HTMLButtonElement | undefined = $state();
  let token = 0;

  const step = $derived(steps[i]);
  const last = $derived(i === steps.length - 1);
  const shown = (el: HTMLElement | null) => (el && el.getClientRects().length ? el : null);
  const find = (s: TourStep) => (s.target ? shown(document.querySelector<HTMLElement>(`[data-tour="${s.target}"]`)) : null);

  // --- the task ---
  let task = $state<{ task: string; until: TourDeed } | null>(null);
  let before: unknown;
  let done = $state(false);
  let pressing = $state(false);
  $effect(() => {
    const now = task && deeds[task.until];
    if (task && !done && now && now !== before) done = true;
  });
  /** long enough to see what the press did; a fader still being dragged, or a menu that was opened, is not interrupted */
  const ON_MS = 1300;
  $effect(() => {
    void deeds.edit; // three steps in a row are one try
    if (!done || busy || pressing) return;
    const t = setTimeout(() => go(1), ON_MS);
    return () => clearTimeout(t);
  });

  /** Where the target is now, without moving anything. */
  function measure(first = false) {
    const el = find(step);
    if (!el) { rect = null; spot = null; return; }
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    let r = el.getBoundingClientRect();
    // panes scroll on their own: the hole stays inside the one the target is in
    const pane = paneOf(el);
    if (pane) {
      const pr = pane.getBoundingClientRect();
      const top = Math.max(r.top, pr.top);
      r = new DOMRect(r.left, top, r.width, Math.max(24, Math.min(r.bottom, pr.bottom) - top));
    }
    const pad = 5;
    const x = Math.max(2, r.left - pad);
    const y = Math.max(2, r.top - pad);
    const next = { x, y, w: Math.min(vw - 2, r.right + pad) - x, h: Math.min(vh - 2, r.bottom + pad) - y };
    if (!first && rect && next.x === rect.x && next.y === rect.y && next.w === rect.w && next.h === rect.h) return;
    rect = next;
    // what is pressed on a tall target is mostly at its top, so the card goes to the bottom
    cardAtTop = !!step.high || (r.top + r.height / 2 > vh * 0.55 && r.height < vh * 0.5);
    spot = card ? cardSpot(next, { w: card.offsetWidth, h: card.offsetHeight }, vw, vh) : null;
  }
  function paneOf(el: HTMLElement): HTMLElement | null {
    let pane: HTMLElement | null = el.parentElement;
    while (pane && !(/(auto|scroll)/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight + 1)) pane = pane.parentElement;
    return pane;
  }

  async function show(n: number, dir: 1 | -1) {
    const my = ++token;
    if (steps[n].optional) {
      // nothing to point at: the step is passed over before its card is seen
      onShow(steps[n]);
      await tick();
      if (my !== token) return;
      const nx = n + dir;
      if (!find(steps[n]) && steps[nx]) { void show(nx, dir); return; }
    }
    i = n;
    rect = null;
    spot = null;
    done = false;
    task = null;
    onShow(steps[n]);
    await tick();
    // the view has just switched: give the new page a few frames to appear
    for (let f = 0; f < 24 && steps[n].target && !find(steps[n]); f++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (my !== token) return;
    }
    if (my !== token) return;
    const el = find(steps[n]);
    const t = taskOf(steps[n], untrack(() => !!deeds.clip));
    before = t && deeds[t.until];
    // music that already plays needs no starting: the step is read and passed
    task = t?.until === 'play' && before ? null : t;
    await tick();
    if (el && paneOf(el)) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    measure(true);
    nextBtn?.focus({ preventScroll: true });
  }

  function go(dir: 1 | -1) {
    const n = i + dir;
    if (n < 0) return;
    if (n >= steps.length) { onClose(true); return; }
    void show(n, dir);
  }

  onMount(() => {
    void show(0, 1);
    // the page under the tour is alive: panels open, lists grow
    const t = setInterval(measure, 200);
    return () => { token++; clearInterval(t); };
  });

  function escape(e: KeyboardEvent) {
    // Escape that closed a menu or let go of a selection is spent
    if (e.key === 'Escape' && !e.defaultPrevented && !busy && !document.querySelector('dialog[open]')) { e.preventDefault(); onClose(false); }
  }
  /** On the card the keys turn its pages; they do not reach the clips behind it. */
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key !== 'Escape' && !e.ctrlKey && !e.metaKey && e.key !== 'Tab') e.stopPropagation();
  }
  const words = { find: keyLabel('Mod + K'), mod: keyLabel('Mod') };
</script>

<svelte:window onkeydown={escape} onresize={() => measure(true)} onscroll={() => measure()} onpointerdowncapture={() => (pressing = true)} onpointerupcapture={() => (pressing = false)} onpointercancelcapture={() => (pressing = false)} />

<div class="tour" role="dialog" aria-label={tl('Welcome tour')}>
  {#if rect}
    <div class="hole" class:ok={done} style:left="{rect.x}px" style:top="{rect.y}px" style:width="{rect.w}px" style:height="{rect.h}px"></div>
    {#if task}
      <!-- around the target nothing can be pressed by accident; the target itself is live -->
      <i class="shut" style:inset="0 0 auto 0" style:height="{rect.y}px"></i>
      <i class="shut" style:inset="{rect.y + rect.h}px 0 0 0"></i>
      <i class="shut" style:left="0" style:top="{rect.y}px" style:width="{rect.x}px" style:height="{rect.h}px"></i>
      <i class="shut" style:right="0" style:left="{rect.x + rect.w}px" style:top="{rect.y}px" style:height="{rect.h}px"></i>
    {:else}<i class="shut" style:inset="0"></i>{/if}
  {:else if !task}
    <div class="shut dim" style:inset="0"></div>
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="card" class:top={cardAtTop && !spot} class:mid={!rect && !task} class:free={!!spot} style:left={spot ? `${spot.x}px` : undefined} style:top={spot ? `${spot.y}px` : undefined} bind:this={card} onkeydown={onKey}>
    <div class="dots" role="img" aria-label={tl('Step {i} of {n}', { i: i + 1, n: steps.length })}>{#each steps as s, n (s.id)}<i class:on={n <= i}></i>{/each}</div>
    <h2>{tl(step.title)}</h2>
    <p>{tl(step.body, words)}</p>
    {#if task}
      <p class="task" class:done aria-live="polite"><span class="tick" aria-hidden="true">{#if done}✓{:else}<Icon name="arrow-right" size={14} />{/if}</span>{done ? tl('Done!') : tl(task.task, words)}</p>
    {/if}
    <div class="btns">
      {#if !last}<button class="skip" onclick={() => onClose(false)}>{tl('Skip tour')}</button>{:else}<span></span>{/if}
      <button onclick={() => go(-1)} disabled={i === 0}>{tl('Back')}</button>
      <button class="next" class:quiet={task && !done} bind:this={nextBtn} onclick={() => go(1)}>{last ? tl('Finish') : i === 0 ? tl('Start') : tl('Next')}</button>
    </div>
  </div>
</div>

<style>
  .tour { position: fixed; inset: 0; z-index: 50; pointer-events: none; }
  .shut { position: absolute; pointer-events: auto; }
  .dim { background: rgba(0, 0, 0, 0.62); }
  .hole { position: absolute; border-radius: 10px; box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.62); outline: 2px solid var(--now); }
  .hole.ok { outline-color: var(--on); }
  .card { pointer-events: auto; position: absolute; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom)); width: min(380px, calc(100vw - 16px)); margin: 0 auto; max-height: 48vh; overflow-y: auto; box-sizing: border-box; background: var(--surface-1); color: var(--text-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5); }
  .card.top { bottom: auto; top: calc(8px + env(safe-area-inset-top)); }
  .card.mid { bottom: auto; top: 50%; transform: translateY(-50%); max-height: 80vh; }
  .card.free { right: auto; bottom: auto; margin: 0; }
  .dots { display: flex; gap: 4px; }
  .dots i { flex: 1; height: 3px; border-radius: 2px; background: var(--surface-3); }
  .dots i.on { background: var(--on); }
  h2 { margin: 0; font-size: var(--fs-title); }
  p { margin: 0; font-size: var(--fs-body); line-height: 1.45; color: var(--text-2); }
  .task { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: var(--r-cell); background: var(--surface-2); color: var(--text-1); font-weight: 600; }
  .tick { display: grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--now); color: var(--on-now); }
  .done .tick { background: var(--on); color: var(--on-text); }
  .btns { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; margin-top: 2px; }
  .btns button { min-width: 64px; }
  .skip { justify-self: start; white-space: nowrap; padding-inline: 4px; background: transparent; color: var(--text-2); }
  .next:not(.quiet) { background: var(--on); color: var(--on-text); }
  /* sideways the card stands at the right, beside the column of places: the left half stays free for the fingers */
  @media (orientation: landscape) and (max-height: 500px) { .card { width: min(320px, 46vw); max-height: calc(100vh - 16px); } .card:not(.free, .mid) { margin: 0; left: auto; right: calc(92px + env(safe-area-inset-right)); } }
</style>
