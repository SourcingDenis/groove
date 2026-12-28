<script lang="ts">
  import Help from './Help.svelte';
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Performer } from '../live/perform';
  import type { Store } from '../store/store';
  import { Motion, motionSupported } from './motion.svelte';

  interface Props {
    store: Store;
    performer: Performer;
    /** track a knock plays and a shake changes */
    target: number;
    /** the XY pad's handler: tilt drives the same effect */
    perf: (x: number, y: number, active: boolean) => void;
  }
  let { store, performer, target, perf }: Props = $props();

  // svelte-ignore state_referenced_locally
  const m = new Motion(store, performer, () => target, (x, y, on) => perf(x, y, on));
  onDestroy(() => m.destroy());
</script>

{#if motionSupported}
  <div class="panel motion" data-tour="motion">
    <span class="lbl">{tl('Motion')}</span>
    <Help article="perform" text={tl('Tilt the phone to play the effect above, knock on it (or on the table it lies on) to play the selected instrument, shake it to change its sound.')} />
    {#if !m.on}
      <button class="primary" onclick={() => void m.enable()}>{tl('Turn on motion')}</button>
    {:else}
      <div class="row">
        <button class:sel={m.tilt} aria-pressed={m.tilt} onclick={() => m.setTilt(!m.tilt)}>{tl('Tilt')}</button>
        <button class:sel={m.knock} aria-pressed={m.knock} onclick={() => (m.knock = !m.knock)}>{tl('Knock')}</button>
        <button class:sel={m.shake} aria-pressed={m.shake} onclick={() => (m.shake = !m.shake)}>{tl('Shake')}</button>
      </div>
      <div class="row2">
        <div class="pad" aria-hidden="true"><i style:left="{m.dot.x * 100}%" style:top="{(1 - m.dot.y) * 100}%"></i></div>
        <div class="col">
          <button onclick={() => m.calibrate()}>{tl('Calibrate')}</button>
          <button onclick={() => m.disable()}>{tl('Turn off')}</button>
        </div>
      </div>
      <p class="flash" aria-live="polite">{m.flash}&nbsp;</p>
    {/if}
    {#if m.status}<p class="err" role="alert">{m.status}</p>{/if}
  </div>
{/if}

<style>
  .panel { background: var(--surface-1); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .flash { margin: 0; font-size: var(--fs-body); min-height: 18px; color: var(--on); }
  .row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
  .row button { min-width: 0; }
  .row2 { display: grid; grid-template-columns: 88px 1fr; gap: 8px; }
  .col { display: flex; flex-direction: column; gap: 4px; }
  .pad { position: relative; width: 88px; height: 88px; background: var(--surface-2); border-radius: var(--r-ctl); }
  .pad i { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: var(--on); }
</style>
