<script lang="ts">
  import { tl } from '../../../i18n.svelte';
  import { Clock, run, ramp } from '../clock.svelte';

  // scenes are rows of clips; they are placed on the timeline one after another, the song plays, and it exports.
  const D = 13;
  const clock = new Clock(D, 9.5);
  const t = $derived(clock.t);
  const TX = 128, TW = 262, LY = 38, LH = 26, LG = 8, BARS = 8;
  const bx = (bar: number) => TX + (TW * bar) / BARS;
  // [scene, lanes it uses, first bar, bars, placed at]
  const BLOCKS: { s: number; lanes: number[]; a: number; n: number; at: number }[] = [
    { s: 0, lanes: [0, 1, 2], a: 0, n: 2, at: 1.0 },
    { s: 1, lanes: [0, 1, 2, 3], a: 2, n: 3, at: 2.6 },
    { s: 2, lanes: [0, 3], a: 5, n: 3, at: 4.2 },
  ];
  const COLORS = [0, 1, 2, 4];
  const placing = $derived(BLOCKS.findIndex((b) => t >= b.at && t < b.at + 0.9));
  const head = $derived(ramp(t, 6.0, 10.4));
  const playing = $derived(t >= 6.0 && t < 10.5);
  const exportA = $derived(ramp(t, 10.8, 11.4) * (1 - ramp(t, 12.6, 13)));
  const sceneOn = (s: number) => placing === s || (playing && BLOCKS[s].a <= head * BARS && head * BARS < BLOCKS[s].a + BLOCKS[s].n);
</script>

<svg viewBox="0 0 400 236" role="img" aria-label={tl('Scenes are placed on the timeline, the song plays, then it is exported')} use:run={clock}>
  <text x="8" y="22" class="nm">{tl('Scene')}</text>
  <text x={TX} y="22" class="nm">{tl('Song')}</text>
  {#each BLOCKS as b}
    <g transform="translate(8 {LY + b.s * 54})" class:on={sceneOn(b.s)}>
      <rect width="92" height="46" rx="7" class="box" />
      <text x="8" y="14" class="num">{b.s + 1}</text>
      {#each COLORS as c, i}
        <rect x={20 + i * 17} y="8" width="14" height="30" rx="3" class="mini" style="--c:var(--track-{c})" style:opacity={b.lanes.includes(i) ? 1 : 0.15} />
      {/each}
    </g>
  {/each}

  <!-- timeline -->
  {#each Array(BARS + 1) as _, k}<line x1={bx(k)} x2={bx(k)} y1={LY - 8} y2={LY + 4 * (LH + LG) - LG + 4} class="bar" />{/each}
  {#each COLORS as _, i}<rect x={TX} y={LY + i * (LH + LG)} width={TW} height={LH} rx="4" class="lane" />{/each}
  {#each BLOCKS as b}
    {#each b.lanes as l}
      {@const k = ramp(t, b.at, b.at + 0.5)}
      <rect x={bx(b.a) + 1} y={LY + l * (LH + LG)} width={(bx(b.a + b.n) - bx(b.a) - 2) * k} height={LH} rx="4" class="blk" style="--c:var(--track-{COLORS[l]})" style:opacity={t >= b.at && (t < 12.9) ? 1 : 0} />
    {/each}
  {/each}
  {#if placing >= 0}
    {@const b = BLOCKS[placing]}
    <path d="M100 {LY + b.s * 54 + 23} C 112 {LY + b.s * 54 + 23}, 114 {LY + 4}, {bx(b.a) + 6} {LY + 4}" class="link" />
  {/if}
  {#if playing}
    <line x1={TX + TW * head} x2={TX + TW * head} y1={LY - 8} y2={LY + 4 * (LH + LG)} class="head" />
  {/if}

  <!-- export -->
  <g style:opacity={exportA} transform="translate({TX + TW - 138} {LY + 4 * (LH + LG) + 12})">
    <path d="M0 14 H40" class="arrow" /><path d="M34 9 L41 14 L34 19" class="arrowhead" />
    <path d="M52 0 H82 L96 14 V40 H52 Z" class="file" /><path d="M82 0 V14 H96" class="fold" />
    <text x="74" y="31" class="wav" text-anchor="middle">WAV</text>
    <text x="120" y="22" class="sub">{tl('Export')}</text>
  </g>
</svg>

<style>
  svg { width: 100%; height: auto; display: block; }
  .nm { font: 600 10px var(--mono); fill: var(--text-2); letter-spacing: .06em; text-transform: uppercase; }
  .num { font: 700 11px var(--mono); fill: var(--text-2); }
  .sub { font: 600 11px var(--mono); fill: var(--text-2); }
  .box { fill: var(--surface-2); stroke: var(--divider); stroke-width: 1.5; transition: stroke .2s ease, fill .2s ease; }
  g.on .box { stroke: var(--accent); fill: color-mix(in srgb, var(--accent) 14%, var(--surface-2)); }
  .mini { fill: var(--c); transition: opacity .2s ease; }
  .bar { stroke: var(--divider); stroke-width: 1; }
  .lane { fill: var(--surface-2); opacity: .55; }
  .blk { fill: var(--c); }
  .link { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 4 4; }
  .head { stroke: var(--accent); stroke-width: 2.5; filter: drop-shadow(0 0 4px var(--accent)); }
  .arrow { stroke: var(--text-3); stroke-width: 2; fill: none; } .arrowhead { stroke: var(--text-3); stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .file { fill: var(--surface-1); stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; } .fold { fill: none; stroke: var(--accent); stroke-width: 2; }
  .wav { font: 700 12px var(--mono); fill: var(--accent); }
</style>
