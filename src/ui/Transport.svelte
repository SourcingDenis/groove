<script lang="ts">
  import { tl } from '../i18n.svelte';
  interface Props {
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
  }
  let { playing, bpm, canUndo, canRedo, onToggle, onBpm, onUndo, onRedo, rec, onRec }: Props = $props();

  let editing = $state(false);
  // a type=number input binds as a number once it holds a valid value, so accept both
  let draft = $state<string | number>('');
  let input: HTMLInputElement | undefined = $state();

  function startEdit() {
    draft = String(bpm);
    editing = true;
    queueMicrotask(() => { input?.focus(); input?.select(); });
  }
  function commit() {
    if (!editing) return;
    editing = false;
    const n = parseFloat(String(draft).replace(',', '.'));
    if (Number.isFinite(n)) onBpm(n);
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') editing = false;
  }

  // tap tempo: average of the last few taps, reset after a 2 s pause
  let taps: number[] = [];
  function tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    taps = taps.slice(-5);
    if (taps.length >= 2) {
      const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      onBpm(60000 / avg);
    }
  }
</script>

<section class="bar" data-tour="transport">
  <button class="play" class:on={playing} onclick={onToggle} aria-label={playing ? tl('Stop') : tl('Play')}>
    {playing ? '■' : '▶'}
  </button>
  <div class="bpm">
    <button onclick={() => onBpm(bpm - 1)} aria-label={tl('Slower')}>−</button>
    {#if editing}
      <input bind:this={input} bind:value={draft} class="bpm-in" type="number" inputmode="decimal" min="30" max="300" aria-label="BPM" onblur={commit} onkeydown={keydown} />
    {:else}
      <button class="bpm-num" onclick={startEdit} aria-label={tl('BPM {bpm}, tap to type', { bpm })}>{bpm}</button>
    {/if}
    <button onclick={() => onBpm(bpm + 1)} aria-label={tl('Faster')}>+</button>
  </div>
  <button onclick={tap}>Tap</button>
  <button class="rec" class:on={rec} aria-pressed={rec} onclick={onRec} aria-label={rec ? tl('Stop recording notes') : tl('Record notes')}>● REC</button>
  <span class="spacer"></span>
  <button onclick={onUndo} disabled={!canUndo} aria-label={tl('Undo')}>↶</button>
  <button onclick={onRedo} disabled={!canRedo} aria-label={tl('Redo')}>↷</button>
</section>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; position: sticky; top: 0; z-index: 5; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; }
  .play { width: 56px; min-height: 52px; font-size: var(--fs-display); }
  .play.on { background: var(--on); color: var(--on-text); }
  .bpm { display: flex; align-items: center; gap: 4px; }
  .bpm-num { min-width: 3.4em; font-size: var(--fs-value); font-variant-numeric: tabular-nums; background: transparent; border-color: transparent; }
  .bpm-in { width: 4.6em; min-height: var(--ctl); font: inherit; font-size: var(--fs-value); text-align: center; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--accent); border-radius: var(--r-ctl); user-select: text; -webkit-user-select: text; }
  .spacer { flex: 1; }
  .rec { color: var(--record); padding: 0 var(--s-2); }
  .rec.on { background: var(--record); color: var(--on-record); border-color: var(--record); }
</style>
