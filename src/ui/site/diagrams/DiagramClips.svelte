<script lang="ts">
  import { tl } from '../../../i18n.svelte';
  import { Clock, run, ramp } from '../clock.svelte';

  // Session in miniature: a scene button is pressed, its clips wait for the next bar line, then take over from the row above.
  const D = 9;
  const clock = new Clock(D, 4.5);
  const t = $derived(clock.t);
  const COLS = [{ n: 'Kick', c: 0 }, { n: 'Snare', c: 1 }, { n: 'Hat', c: 2 }, { n: 'Bass', c: 4 }];
  const X0 = 64, W = 62, G = 8, Y0 = 34, H = 36;
  const PRESS = 1.4, SWITCH = 4.4, BACK = 8.2;

  const queued = $derived(t >= PRESS && t < SWITCH);
  const row2Playing = $derived(t >= SWITCH && t < BACK);
  const row1Playing = $derived(!row2Playing);
  const fill = $derived(ramp(t, PRESS, SWITCH));
  const blink = $derived(0.5 + 0.5 * Math.sin(t * 9));
  const pressed = $derived(t >= PRESS && t < PRESS + 0.35);
  const state = (row: number) => (row === 0 ? (row1Playing ? 'play' : 'idle') : row === 1 ? (row2Playing ? 'play' : queued ? 'queued' : 'idle') : 'idle');
</script>

<svg viewBox="0 0 360 214" role="img" aria-label={tl('A scene button launches a row of clips on the next bar')} use:run={clock}>
  {#each COLS as c, i}
    <text x={X0 + i * (W + G) + W / 2} y="24" class="nm" text-anchor="middle">{c.n}</text>
  {/each}
  {#each [0, 1, 2] as r}
    <g transform="translate(6 {Y0 + r * (H + G)})" class:pressed={r === 1 && pressed}>
      <rect width="46" height={H} rx="6" class="scene" class:hot={r === 1 && (queued || row2Playing) || r === 0 && row1Playing} />
      <path d="M14 10 L14 26 L28 18 Z" class="tri" />
      <text x="36" y="23" class="num" text-anchor="middle">{r + 1}</text>
    </g>
    {#each COLS as c, i}
      {@const s = state(r)}
      {@const x = X0 + i * (W + G)}
      {@const y = Y0 + r * (H + G)}
      <g class="clip {s}" style="--c:var(--track-{c.c})">
        <rect {x} {y} width={W} height={H} rx="6" class="body" style:opacity={s === 'queued' ? 0.35 + 0.4 * blink : 1} />
        {#if s === 'queued'}<rect x={x} y={y} width={W} height={H} rx="6" class="ring" style:opacity={0.4 + 0.6 * blink} />{/if}
        {#if s === 'play'}
          <path d="M{x + 9} {y + 10} L{x + 9} {y + 26} L{x + 22} {y + 18} Z" class="play" />
          <rect x={x + 6} y={y + H - 7} width={(W - 12) * (((t * 0.55 + i * 0.13) % 1))} height="3" rx="1.5" class="prog" />
        {/if}
      </g>
    {/each}
  {/each}

  <!-- the bar: the clips start when it is full -->
  <g transform="translate(0 176)">
    <text x="6" y="12" class="sub">{queued ? tl('queued: waits for the bar') : row2Playing ? tl('playing') : tl('next bar')}</text>
    <rect x="6" y="20" width="346" height="8" rx="4" class="track" />
    <rect x="6" y="20" width={346 * fill} height="8" rx="4" class="fillbar" />
    {#each [1, 2, 3] as k}<line x1={6 + 346 * k / 4} x2={6 + 346 * k / 4} y1="18" y2="30" class="beat" />{/each}
  </g>
</svg>

<style>
  svg { width: 100%; height: auto; display: block; }
  .nm { font: 600 10px var(--mono); fill: var(--text-2); letter-spacing: .06em; text-transform: uppercase; }
  .num { font: 700 12px var(--mono); fill: var(--text-2); }
  .scene { fill: var(--surface-2); stroke: var(--divider); stroke-width: 1.5; transition: fill .25s ease, stroke .25s ease; }
  .scene.hot { stroke: var(--accent); }
  .tri { fill: var(--text-3); }
  g.pressed { transform-box: fill-box; }
  g.pressed .scene { fill: color-mix(in srgb, var(--accent) 35%, var(--surface-2)); }
  .body { fill: var(--surface-2); transition: fill .2s ease; }
  .clip.play .body { fill: var(--c); }
  .clip.queued .body { fill: var(--c); }
  .ring { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 5 4; }
  .play { fill: rgba(0, 0, 0, .55); }
  .prog { fill: rgba(0, 0, 0, .4); }
  .sub { font: 500 10px var(--mono); fill: var(--text-2); }
  .track { fill: var(--surface-2); }
  .fillbar { fill: var(--accent); }
  .beat { stroke: var(--surface-0); stroke-width: 2; }
</style>
