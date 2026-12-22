<script lang="ts">
  /** The scenes of the grid are laid out on the timeline and the song plays. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { SCENES, SECTIONS, SONG_BARS, TRACKS } from '../beat';
  import { placedAt, SONG, songHead } from '../place';
  let { k, time, front = false }: { k: number; time: number; /** the layer over the blocks */ front?: boolean } = $props();
  const head = $derived(SONG.x + songHead(time) * SONG.bar);
</script>

{#if front}
  <g style:opacity={ramp(k, 0.62, 0.7)}><rect x={head} y="24" width="2.5" height="282" class="acc" /></g>
{:else}
  {#each Array(SONG_BARS) as _, b}
    <text x={SONG.x + b * SONG.bar + 5} y="18" class="nm">{b + 1}</text>
    <line x1={SONG.x + b * SONG.bar} x2={SONG.x + b * SONG.bar} y1="6" y2="304" class="line" />
  {/each}
  {#each TRACKS as t, r}
    <text x="4" y={SONG.y + r * SONG.row + 21} class="nm">{t.name}</text>
    <rect x={SONG.x} y={SONG.y + r * SONG.row} width={SONG_BARS * SONG.bar} height={SONG.h} rx="4" class="lane" />
  {/each}
  {#each SECTIONS as [a, n], j}
    <g style:opacity={ramp(k, placedAt(j), placedAt(j) + 0.08)}>
      <rect x={SONG.x + a * SONG.bar + 1} y="28" width={n * SONG.bar - 2} height="26" rx="4" class="mark" />
      <text x={SONG.x + a * SONG.bar + 9} y="46" class="lbl">{tl(SCENES[j])}</text>
    </g>
  {/each}
{/if}
