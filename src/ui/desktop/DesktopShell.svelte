<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { i18n, setLang } from '../../i18n.svelte';
  import Transport from '../Transport.svelte';
  import type { TabId } from '../Tabs.svelte';

  interface Props {
    tab: TabId;
    playing: boolean;
    bpm: number;
    canUndo: boolean;
    canRedo: boolean;
    onToggle: () => void;
    onBpm: (bpm: number) => void;
    onUndo: () => void;
    onRedo: () => void;
    rec: boolean;
    onRec: () => void;
    onTab: (t: TabId) => void;
    sessionPane: Snippet;
    stepsPane: Snippet;
    soundPane: Snippet;
    mixerPane: Snippet;
    livePane: Snippet;
    visualsPane: Snippet;
    morePane: Snippet;
  }
  let { tab, onTab, sessionPane, stepsPane, soundPane, mixerPane, livePane, visualsPane, morePane, ...bar }: Props = $props();

  // the tour (and the rail) speak in tabs; on a wide screen several of them share one view
  const main = $derived<'session' | 'mixer' | 'live' | 'visuals' | 'more'>(tab === 'live' ? 'live' : tab === 'visuals' ? 'visuals' : tab === 'more' ? 'more' : tab === 'mixer' ? 'mixer' : 'session');

  const RAIL: { id: TabId; label: string; icon: string; on: (t: TabId) => boolean }[] = [
    { id: 'session', label: 'Session', icon: '▦', on: (t) => t === 'session' || t === 'steps' || t === 'sound' },
    { id: 'mixer', label: 'Mixer', icon: '☰', on: (t) => t === 'mixer' },
    { id: 'live', label: 'Live', icon: '◉', on: (t) => t === 'live' },
    { id: 'visuals', label: 'Visuals', icon: '✺', on: (t) => t === 'visuals' },
    { id: 'more', label: 'More', icon: '⋯', on: (t) => t === 'more' },
  ];

  // dock height: dragged with the mouse or the arrow keys, remembered between visits
  const DOCK_KEY = 'groove.dock';
  const clampDock = (v: number) => Math.min(0.62, Math.max(0.22, v));
  let dock = $state(0.44);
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

<div class="desk" class:full={main !== 'session'} style:--dock={`${Math.round(dock * 100)}%`}>
  <header class="top">
    <span class="brand">Groove</span>
    <div class="transport"><Transport {...bar} /></div>
    <button
      class="lang"
      onclick={() => setLang(i18n.lang === 'en' ? 'uk' : 'en')}
      aria-label={i18n.lang === 'en' ? 'Switch to Ukrainian' : 'Перейти на англійську'}
      lang={i18n.lang === 'en' ? 'uk' : 'en'}
    >{i18n.lang === 'en' ? 'UA' : 'EN'}</button>
  </header>

  <div class="rail" role="tablist" aria-label={tl('Views')} data-tour="tabs">
    {#each RAIL as r}
      <button role="tab" aria-selected={r.on(tab)} class:sel={r.on(tab)} onclick={() => onTab(r.id)}>
        <span class="ico" aria-hidden="true">{r.icon}</span>
        <span>{tl(r.label)}</span>
      </button>
    {/each}
  </div>

  <div class="center" bind:this={root}>
    <section class="main" class:live={main === 'live'} class:more={main === 'more'} class:visuals={main === 'visuals'} aria-label={tl('Main view')}>
      {#if main === 'session'}{@render sessionPane()}
      {:else if main === 'mixer'}{@render mixerPane()}
      {:else if main === 'live'}{@render livePane()}
      {:else if main === 'visuals'}{@render visualsPane()}
      {:else}{@render morePane()}{/if}
    </section>

    {#if main === 'session'}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
      <div
        class="split"
        role="separator"
        aria-orientation="horizontal"
        aria-label={tl('Resize the editor')}
        tabindex="0"
        aria-valuenow={Math.round(dock * 100)}
        aria-valuemin="22"
        aria-valuemax="62"
        onpointerdown={drag}
        onkeydown={splitKey}
      ></div>
      <section class="dock" aria-label={tl('Editor')}>
        <div class="dock-title">{tl('Clip')}</div>
        <div class="dock-body">
          {@render stepsPane()}
        </div>
      </section>
    {/if}
  </div>

  {#if main === 'session'}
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
    grid-template-rows: 64px minmax(0, 1fr);
    gap: 6px;
    padding: 6px;
    overflow: hidden;
  }
  .desk.full { grid-template-columns: var(--rail) minmax(0, 1fr); }
  .top { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; padding: 0 8px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); }
  .brand { font-weight: 800; font-size: var(--fs-value); letter-spacing: .04em; color: var(--accent); padding: 0 8px; }
  .transport { flex: 1; min-width: 0; }
  .transport :global(.bar) { position: static; border: 0; background: transparent; padding: 0; flex-wrap: nowrap; }
  .lang { min-width: var(--ctl); color: var(--accent); }

  .rail { display: flex; flex-direction: column; gap: 4px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; }
  .rail button { min-height: 72px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: var(--fs-label); background: transparent; border-color: transparent; color: var(--text-2); }
  .rail button:hover { color: var(--text-1); background: var(--surface-2); }
  .rail button.sel { color: var(--text-1); background: var(--surface-2); border-color: var(--border); box-shadow: inset 3px 0 0 var(--accent); }
  .ico { font-size: var(--fs-display); line-height: 1; }

  .center { min-height: 0; display: flex; flex-direction: column; }
  .main { flex: 1 1 0; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
  .split { flex: 0 0 10px; cursor: row-resize; display: flex; align-items: center; justify-content: center; touch-action: none; }
  .split::before { content: ''; width: 64px; height: 3px; border-radius: 2px; background: var(--border); }
  .split:hover::before, .split:focus-visible::before { background: var(--accent); }
  .split:focus-visible { outline: none; }
  .dock { flex: 0 0 var(--dock); min-height: 0; display: flex; flex-direction: column; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); }
  .dock-title { padding: 6px 10px 0; font-size: var(--fs-label); color: var(--text-2); text-transform: uppercase; letter-spacing: .08em; }
  .dock-body { flex: 1; min-height: 0; overflow: auto; padding: 6px; display: flex; flex-direction: column; gap: 6px; }

  .inspector { min-height: 0; overflow: auto; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 6px; display: flex; flex-direction: column; gap: 6px; }
  /* a mouse needs less room than a finger: the clip grid shrinks so a whole scene list fits */
  .main :global(.slot), .main :global(.scene) { min-height: 36px; }
  .main :global(.stop) { min-height: 30px; }
  .main :global(.hint) { display: none; }
  .main :global(.seg2 button), .main :global(.quant select), .main :global(.stopall) { min-height: 34px; }
  .main.live :global(.page) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .main.live :global(.page > :nth-child(-n + 2)) { grid-column: 1 / -1; }
  .main.visuals :global(.stage) { height: auto; }
  .main.more :global(.page) { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); align-items: start; gap: 8px; }
  .main.more :global(.page > *) { height: 100%; }
  .main > :global(*), .dock-body > :global(*), .inspector > :global(*) { flex-shrink: 0; }
</style>
