<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl, i18n } from '../i18n.svelte';

  interface Props {
    recNotes: boolean;
    recSet: boolean;
    busy: boolean;
    renderHint: string;
    onRecNotes: () => void;
    onRecSet: () => void;
    canCapture: boolean;
    onCapture: () => void;
    onRender: () => void;
    stemsHint?: string;
    onStems?: () => void;
    onLive?: () => void;
    /** `round`: the phone dock's round button, its menu opening upwards */
    round?: boolean;
  }
  let p: Props = $props();
  const recording = $derived(p.recNotes || p.recSet);

  // a popover that closes on Escape or a tap outside
  let open = $state(false);
  let el: HTMLElement | undefined = $state();
  function outside(e: PointerEvent) {
    if (open && el && !el.contains(e.target as Node)) open = false;
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); }
  }
  const pick = (fn: () => void) => () => { open = false; fn(); };
</script>

<svelte:window onpointerdown={outside} onkeydown={key} />

<div class="menu" class:round={p.round} bind:this={el} data-tour="record" data-lang={i18n.lang}>
  {#if p.round}
    <button class="rec round" class:on={recording} aria-haspopup="menu" aria-expanded={open} aria-label={tl('Record')} onclick={() => (open = !open)}><i aria-hidden="true"></i></button>
  {:else}
    <button class="rec" class:on={recording} aria-haspopup="menu" aria-expanded={open} aria-label={tl('Record')} onclick={() => (open = !open)}><Icon name="record" />&nbsp;{tl('Record')} <Icon name="caret-down" /></button>
  {/if}
  {#if open}
    <div class="pop" role="menu" aria-label={tl('Record')}>
      <button role="menuitemcheckbox" aria-checked={p.recNotes} onclick={pick(p.onRecNotes)}>
        <b>{p.recNotes ? tl('Stop recording notes') : tl('Record notes')}</b>
        <small>{tl('Writes what you play and every knob you move into the pattern. If nothing is playing, one bar is counted in first.')}</small>
      </button>
      <button role="menuitem" disabled={!p.canCapture} onclick={pick(p.onCapture)}>
        <b>{tl('Capture')}</b>
        <small>{tl('Makes a clip of what you just played, though nothing was recording.')}</small>
      </button>
      <button role="menuitemcheckbox" aria-checked={p.recSet} disabled={p.busy && !p.recSet} onclick={pick(p.onRecSet)}>
        <b>{p.recSet ? tl('Stop and save') : tl('Record set')}</b>
        <small>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</small>
      </button>
      <button role="menuitem" disabled={p.busy || p.recSet} onclick={pick(p.onRender)}>
        <b>{tl('Render song to WAV')}</b>
        <small>{p.renderHint}</small>
      </button>
      {#if p.onStems}
        <button role="menuitem" disabled={p.busy || p.recSet} onclick={pick(p.onStems)}>
          <b>{tl('Export stems (ZIP)')}</b>
          <small>{p.stemsHint}</small>
        </button>
      {/if}
      {#if p.onLive}
        <button role="menuitem" disabled={p.busy || p.recSet} onclick={pick(p.onLive)}>
          <b>{tl('Export to Ableton Live')}</b>
          <small>{tl('Clips, scenes and the arrangement as notes and as sound, in a ZIP. For Live 11.3 and later.')}</small>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .menu { position: relative; }
  .rec { color: var(--record); white-space: nowrap; }
  .rec.on { background: var(--record); color: var(--on-record); border-color: var(--record); }
  .rec.round { width: 46px; height: 46px; min-width: 46px; min-height: 46px; padding: 0; border-radius: 50%; display: grid; place-items: center; background: var(--surface-0); border: 2px solid var(--record); }
  .rec.round i { width: 20px; height: 20px; border-radius: 50%; background: var(--record); }
  .rec.round.on { background: var(--record); }
  .rec.round.on i { background: var(--on-record); border-radius: 3px; width: 14px; height: 14px; animation: blink 1s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .rec.round.on i { animation: none; } }
  @keyframes blink { 50% { opacity: .35; } }
  .pop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 20; width: min(300px, calc(100vw - 16px)); display: flex; flex-direction: column; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: 0 6px 24px rgba(0, 0, 0, .5); padding: 4px; gap: 2px; }
  .menu.round .pop { position: fixed; left: 8px; right: 8px; width: auto; top: auto; bottom: calc(var(--dock-h, 132px) + 8px); }
  .pop button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 6px 10px; background: transparent; border-color: transparent; }
  .pop button:hover:not(:disabled) { background: var(--surface-2); }
  .pop button[aria-checked='true'] { box-shadow: inset 3px 0 0 var(--record); }
  .pop small { font-size: var(--fs-label); color: var(--text-2); white-space: normal; }
  @media (max-width: 599px) { .menu:not(.round) .pop { position: fixed; right: 8px; left: 8px; width: auto; top: auto; } }
</style>
