<script lang="ts">
  /** The picture of a project: its own beat (src/cover.ts). Decoration: the name beside it says what it is. */
  import type { Mark } from '../cover';
  import { trackColor } from './color';
  let { marks }: { marks: Mark[] } = $props();
</script>

<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  {#each [25, 50, 75] as x}<line x1={x} x2={x} y1="0" y2="100" />{/each}
  {#each marks as m}<rect x={m.x * 100} y={m.y * 100} width={Math.max(0.8, m.w * 100 - 0.6)} height={m.h * 100} style:fill={trackColor({ color: m.c })} />{/each}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  line { stroke: var(--divider); stroke-width: 1; vector-effect: non-scaling-stroke; }
</style>
