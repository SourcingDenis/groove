<script lang="ts">
  /** Pads under one hand, the XY pad under the other; Capture keeps what was just played. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { TRACKS } from '../beat';
  import { CAPTURE, finger, PADS, pump, XY } from '../place';
  import Chip from '../Chip.svelte';
  let { k, time, front = false }: { k: number; time: number; /** the layer over the blocks */ front?: boolean } = $props();
  const f = $derived(finger(k, time));
  const got = $derived(ramp(k, CAPTURE.at - 0.06, CAPTURE.at));
</script>

{#if front}
  <g>
    {#each TRACKS as t, i}
      <text x={PADS.x + (i % 3) * PADS.step + PADS.size / 2} y={PADS.y + Math.floor(i / 3) * PADS.step + 40} text-anchor="middle" class="padname">{t.name}</text>
    {/each}
  </g>
{:else}
  <Chip x={8} y={6} text={tl('Record notes')} icon="●" tone="rec" />
  <Chip x={XY.x} y={6} text={tl('Filter')} tone="sel" />
  <rect x={XY.x} y={XY.y} width={XY.w} height={XY.h} rx="8" class="canvas" />
  <!-- the visuals: rings that open on the kick -->
  {#each [0, 1, 2, 3] as r}
    <circle cx={f.x} cy={f.y} r={Math.min(16 + r * 13 + 7 * pump(time), 44 + r * 3)} class="ring" style:opacity={0.55 - r * 0.12} />
  {/each}
  <line x1={XY.x} x2={XY.x + XY.w} y1={f.y} y2={f.y} class="line" />
  <line x1={f.x} x2={f.x} y1={XY.y} y2={XY.y + XY.h} class="line" />
  <circle cx={f.x} cy={f.y} r="9" class="acc" />
  <rect x={PADS.x} y="196" width="104" height="44" rx="8" class="panel" />
  <text x={PADS.x + 52} y="223" text-anchor="middle" class="lbl">FILL</text>
  <rect x={PADS.x + 114} y="196" width="107" height="44" rx="8" class="panel" />
  <text x={PADS.x + 167} y="223" text-anchor="middle" class="lbl">1/16</text>
  <rect x={CAPTURE.x} y={CAPTURE.y} width={CAPTURE.w} height={CAPTURE.h} rx="8" class="slot" class:hot={got >= 1} />
  <text x={CAPTURE.x + 14} y={CAPTURE.y + 32} class="lbl" class:lit={got >= 1}>{tl('Capture')}</text>
{/if}
