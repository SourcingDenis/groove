<script lang="ts">
  import { tl } from '../../../i18n.svelte';
  import { Clock, run, ramp } from '../clock.svelte';

  const D = 7;
  const clock = new Clock(D, 4.6);
  const t = $derived(clock.t);
  const X = [64, 192, 320, 448, 576];
  const names = $derived([tl('Clip'), tl('Sound'), tl('Effects'), tl('Mixer'), tl('Output')]);
  const subs = $derived([tl('Steps and clips'), tl('Synth or sample'), tl('EQ, delay, reverb'), tl('Level and sends'), tl('Speakers or WAV')]);
  // the pulse crosses the five stages in 5.4 s and rests on the last one
  const px = $derived(X[0] + ramp(t, 0.4, 5.8) * (X[4] - X[0]));
  const lit = (i: number) => Math.max(0, 1 - Math.abs(px - X[i]) / 44);
  const spin = $derived(t * 120);
</script>

<svg viewBox="0 0 640 140" role="img" aria-label={tl('The path of the sound: clip, sound, effects, mixer, output')} use:run={clock}>
  <line x1={X[0]} x2={X[4]} y1="56" y2="56" class="wire" />
  <line x1={X[0]} x2={px} y1="56" y2="56" class="wire hot" />
  {#each X as x, i}
    <g transform="translate({x} 56)" class:on={lit(i) > 0.05} style="--l:{lit(i)}">
      <rect x="-34" y="-30" width="68" height="60" rx="8" class="box" />
      {#if i === 0}
        {#each [0, 1, 2, 3] as c}{#each [0, 1] as r}<rect x={-21 + c * 11} y={-12 + r * 14} width="9" height="11" rx="2" class="cell" class:hit={(c + r * 2) % 3 === 0} />{/each}{/each}
      {:else if i === 1}
        <path d="M-22 8 L-11 -12 L-11 8 L0 -12 L0 8 L11 -12 L11 8 L22 -12" class="wave" />
      {:else if i === 2}
        {#each [-18, 0, 18] as k, j}
          <g transform="translate({k} 0)"><circle r="7" class="knob" /><line x1="0" y1="0" x2="0" y2="-6" class="tick" transform="rotate({-40 + ((spin + j * 90) % 280) })" /></g>
        {/each}
      {:else if i === 3}
        {#each [-14, 0, 14] as k, j}
          <line x1={k} x2={k} y1="-18" y2="18" class="slot" /><rect x={k - 5} y={-8 + Math.sin(t * 1.6 + j * 2) * 9} width="10" height="7" rx="2" class="cap" />
        {/each}
      {:else}
        <path d="M-16 -6 L-8 -6 L2 -15 L2 15 L-8 6 L-16 6 Z" class="spk" />
        <path d="M8 -8 Q14 0 8 8 M13 -13 Q23 0 13 13" class="arc" style="opacity:{0.35 + 0.65 * lit(4)}" />
      {/if}
    </g>
    <text x={x} y="112" class="nm" text-anchor="middle">{names[i]}</text>
    <text x={x} y="127" class="sub" text-anchor="middle">{subs[i]}</text>
  {/each}
  <circle cx={px} cy="56" r="6" class="pulse" />
</svg>

<style>
  svg { width: 100%; height: auto; display: block; }
  .wire { stroke: var(--divider); stroke-width: 2; }
  .wire.hot { stroke: var(--accent); }
  .box { fill: var(--surface-2); stroke: var(--divider); stroke-width: 1.5; }
  g.on .box { stroke: var(--accent); fill: color-mix(in srgb, var(--accent) calc(var(--l) * 16%), var(--surface-2)); }
  .cell { fill: var(--surface-1); } .cell.hit { fill: var(--track-0); }
  .wave { fill: none; stroke: var(--track-2); stroke-width: 2.5; stroke-linejoin: round; }
  .knob { fill: var(--surface-1); stroke: var(--track-5); stroke-width: 2; } .tick { stroke: var(--track-5); stroke-width: 2.5; stroke-linecap: round; }
  .slot { stroke: var(--surface-1); stroke-width: 4; stroke-linecap: round; } .cap { fill: var(--track-6); }
  .spk { fill: var(--text-2); } .arc { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; }
  .pulse { fill: var(--accent); filter: drop-shadow(0 0 6px var(--accent)); }
  .nm { font: 700 12px var(--mono); fill: var(--text-1); letter-spacing: .04em; }
  .sub { font: 500 9.5px var(--mono); fill: var(--text-3); }
</style>
