<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { feel } from '../feel.svelte';
  import Nav, { type ViewId } from '../Nav.svelte';

  interface Props {
    view: ViewId;
    onView: (v: ViewId) => void;
    topBar: Snippet;
    ideasPane: Snippet;
    createPane: Snippet;
    stepsPane: Snippet;
    soundPane: Snippet;
    rackPane: Snippet;
    arrangePane: Snippet;
    mixerPane: Snippet;
    performPane: Snippet;
  }
  let { view, onView, topBar, ideasPane, createPane, stepsPane, soundPane, rackPane, arrangePane, mixerPane, performPane }: Props = $props();
  const create = $derived(view === 'create');

  // dock height: dragged with the mouse or the arrow keys, remembered between visits
  const DOCK_KEY = 'groove.dock';
  const clampDock = (v: number) => Math.min(0.8, Math.max(0.22, v));
  let dock = $state(0.55);
  try { const v = parseFloat(localStorage.getItem(DOCK_KEY) ?? ''); if (Number.isFinite(v)) dock = clampDock(v); } catch { /* storage blocked */ }
  let root: HTMLElement | undefined = $state();
  function setDock(v: number) {
    dock = clampDock(v);
    try { localStorage.setItem(DOCK_KEY, String(dock)); } catch { /* ignore */ }
  }
  function drag(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!root) return;
      const r = root.getBoundingClientRect();
      dock = clampDock((r.bottom - ev.clientY) / r.height);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDock(dock);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  function splitKey(e: KeyboardEvent) {
    if (e.key === 'ArrowUp') { setDock(dock + 0.03); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { setDock(dock - 0.03); e.preventDefault(); }
  }
</script>

<div class="desk" class:full={!create} style:--dock={`${Math.round(dock * 100)}%`}>
  <div class="top">{@render topBar()}</div>

  <Nav {view} {onView} fixed={false} rack />

  <div class="center" bind:this={root}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <section class="main" onpointerdowncapture={() => { if (create) feel.pane = 'clips'; }} class:perform={view === 'perform'} aria-label={tl('Main view')}>
      {#if view === 'ideas'}{@render ideasPane()}
      {:else if view === 'create'}{@render createPane()}
      {:else if view === 'rack'}{@render rackPane()}
      {:else if view === 'arrange'}{@render arrangePane()}
      {:else if view === 'mix'}{@render mixerPane()}
      {:else}{@render performPane()}{/if}
    </section>

    {#if create}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
      <div
        class="split"
        role="separator"
        aria-orientation="horizontal"
        aria-label={tl('Resize the editor')}
        tabindex="0"
        aria-valuenow={Math.round(dock * 100)}
        aria-valuemin="22"
        aria-valuemax="80"
        onpointerdown={drag}
        onkeydown={splitKey}
      ></div>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <section class="dock" onpointerdowncapture={() => (feel.pane = 'editor')} aria-label={tl('Editor')}>
        <div class="dock-body">
          {@render stepsPane()}
        </div>
      </section>
    {/if}
  </div>

  {#if create}
    <aside class="inspector" aria-label={tl('Sound')}>{@render soundPane()}</aside>
  {/if}
</div>

<style>
  .desk {
    --rail: 84px;
    --inspector: clamp(340px, 25vw, 440px);
    height: 100vh;
    height: 100dvh;
    display: grid;
    grid-template-columns: var(--rail) minmax(0, 1fr) var(--inspector);
    grid-template-rows: auto minmax(0, 1fr);
    gap: 6px;
    padding: 6px;
    overflow: hidden;
  }
  .desk.full { grid-template-columns: var(--rail) minmax(0, 1fr); }
  .top { grid-column: 1 / -1; min-width: 0; }


  .center { min-height: 0; display: flex; flex-direction: column; }
  .main { flex: 1 1 0; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
  .split { flex: 0 0 10px; cursor: row-resize; display: flex; align-items: center; justify-content: center; touch-action: none; }
  .split::before { content: ''; width: 64px; height: 3px; border-radius: 2px; background: var(--border); }
  .split:hover::before, .split:focus-visible::before { background: var(--text-1); }
  .split:focus-visible { outline: none; }
  .dock { flex: 0 0 var(--dock); min-height: 0; display: flex; flex-direction: column; background: var(--surface-1); border-radius: var(--r-panel); }
  .dock-body { flex: 1; min-height: 0; overflow: auto; padding: 6px; display: flex; flex-direction: column; gap: 6px; }

  /* the roll fills the editor; the first line of what follows (Develop, automation) shows that there is more below */
  .dock-body > :global(.roll.dense) { height: calc(100% - 30px); min-height: 330px; }

  .inspector { min-height: 0; overflow: auto; background: var(--surface-1); border-radius: var(--r-panel); padding: 6px; display: flex; flex-direction: column; gap: 6px; }
  /* a mouse needs less room than a finger: the clip grid shrinks so a whole scene list fits */
  .main :global(.slot), .main :global(button.scene) { min-height: 36px; }
  /* bars a mouse can hit comfortably; the timeline fills the width */
  .main :global(.arr) { --cell: 32px; }
  .main :global(.arr .mode) { flex: 0 0 auto; }
  .main :global(.arr .bar .dim) { margin-right: auto; }
  /* launching and the track list share one line, so the clips start higher */
  .main > :global(.page[data-tour='clips']) { flex-direction: row; flex-wrap: wrap; align-items: center; }
  .main > :global(.page[data-tour='clips'] > *) { flex: 1 0 100%; }
  .main > :global(.page[data-tour='clips'] > .bar) { flex: 1 1 auto; }
  .main > :global(.page[data-tour='clips'] > .mgr:not([open])) { flex: 0 0 auto; }
  .main :global(.quant) { flex: 0 0 auto; }
  .main :global(.stop) { min-height: 30px; }
  .main :global(.seg2 button), .main :global(.quant select), .main :global(.stopall) { min-height: 34px; }
  /* Perform: visuals and scenes across the top; play, motion, mute scenes and FILL stacked on the left beside the XY pad; mute/solo across the bottom */
  .main.perform :global(.page) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row dense; align-items: start; }
  .main.perform :global(.page > :nth-child(-n + 2)), .main.perform :global(.page > :nth-child(8)) { grid-column: 1 / -1; }
  .main.perform :global(.page > :nth-child(3)), .main.perform :global(.page > :nth-child(5)), .main.perform :global(.page > :nth-child(6)), .main.perform :global(.page > :nth-child(7)) { grid-column: 1; }
  .main.perform :global(.page > :nth-child(4)) { grid-column: 2; grid-row: 3 / span 4; align-self: stretch; }
  .main.perform :global(.page > :nth-child(4) .pad) { flex: 1; aspect-ratio: auto; max-height: none; min-height: 240px; }
  .main.perform :global(.mutes) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .main.perform :global(.mute) { grid-template-columns: 1fr 36px; }
  .main.perform :global(.mute .big) { min-height: 40px; }
  .main :global(.stage) { height: auto; }
  .main > :global(*), .dock-body > :global(*), .inspector > :global(*) { flex-shrink: 0; }
</style>
