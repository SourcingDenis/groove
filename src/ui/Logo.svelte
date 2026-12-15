<script lang="ts">
  /**
   * The Groove mark, live: one amber step runs along the whole G like a sequencer's playhead.
   * - no `at`: it runs by itself (the site), `ms` per step, with a short fading trail;
   * - `at` = the transport's step since Play (the app): one lap of the letter per bar, one cell per 16th,
   *   the four beat cells glow and flash as the head lands on them, and the mark kicks on every beat;
   *   step 16 of the bar is a breath before the head starts again on the downbeat; stopped (-1): still.
   * With reduced motion it stands still, the beats lit.
   */
  import { BEATS, CELLS, LOGO_AMBER, LOGO_BG, LOGO_INK, barStep, cellColour } from './logo';

  interface Props {
    size?: number;
    /** milliseconds per step when running by itself: 130 ≈ 16ths at 115 BPM */
    ms?: number;
    /** the transport's 16th since Play, -1 when stopped; leave out to run free */
    at?: number;
    label?: string;
  }
  let { size = 32, ms = 130, at, label }: Props = $props();

  const n = CELLS.length;
  const period = $derived(n * ms);
  const driven = $derived(at !== undefined);

  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // where the head is in the bar: cells 0–14, 15 = between laps
  const s = $derived(driven && !reduce && (at ?? -1) >= 0 ? barStep(at as number) : -1);

  const fill = (i: number) => cellColour(i, s);

  // the kick: a short scale pulse on each beat, a bigger one on the downbeat
  let svg: SVGSVGElement | undefined = $state();
  $effect(() => {
    if (s < 0 || s % 4 !== 0 || !svg?.animate) return;
    const k = s === 0 ? 1.12 : 1.06;
    svg.animate([{ transform: `scale(${k})` }, { transform: 'scale(1)' }], { duration: 160, easing: 'cubic-bezier(.2,.7,.3,1)' });
  });
</script>

<svg
  bind:this={svg}
  class="logo"
  class:free={!driven}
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
    {#if driven}
      <svelte:element this={c.tag} {...c.attrs} fill={fill(i)} stroke={c.tag === 'path' ? fill(i) : undefined} />
    {:else}
      <!-- a negative delay puts step i at the head of the run i steps after the start -->
      <svelte:element this={c.tag} {...c.attrs} class="cell" class:beat={BEATS.has(i)} style="animation-delay:{i * ms - period}ms" />
    {/if}
  {/each}
</svg>

<style>
  .logo { display: block; flex: none; transform-origin: 50% 50%; }
  .free .cell { fill: var(--ink); stroke: var(--ink); animation: run var(--period) linear infinite; }
  /* head for one step (1/15 of the run), then fades back over two more */
  @keyframes run {
    0%, 6.6% { fill: var(--amber); stroke: var(--amber); }
    20%, 100% { fill: var(--ink); stroke: var(--ink); }
  }
  .free .cell:is(rect) { stroke: none; }
  @media (prefers-reduced-motion: reduce) {
    .free .cell { animation: none; }
    .free .cell.beat { fill: var(--amber); stroke: var(--amber); }
    .free .cell.beat:is(rect) { stroke: none; }
  }
</style>
