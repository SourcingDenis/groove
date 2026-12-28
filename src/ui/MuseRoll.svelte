<script lang="ts">
  import type { GenHit } from '../lab/generate';

  /** A small picture of a phrase: time across, pitch up. */
  let { hits, bars, tall = false }: { hits: GenHit[]; bars: number; tall?: boolean } = $props();

  const steps = $derived(bars * 16);
  const all = $derived(hits.flatMap((h) => h.notes));
  const lo = $derived(Math.min(...all, 127) - 1);
  const span = $derived(Math.max(12, Math.max(...all, 0) + 1 - lo));
</script>

<svg class:tall viewBox="0 0 {steps} {span + 1}" preserveAspectRatio="none" aria-hidden="true">
  {#each Array.from({ length: bars * 4 }, (_, i) => i) as beat}
    {#if beat}<line x1={beat * 4} x2={beat * 4} y1="0" y2={span + 1} class:bar={beat % 4 === 0} />{/if}
  {/each}
  {#each hits as h}
    {#each h.notes as n}
      <rect x={h.step + 0.1} y={span - (n - lo)} width={Math.max(0.6, h.len - 0.2)} height="1" opacity={0.45 + 0.55 * h.vel} />
    {/each}
  {/each}
</svg>

<style>
  svg { display: block; width: 100%; height: 44px; background: var(--well); border-radius: var(--r-ctl); }
  svg.tall { height: 120px; }
  line { stroke: var(--surface-3); stroke-width: 1; vector-effect: non-scaling-stroke; }
  line.bar { stroke: var(--border); }
  rect { fill: var(--c, var(--text-1)); }
</style>
