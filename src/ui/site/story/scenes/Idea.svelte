<script lang="ts">
  /** A take from the microphone falls apart into drum steps, then Generate offers the parts around it. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { TRACKS } from '../beat';
  import { ACCEPT, GRID, TAKE, wave } from '../place';
  import Chip from '../Chip.svelte';
  let { k, time }: { k: number; time: number } = $props();
  const take = $derived(1 - ramp(k, 0.2, 0.32));
  const grid = $derived(ramp(k, 0.26, 0.42));
  const gen = $derived(ramp(k, 0.48, 0.54));
  const used = $derived(k > ACCEPT);
</script>

<g style:opacity={take}>
  <Chip x={6} y={6} text={tl('Beatbox')} icon="●" tone="rec" />
  {#each Array(12) as _, i}
    {@const h = TAKE.amp * 0.8 * wave(i * 2 + 1, time)}
    <rect x={TAKE.x + (i * 2 + 1) * TAKE.gap} y={TAKE.y - h / 2} width="8" height={h} rx="4" class="ghost" />
  {/each}
</g>
<g style:opacity={grid}>
  {#each TRACKS as t, r}
    <text x="4" y={GRID.y + r * GRID.row + 21} class="nm">{t.name}</text>
    {#each Array(16) as _, i}
      <rect x={GRID.x + i * GRID.col} y={GRID.y + r * GRID.row} width={GRID.w} height={GRID.h} rx="4" class="cell" class:beat={i % 4 === 0} />
    {/each}
  {/each}
</g>
<g style:opacity={gen}>
  <Chip x={6} y={6} text={`${tl('Generate')} · ${tl('Nostalgic')}`} icon="✦" tone="accent" />
  <Chip x={472} y={6} end text={tl('Use')} tone={used ? 'on' : 'plain'} />
</g>
