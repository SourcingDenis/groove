<script lang="ts">
  /** Knobs turn, a chain of effects is built, and Evolve breeds from the tiles that were liked. */
  import { tl } from '../../../../i18n.svelte';
  import { ramp } from '../../clock.svelte';
  import { ease, TILES } from '../place';
  let { k, front = false }: { k: number; time: number; /** the layer over the blocks */ front?: boolean } = $props();
  const KNOBS: [string, number, number][] = [['Tune', 0.5, 0.62], ['Length', 0.3, 0.7], ['Brightness', 0.15, 0.9], ['Reverb', 0.1, 0.55]];
  const CHAIN = ['EQ', 'Filter', 'Delay', 'Reverb'];
  const LIKED = [[1, 0.56], [6, 0.66]];
  const point = (f: number, r: number) => { const a = ((-225 + 270 * f) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
  function arc(f: number) {
    const [x0, y0] = point(0, 22);
    const [x1, y1] = point(f, 22);
    return `M${x0} ${y0}A22 22 0 ${f * 270 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  }
</script>

{#if front}
  {#each LIKED as [i, at]}
    {@const s = ramp(k, at, at + 0.06)}
    <g transform="translate({TILES.x + (i % 4) * TILES.col + TILES.w / 2} {TILES.y + Math.floor(i / 4) * TILES.row + TILES.h / 2}) scale({s * 1.15})">
      <path d="M0 12C-6 7-13 2-13-5a7 7 0 0 1 13-4 7 7 0 0 1 13 4c0 7-7 12-13 17z" class="heart" />
    </g>
  {/each}
{:else}
  {#each KNOBS as [name, from, to], i}
    {@const v = from + (to - from) * ease(ramp(k, 0.02 + i * 0.06, 0.34 + i * 0.06))}
    {@const [px, py] = point(v, 13)}
    <g transform="translate({62 + i * 118} 38)">
      <path d={arc(1)} class="dial" />
      <path d={arc(v)} class="turn" />
      <line x1="0" y1="0" x2={px} y2={py} class="needle" />
      <text y="42" text-anchor="middle" class="nm">{tl(name)}</text>
    </g>
  {/each}

  {#each CHAIN as d, i}
    {@const on = ramp(k, 0.2 + i * 0.09, 0.3 + i * 0.09)}
    <g style:opacity={0.25 + 0.75 * on} transform="translate({10 + i * 118} {112 + (1 - on) * 10})">
      <rect width="100" height="44" rx="6" class="panel" class:hot={on >= 1} />
      <circle cx="14" cy="22" r="4" class={on >= 1 ? 'acc' : 'ink2'} />
      <text x="26" y="27" class="lbl">{tl(d)}</text>
      {#if i < CHAIN.length - 1}<path d="M103 22h11" class="wire" />{/if}
    </g>
  {/each}

  <text x={TILES.x} y="192" class="nm">{tl('Evolve')}</text>
  <text x="256" y="192" class="nm">{tl('Brightness')}</text>
{/if}
