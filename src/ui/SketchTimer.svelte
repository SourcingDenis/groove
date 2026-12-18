<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Store } from '../store/store';
  import { notify, showToast } from './toast.svelte';

  /**
   * A timeboxed sketch session ("write first, edit later"): while the timer runs nothing can be deleted,
   * so the only way is forward. When it ends, it is time to listen back and edit.
   */
  interface Props { store: Store }
  let { store }: Props = $props();

  const CHOICES = [10, 20, 45];
  let open = $state(false);
  let until = $state<number | null>(null);
  let now = $state(Date.now());
  let tick: ReturnType<typeof setInterval> | undefined;

  const left = $derived(until === null ? 0 : Math.max(0, until - now));
  const clock = $derived(`${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`);

  function run() {
    clearInterval(tick);
    now = Date.now();
    tick = setInterval(() => {
      now = Date.now();
      if (until !== null && now >= until) end(true);
    }, 1000);
  }
  function start(min: number) {
    open = false;
    until = Date.now() + min * 60000;
    store.sketchUntil = until;
    run();
    showToast({ message: tl('Sketch for {n} min: keep going forward, nothing gets deleted.', { n: min }), undo: () => end(false) }, 4000);
  }
  // the bar can be drawn again (layout switch) while a sketch runs: keep counting
  onMount(() => { until = store.sketchUntil; if (until !== null) run(); });
  function end(done: boolean) {
    clearInterval(tick);
    until = null;
    store.sketchUntil = null;
    if (done) notify(tl('Time is up. Now listen back and edit.'), 8000);
  }
  onDestroy(() => clearInterval(tick));
</script>

<div class="sk">
  {#if until !== null}
    <button class="run" onclick={() => end(false)} aria-label={tl('Sketching: {time} left. End now', { time: clock })} title={tl('End the sketch now')}>✎ {clock}</button>
  {:else}
    <button onclick={() => (open = !open)} aria-expanded={open} title={tl('A timed sketch: nothing can be deleted until it ends')}>✎ {tl('Sketch')}</button>
    {#if open}
      <div class="menu" role="menu">
        <p>{tl('Write first, edit later: for a set time nothing can be deleted.')}</p>
        {#each CHOICES as m (m)}<button role="menuitem" onclick={() => start(m)}>{tl('{n} min', { n: m })}</button>{/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .sk { position: relative; }
  .sk > button { min-height: 32px; padding: 0 10px; white-space: nowrap; }
  .run { background: var(--accent); color: var(--on-accent, #111); border-color: var(--accent); font-variant-numeric: tabular-nums; }
  .menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 50; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-panel, 8px); padding: 8px; display: flex; flex-direction: column; gap: 4px; width: 15em; }
  .menu p { margin: 0 0 4px; font-size: var(--fs-label); color: var(--text-2); }
  .menu button { min-height: 32px; }
</style>
