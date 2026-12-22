<script lang="ts">
  /** The song is rendered, split into stems, and packed into a link. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { TRACKS } from '../beat';
  import { ease, FILE, STEMS } from '../place';
  let { k }: { k: number; time: number } = $props();
  const CARDS = $derived([
    { t: 'WAV', d: tl('the whole song'), at: 0.06 },
    { t: 'ZIP', d: tl('a file per track'), at: STEMS.at + 0.06 },
    { t: '#beat=…', d: tl('the beat in a link'), at: 0.56 },
  ]);
  const stems = $derived(ramp(k, STEMS.at + 0.1, STEMS.at + 0.2));
</script>

<rect x={FILE.x - 8} y="10" width={FILE.w + 6} height="302" rx="8" class="panel" />
<text x={FILE.x + 6} y="32" class="nm">{stems > 0.5 ? 'my-beat-stems.zip' : 'my-beat.wav'}</text>
<g style:opacity={stems}>
  {#each TRACKS as t, r}<text x={FILE.x + 6} y={STEMS.y + r * STEMS.row + 22} class="nm">{t.name}</text>{/each}
</g>
{#each CARDS as c, i}
  {@const on = ease(ramp(k, c.at, c.at + 0.12))}
  <g transform="translate({318 + (1 - on) * 30} {10 + i * 104})" style:opacity={on}>
    <rect width="156" height="94" rx="8" class="panel hot" />
    <text x="16" y="42" class="big">{c.t}</text>
    <text x="16" y="68" class="nm">{c.d}</text>
  </g>
{/each}
