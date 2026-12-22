<script lang="ts">
  /** The clip grid: scene 2 plays, scene 3 is pressed, waits for the bar line and takes over. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { plays, SCENES, TRACKS } from '../beat';
  import { CLIPS, LAUNCH, sceneOn } from '../place';
  let { k, time }: { k: number; time: number } = $props();
  const on = $derived(sceneOn(k));
  const queued = $derived(k >= LAUNCH.press && k < LAUNCH.start);
  const fill = $derived(ramp(k, LAUNCH.press, LAUNCH.start));
  const blink = $derived(0.55 + 0.45 * Math.sin(time * 1.4));
</script>

{#each TRACKS as t, c}
  <text x={CLIPS.x + c * CLIPS.col + CLIPS.w / 2} y="27" text-anchor="middle" class="nm">{t.name}</text>
{/each}
{#each SCENES as _, r}
  {@const y = CLIPS.y + r * CLIPS.row}
  <rect x="4" {y} width="37" height={CLIPS.h} rx="5" class="panel" class:hot={on === r} />
  <path d="M11 {y + 18}l9 7 -9 7z" class={on === r ? 'acc' : 'ink2'} />
  <text x="31" y={y + 30} text-anchor="middle" class="num">{r + 1}</text>
  {#each TRACKS as _, c}
    {#if !plays(r, c)}
      <rect x={CLIPS.x + c * CLIPS.col} {y} width={CLIPS.w} height={CLIPS.h} rx="5" class="cell" />
      <text x={CLIPS.x + c * CLIPS.col + CLIPS.w / 2} y={y + 31} text-anchor="middle" class="plus">+</text>
    {:else if queued && r === 2}
      <rect x={CLIPS.x + c * CLIPS.col} {y} width={CLIPS.w} height={CLIPS.h} rx="5" class="wait" style:opacity={blink} />
    {/if}
  {/each}
{/each}
<!-- the bar the launch waits for -->
<text x="4" y="287" class="nm">{queued ? tl('queued: waits for the bar') : tl('playing')}</text>
<rect x="4" y="298" width="471" height="8" rx="4" class="cell" />
<rect x="4" y="298" width={471 * (queued ? fill : (time % 16) / 16)} height="8" rx="4" class="acc" />
