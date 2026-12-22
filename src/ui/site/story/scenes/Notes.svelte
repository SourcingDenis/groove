<script lang="ts">
  /** The step grid opens into the piano roll, and Develop turns the line upside down. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { MELODY, TRACKS } from '../beat';
  import { GRID, NOTES, ROLL } from '../place';
  import Chip from '../Chip.svelte';
  let { k, time }: { k: number; time: number } = $props();
  const roll = $derived(ramp(k, NOTES.open + 0.04, NOTES.opened));
  const names = ['A', 'G', 'E', 'D', 'C', 'A', 'G', 'E', 'D', 'C', 'A'];
  const playing = $derived(Math.floor(time % 16));
</script>

<Chip x={6} y={6} text={tl('Step')} tone={roll < 0.5 ? 'sel' : 'plain'} />
<Chip x={6 + 26 + tl('Step').length * 8} y={6} text={tl('Roll')} tone={roll < 0.5 ? 'plain' : 'sel'} />
<g style:opacity={ramp(k, NOTES.develop - 0.1, NOTES.develop - 0.04)}>
  <Chip x={472} y={6} end text={`${tl('Develop')} · ${tl('Invert')}`} icon="✦" tone={k > NOTES.develop ? 'on' : 'accent'} />
</g>
<g style:opacity={1 - roll}>
  {#each TRACKS as t, r}
    <text x="4" y={GRID.y + r * GRID.row + 21} class="nm">{t.name}</text>
    {#each Array(16) as _, i}
      <rect x={GRID.x + i * GRID.col} y={GRID.y + r * GRID.row} width={GRID.w} height={GRID.h} rx="4" class="cell" class:beat={i % 4 === 0} />
    {/each}
  {/each}
</g>
<g style:opacity={roll}>
  {#each names as n, r}
    <rect x={ROLL.x} y={ROLL.y + r * ROLL.row} width={16 * ROLL.col} height={ROLL.row - 1} class="cell" class:beat={n === 'A'} />
    <text x="24" y={ROLL.y + r * ROLL.row + 13} text-anchor="end" class="nm">{n}</text>
  {/each}
  {#each [4, 8, 12] as b}<line x1={ROLL.x + b * ROLL.col} x2={ROLL.x + b * ROLL.col} y1={ROLL.y} y2="312" class="line" />{/each}
  <!-- velocity, a bar under each note -->
  {#each MELODY as [s], i}
    {@const v = 22 + ((i * 11) % 4) * 9}
    <rect x={ROLL.x + s * ROLL.col + 6} y={310 - v * roll} width="12" height={v * roll} rx="2" class="vel" />
  {/each}
  <rect x={ROLL.x + playing * ROLL.col} y={ROLL.y} width="2" height="268" class="acc" />
</g>
