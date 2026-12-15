<script lang="ts">
  /**
   * The Groove mark, live: one amber step runs along the whole G like a sequencer's playhead,
   * leaving a short fading trail. Still (the beats lit) when the person asks for reduced motion.
   */
  import { BEATS, CELLS, LOGO_AMBER, LOGO_BG, LOGO_INK } from './logo';

  interface Props { size?: number; /** milliseconds per step: 130 ≈ 16ths at 115 BPM */ step?: number; label?: string }
  let { size = 32, step = 130, label }: Props = $props();

  const n = CELLS.length;
  const period = $derived(n * step);
</script>

<svg
  class="logo"
  width={size}
  height={size}
  viewBox="0 0 512 512"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  style="--ink:{LOGO_INK};--amber:{LOGO_AMBER};--period:{period}ms"
>
  <rect width="512" height="512" rx="112" fill={LOGO_BG} />
  {#each CELLS as c, i}
    <!-- a negative delay puts step i at the head of the run i steps after the start -->
    <svelte:element this={c.tag} {...c.attrs} class="cell" class:beat={BEATS.has(i)} style="animation-delay:{i * step - period}ms" />
  {/each}
</svg>

<style>
  .logo { display: block; flex: none; }
  .cell { fill: var(--ink); stroke: var(--ink); animation: run var(--period) linear infinite; }
  /* head for one step (1/15 of the run), then fades back over two more */
  @keyframes run {
    0%, 6.6% { fill: var(--amber); stroke: var(--amber); }
    20%, 100% { fill: var(--ink); stroke: var(--ink); }
  }
  .cell:is(rect) { stroke: none; }
  @media (prefers-reduced-motion: reduce) {
    .cell { animation: none; }
    .cell.beat { fill: var(--amber); stroke: var(--amber); }
    .cell.beat:is(rect) { stroke: none; }
  }
</style>
