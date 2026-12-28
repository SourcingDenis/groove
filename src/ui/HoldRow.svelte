<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';

  /** FILL and the repeats: they work for as long as a finger is on them. */
  let { engine }: { engine: Engine } = $props();

  let fill = $state(false);
  function setFill(on: boolean) {
    fill = on;
    engine.fill = on;
  }
  let repeat = $state<number | null>(null);
  function hold(steps: number | null) {
    repeat = steps;
    engine.setRepeat(steps);
  }
  const REPEATS: [number, string][] = [[4, '1/4'], [2, '1/8'], [1, '1/16']];
  // the screen may be left with a finger still on a key
  onDestroy(() => { if (fill) setFill(false); if (repeat !== null) hold(null); });
</script>

<div class="reps" role="group" aria-label={tl('Hold: FILL and repeat')}>
  <button
    class="fill"
    class:sel={fill}
    aria-pressed={fill}
    onpointerdown={() => setFill(true)}
    onpointerup={() => setFill(false)}
    onpointercancel={() => setFill(false)}
    onpointerleave={() => fill && setFill(false)}
    oncontextmenu={(e) => e.preventDefault()}
  >FILL</button>
  {#each REPEATS as [n, label]}
    <button
      class:sel={repeat === n}
      onpointerdown={() => hold(n)}
      onpointerup={() => hold(null)}
      onpointercancel={() => hold(null)}
      onpointerleave={() => repeat === n && hold(null)}
      oncontextmenu={(e) => e.preventDefault()}
    >{label}</button>
  {/each}
</div>

<style>
  .reps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .fill { font-weight: 700; }
  button { min-width: 0; min-height: var(--hold, 56px); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
</style>
