<script lang="ts">
  /** A beat's cover (beats/cover.ts) with the playhead over its stripes. */
  import type { Beat } from '../../beats/beat';
  import { stepsOf } from '../../beats/beat';
  import { COVER_H, COVER_W, coverSvg, STRIPE_H, striped } from '../../beats/cover';

  /** `head`: the step that is heard, -1 while nothing plays */
  let { beat, head = -1 }: { beat: Beat; head?: number } = $props();
  const svg = $derived(coverSvg(beat));
  const col = $derived(COVER_W / stepsOf(beat));
  const tall = $derived(striped(beat).length * STRIPE_H);
</script>

<div class="cover">
  <!-- our own drawing out of our own catalogue: nothing in it comes from outside -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html svg}
  {#if head >= 0}
    <svg class="head" viewBox="0 0 {COVER_W} {COVER_H}" aria-hidden="true">
      <rect x={head * col} width={col} height={tall} />
      <rect x={head * col} y={COVER_H - tall} width={col} height={tall} />
    </svg>
  {/if}
</div>

<style>
  .cover { position: relative; aspect-ratio: 1200 / 630; overflow: hidden; }
  .cover :global(svg) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .head rect { fill: #fff; opacity: .5; }
</style>
