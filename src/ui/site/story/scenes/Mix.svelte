<script lang="ts">
  /** Faders find their level, sends open, and the kick ducks the bass and the chords. */
  import { tl } from '../../../../i18n.svelte';
  import { TRACKS } from '../beat';
  import { faderAt, pump, STRIP } from '../place';
  let { k, time, front = false }: { k: number; time: number; /** the layer over the blocks */ front?: boolean } = $props();
  const strips = [...TRACKS.map((t) => t.name), 'Master'];
  const y = (v: number) => STRIP.bottom - (STRIP.bottom - STRIP.top) * v;
  const out = $derived(0.62 + 0.14 * pump(time));
</script>

{#if front}
  <g>
    {#each strips as _, t}
      <rect x={STRIP.x + t * STRIP.col + STRIP.w / 2 - 15} y={y(faderAt(t, k)) - 6} width="30" height="12" rx="3" class="cap" />
    {/each}
  </g>
{:else}
  {#each strips as name, t}
    {@const x = STRIP.x + t * STRIP.col}
    <rect {x} y="2" width={STRIP.w} height="222" rx="5" class="panel" />
    <text x={x + STRIP.w / 2} y="19" text-anchor="middle" class="nm">{name}</text>
    <rect x={x + STRIP.w / 2 - 9} y={STRIP.top} width="18" height={STRIP.bottom - STRIP.top} rx="3" class="rail" />
    <line x1={x + 8} x2={x + STRIP.w - 8} y1={y(0.75)} y2={y(0.75)} class="line" />
  {/each}
  <rect x={STRIP.x + 6 * STRIP.col + STRIP.w / 2 - 9} y={y(out)} width="18" height={STRIP.bottom - y(out)} rx="3" class="acc" />
  {#each ['Delay', 'Reverb', 'Duck'] as s, i}
    <text x="4" y={STRIP.send + i * STRIP.sendRow + 9} class="nm">{tl(s)}</text>
    {#each TRACKS as _, t}
      <rect x={STRIP.x + t * STRIP.col} y={STRIP.send + i * STRIP.sendRow} width={STRIP.w} height="8" rx="4" class="rail" />
    {/each}
  {/each}
{/if}
