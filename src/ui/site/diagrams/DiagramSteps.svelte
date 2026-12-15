<script lang="ts">
  import { tl } from '../../../i18n.svelte';
  import { Clock, run, ramp, bump } from '../clock.svelte';

  // 1) taps place kicks one by one, 2) the playhead runs over them, 3) holding a step opens its properties.
  const D = 12;
  const clock = new Clock(D, 9.6);
  const t = $derived(clock.t);
  const X0 = 46, CW = 16, CG = 3.2, Y = 34;
  const cx = (i: number) => X0 + i * (CW + CG);
  const KICK = [0, 4, 8, 12];
  const TAP = [0.9, 1.7, 2.5, 3.3];
  const HAT = [2, 6, 10, 14];
  const HEAD0 = 4.4, STEP = 0.22;

  const on = (k: number) => t >= TAP[k] && t < 11.6;
  const head = $derived(t >= HEAD0 && t < HEAD0 + 16 * STEP ? Math.floor((t - HEAD0) / STEP) : -1);
  // the finger goes to the next step to tap, and leaves after the last
  const target = $derived(t < 0.4 ? 0 : Math.min(3, Math.floor((t - 0.5) / 0.8)));
  const fingerOn = $derived(t > 0.3 && t < 3.8);
  const holdOn = $derived(t >= 8.4 && t < 11.4);
  const popA = $derived(ramp(t, 8.4, 8.8) * (1 - ramp(t, 11.0, 11.4)));
  const vals = $derived([0.55 + 0.35 * Math.sin((t - 8.8) * 1.4), 0.35 + 0.5 * ramp(t, 9.2, 10.6), 0.25 + 0.5 * ramp(t, 9.8, 10.8)]);
</script>

<svg viewBox="0 0 360 214" role="img" aria-label={tl('Tap steps to place hits, hold a step to edit it')} use:run={clock}>
  <text x="6" y="{Y + 22}" class="nm">Kick</text>
  <text x="6" y="{Y + 22 + 44}" class="nm">Hat</text>
  {#each Array(16) as _, i}
    <rect x={cx(i)} y={Y} width={CW} height="32" rx="3" class="cell" class:beat={i % 4 === 0} />
    <rect x={cx(i)} y={Y + 44} width={CW} height="32" rx="3" class="cell" class:beat={i % 4 === 0} />
  {/each}
  {#each KICK as s, k}
    <rect x={cx(s)} y={Y} width={CW} height="32" rx="3" class="hit k" style:opacity={on(k) ? 1 : 0} style:transform={on(k) ? 'none' : 'scale(.6)'} />
    {#if t >= TAP[k] && t < TAP[k] + 0.45}
      <circle cx={cx(s) + CW / 2} cy={Y + 16} r={6 + 16 * ((t - TAP[k]) / 0.45)} class="ripple" style:opacity={1 - (t - TAP[k]) / 0.45} />
    {/if}
  {/each}
  {#each HAT as s}<rect x={cx(s)} y={Y + 44} width={CW} height="32" rx="3" class="hit h" />{/each}

  {#if head >= 0}
    <rect x={cx(head) - 1} y={Y - 5} width={CW + 2} height="92" rx="4" class="head" />
    {#each KICK as s}{#if s === head}<rect x={cx(s)} y={Y} width={CW} height="32" rx="3" class="flash" />{/if}{/each}
  {/if}

  <!-- the finger -->
  <g class="finger" style="transform: translate({cx(KICK[target]) + CW / 2}px, {Y + 22}px); opacity:{fingerOn ? 1 : 0}">
    <circle r="9" class="fing" /><circle r="3.5" class="fdot" />
  </g>

  <!-- hold a step: its properties -->
  {#if popA > 0.01}
    <rect x={cx(8) - 1.5} y={Y - 1.5} width={CW + 3} height="35" rx="4" class="sel" style:opacity={popA} />
    <g style:opacity={popA} transform="translate(0 {(1 - popA) * 8})">
      <line x1={cx(8) + CW / 2} x2={cx(8) + CW / 2} y1={Y + 78} y2="102" class="stem" />
      <rect x="78" y="104" width="204" height="98" rx="8" class="card" />
      <text x="92" y="124" class="ttl">{tl('Hold a step')}</text>
      {#each [tl('Velocity'), tl('Chance'), tl('Ratchet')] as lab, j}
        <text x="92" y={146 + j * 20} class="nm">{lab}</text>
        <rect x="160" y={138 + j * 20} width="108" height="8" rx="4" class="slot" />
        <rect x="160" y={138 + j * 20} width={108 * vals[j]} height="8" rx="4" class="val" />
      {/each}
    </g>
  {/if}
  {#if !holdOn && t >= 0 && t < 4}<text x="6" y="14" class="sub">{tl('Tap to place')}</text>{/if}
</svg>

<style>
  svg { width: 100%; height: auto; display: block; }
  .nm { font: 600 10px var(--mono); fill: var(--text-2); letter-spacing: .06em; text-transform: uppercase; }
  .sub { font: 500 10px var(--mono); fill: var(--text-2); }
  .ttl { font: 700 11px var(--mono); fill: var(--text-1); }
  .cell { fill: var(--surface-2); } .cell.beat { fill: color-mix(in srgb, var(--text-3) 30%, var(--surface-2)); }
  .hit { transform-box: fill-box; transform-origin: center; transition: opacity .15s ease, transform .2s cubic-bezier(.3, 1.6, .5, 1); }
  .hit.k { fill: var(--track-0); } .hit.h { fill: var(--track-2); }
  .ripple { fill: none; stroke: var(--track-0); stroke-width: 2; }
  .head { fill: color-mix(in srgb, var(--accent) 22%, transparent); stroke: var(--accent); stroke-width: 1.5; }
  .flash { fill: #fff; opacity: .55; }
  .finger { transition: transform .35s cubic-bezier(.3, .7, .3, 1), opacity .25s ease; }
  .fing { fill: color-mix(in srgb, var(--accent) 40%, transparent); stroke: var(--accent); stroke-width: 2; } .fdot { fill: var(--accent); }
  .sel { fill: none; stroke: var(--accent); stroke-width: 2; }
  .stem { stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 3 3; }
  .card { fill: var(--surface-1); stroke: var(--accent); stroke-width: 1.5; }
  .slot { fill: var(--surface-2); } .val { fill: var(--accent); }
</style>
