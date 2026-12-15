<script lang="ts">
  import { tl } from '../../../i18n.svelte';
  import { Clock, run, ramp } from '../clock.svelte';

  // preset → three macro knobs → a chain of effects → the mix; and a kick that pulls the bass down.
  const D = 8;
  const clock = new Clock(D, 3);
  const t = $derived(clock.t);

  // the pulse travels preset → knobs → EQ → Filter → Delay → Reverb → Mix over 6 s
  const route = $derived(ramp(t, 0.3, 6.3));
  const stops = [0, 0.14, 0.32, 0.5, 0.68, 0.86, 1];
  const near = (i: number) => Math.max(0, 1 - Math.abs(route - stops[i]) / 0.11);
  const FX = ['EQ', 'Filter', 'Delay', 'Reverb'];

  // the macro knobs sweep while the pulse is on them
  const sweep = (k: number) => -50 + 100 * (0.5 + 0.5 * Math.sin(t * 1.5 + k * 1.7));
  // the saw bends and darkens as it passes the knobs: a simple low-pass picture
  const soften = $derived(ramp(t, 1.2, 4.2));
  const wave = $derived(`M0 14 L16 -12 L16 14 L32 -12 L32 14 L48 -12 L48 14`.replace(/-12/g, String(-12 + 14 * soften)));

  // sidechain: a kick every second; the bass gain drops and swells back
  const sinceKick = $derived(t % 1);
  const duck = $derived(Math.exp(-sinceKick * 4.5));
  const gain = $derived(1 - 0.78 * duck);
</script>

<svg viewBox="0 0 400 236" role="img" aria-label={tl('A sound: preset, three knobs, a chain of effects, and a kick ducking the bass')} use:run={clock}>
  <!-- row 1: preset and macros -->
  <g transform="translate(8 14)" class:on={near(0) > 0.05}>
    <rect width="96" height="62" rx="8" class="box" />
    <text x="48" y="14" class="nm" text-anchor="middle">{tl('Preset')}</text>
    <path d={wave} transform="translate(24 38)" class="wave" />
  </g>
  <path d="M104 45 H124" class="arrow" /><path d="M120 41 L126 45 L120 49" class="arrowhead" />
  <g transform="translate(126 14)" class:on={near(1) > 0.05}>
    <rect width="266" height="62" rx="8" class="box" />
    {#each [tl('Tune'), tl('Length'), tl('Brightness')] as lab, k}
      <g transform="translate({46 + k * 88} 30)">
        <circle r="13" class="knob" /><line y2="-10" class="tick" transform="rotate({sweep(k)})" />
        <text y="30" class="nm" text-anchor="middle">{lab}</text>
      </g>
    {/each}
  </g>

  <!-- row 2: the effects chain -->
  {#each FX as f, i}
    <g transform="translate({8 + i * 88} 100)" class:on={near(2 + i) > 0.05} style="--l:{near(2 + i)}">
      <rect width="72" height="44" rx="8" class="box" />
      <text x="36" y="26" class="fx" text-anchor="middle">{tl(f)}</text>
    </g>
    <path d="M{82 + i * 88} 122 H{94 + i * 88}" class="arrow" />
  {/each}
  <g transform="translate(360 100)" class:on={near(6) > 0.05}>
    <rect width="34" height="44" rx="8" class="box" />
    <path d="M9 14 V30 M17 10 V34 M25 16 V28" class="mix" />
  </g>
  <text x="377" y="160" class="sub" text-anchor="middle">{tl('Mix')}</text>

  <!-- the travelling pulse -->
  {#if route > 0 && route < 1}
    {@const k = route}
    {@const p = k < 0.14 ? [56, 45] : k < 0.32 ? [126 + 266 * ((k - 0.14) / 0.18) * 0.9, 45] : [8 + 36 + (k - 0.32) / 0.68 * 360, 122]}
    <circle cx={p[0]} cy={p[1]} r="6" class="pulse" />
  {/if}

  <!-- row 3: sidechain -->
  <line x1="8" x2="392" y1="172" y2="172" class="rule" />
  <g transform="translate(8 184)">
    <text y="12" class="nm">Kick</text>
    {#each [0, 1, 2, 3] as k}
      <circle cx={52 + k * 30} cy="8" r="7" class="kick" style:opacity={Math.abs(Math.floor(t) % 4 - k) === 0 && sinceKick < 0.25 ? 1 : 0.28} />
    {/each}
    <path d="M176 8 H208" class="arrow" /><path d="M204 4 L210 8 L204 12" class="arrowhead" />
    <text x="222" y="12" class="nm">Bass</text>
    <rect x="262" y="1" width="122" height="14" rx="7" class="slot" />
    <rect x="262" y="1" width={122 * gain} height="14" rx="7" class="gain" />
    <text x="0" y="40" class="sub">{tl('Kick ducks the bass')}</text>
  </g>
</svg>

<style>
  svg { width: 100%; height: auto; display: block; }
  .nm { font: 600 10px var(--mono); fill: var(--text-2); letter-spacing: .06em; text-transform: uppercase; }
  .sub { font: 500 10px var(--mono); fill: var(--text-2); }
  .fx { font: 700 11px var(--mono); fill: var(--text-1); letter-spacing: .04em; }
  .box { fill: var(--surface-2); stroke: var(--divider); stroke-width: 1.5; transition: stroke .2s ease; }
  g.on .box { stroke: var(--accent); }
  .arrow { stroke: var(--text-3); stroke-width: 2; fill: none; } .arrowhead { stroke: var(--text-3); stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .wave { fill: none; stroke: var(--track-2); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
  .knob { fill: var(--surface-1); stroke: var(--track-5); stroke-width: 2; } .tick { stroke: var(--track-5); stroke-width: 2.5; stroke-linecap: round; }
  .mix { stroke: var(--track-6); stroke-width: 4; stroke-linecap: round; fill: none; }
  .pulse { fill: var(--accent); filter: drop-shadow(0 0 6px var(--accent)); }
  .rule { stroke: var(--divider); stroke-width: 1; }
  .kick { fill: var(--track-0); transition: opacity .12s ease; }
  .slot { fill: var(--surface-2); } .gain { fill: var(--track-4); }
</style>
