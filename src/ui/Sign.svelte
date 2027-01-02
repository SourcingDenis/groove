<script lang="ts">
  /**
   * A sign: what Groove is doing now, drawn and moving (sign.ts says which is for what). Decorative: words always stand beside it.
   * With `at` it shows the real thing (the part rendered, the click heard, the voice); without, it just runs.
   * With reduced motion it stands still, and only what `at` tells still changes.
   */
  import { reels, swing, type SignName } from './sign';

  interface Props {
    name: SignName;
    at?: number;
    /** height in px; it is a third wider */
    size?: number;
    /** seconds between two clicks (metronome) */
    beat?: number;
    /** one colour: on a lit key amber would not be seen */
    plain?: boolean;
  }
  let { name, at, size = 28, beat = 0.5, plain = false }: Props = $props();
  const packs = $derived(name === 'tape' ? reels(at) : []);
</script>

<svg class="sign" class:plain class:free={at === undefined} viewBox="0 0 48 36" width={(size * 4) / 3} height={size} aria-hidden="true" focusable="false" data-sign={name} style:--k={size / 36}>
  {#if name === 'tape'}
    <rect x="2" y="3" width="44" height="30" rx="5" />
    <path d="M13 33l2.5-5h17l2.5 5" />
    {#each packs as p, i}
      <circle class="pack" class:hot={i === 1} cx={i ? 33 : 15} cy="15.5" r={p.r} style:stroke-width={p.w} />
      <path class="hub" style:transform-origin="{i ? 33 : 15}px 15.5px" d="M{i ? 33 : 15} 15.5v-3M{i ? 33 : 15} 15.5l2.6 1.5M{i ? 33 : 15} 15.5l-2.6 1.5" />
    {/each}
  {:else if name === 'metronome'}
    <path d="M14 33L20 4h8l6 29z" />
    <path d="M16 26h16" />
    <g class="arm" style:--to="{swing(at ?? 1)}deg" style:--beat="{beat}s">
      <path d="M24 28V3" />
      <circle class="dot" cx="24" cy="10" r="4" />
    </g>
  {:else if name === 'mic'}
    <rect x="17" y="2" width="14" height="21" rx="7" />
    <path class="voice" pathLength="1" d="M24 16.5V8.5" style:stroke-dashoffset={at === undefined ? undefined : 1 - at} />
    <path d="M12 15a12 12 0 0 0 24 0M24 27v6M17 33.5h14" />
  {:else if name === 'faders'}
    {#each [9, 24, 39] as x, i}
      <path class="dim" d="M{x} 3v30" />
      <rect class="cap c{i}" class:hot={i === 1} x={x - 6} y="14.5" width="12" height="7" rx="2.5" />
    {/each}
  {:else if name === 'radio'}
    <path d="M24 18l-7 15M24 18l7 15M20 26.5h8" />
    <circle class="dot" cx="24" cy="13" r="3.5" />
    <path class="ring r0" d="M30 7a8.5 8.5 0 0 1 0 12M18 7a8.5 8.5 0 0 0 0 12" />
    <path class="ring r1" d="M35 2.5a15 15 0 0 1 0 21M13 2.5a15 15 0 0 0 0 21" />
    <path class="ring r2" d="M40-1a21 21 0 0 1 0 28M8-1a21 21 0 0 0 0 28" />
  {:else if name === 'record'}
    <circle cx="19" cy="18" r="15.5" />
    <path class="shine" d="M19 8a10 10 0 0 1 10 10M19 28a10 10 0 0 1-10-10" />
    <circle class="dot" cx="19" cy="18" r="4.5" />
    <path class="needle" d="M43 4v13l-11 8" />
  {:else}
    <path class="wave w0 dim" d="M2 18C8 18 9 5 17 5S25 31 31 31 40 18 46 18" />
    <path class="wave w1" d="M2 18C7 18 8 9 13 9S19 27 24 27 30 9 35 9 41 18 46 18" />
    <path class="wave w2 hot" d="M2 18C10 18 14 3 24 3S38 18 46 18" />
  {/if}
</svg>

<style>
  .sign { --hot: var(--now); flex: none; display: inline-block; vertical-align: middle; overflow: visible; fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  .sign.plain { --hot: currentColor; }
  .hot { stroke: var(--hot); }
  .dot { fill: var(--hot); stroke: none; }
  .dim { opacity: .4; }

  .pack { stroke-linecap: butt; opacity: .45; transition: r .4s ease-out, stroke-width .4s ease-out; }
  .pack.hot { opacity: 1; }
  .hub { stroke-width: 1.8; will-change: transform; animation: turn 1.6s linear infinite; }

  .arm { transform: rotate(var(--to)); transform-origin: 24px 28px; transition: transform var(--beat) cubic-bezier(.4, 0, .6, 1); }
  /* it comes up at rest on the left, and the first click already sends it across */
  @starting-style { .arm { transform: rotate(-24deg); } }
  .free .arm { animation: tick calc(var(--beat) * 2) cubic-bezier(.4, 0, .6, 1) infinite; }

  .voice { stroke: var(--record); stroke-width: 8; stroke-dasharray: 1; transition: stroke-dashoffset .08s linear; }
  .plain .voice { stroke: currentColor; }
  .free .voice { animation: speak 1.1s ease-in-out infinite alternate; }

  .cap { fill: currentColor; stroke: none; will-change: transform; animation: slide 1.3s ease-in-out infinite alternate; }
  .cap.hot { fill: var(--hot); }
  .c0 { --a: -8px; --b: 6px; }
  .c1 { --a: 7px; --b: -9px; animation-duration: 1.7s; }
  .c2 { --a: -3px; --b: 9px; animation-duration: 1.1s; }

  .ring { animation: send 1.8s linear infinite; }
  .r1 { animation-delay: .25s; }
  .r2 { animation-delay: .5s; }

  .shine { stroke-width: 2; opacity: .6; transform-origin: 19px 18px; will-change: transform; animation: turn 1.8s linear infinite; }
  .needle { transform-origin: 43px 4px; animation: ride 1.8s ease-in-out infinite; }

  /* a wave is turned over by squashing it: its line must not get thinner on the way; and they never lie flat all at once */
  .wave { transform-origin: 24px 18px; vector-effect: non-scaling-stroke; stroke-width: calc(2.5px * var(--k)); animation: flip 1.7s ease-in-out infinite alternate; }
  .w1 { animation-duration: 1.1s; animation-delay: -.5s; }
  .w2 { animation-duration: 1.4s; animation-delay: -1.2s; }

  @keyframes turn { to { transform: rotate(360deg); } }
  @keyframes tick { 0%, 100% { transform: rotate(-24deg); } 50% { transform: rotate(24deg); } }
  @keyframes speak { 0% { stroke-dashoffset: .9; } 30% { stroke-dashoffset: .2; } 55% { stroke-dashoffset: .6; } 100% { stroke-dashoffset: 0; } }
  @keyframes slide { from { transform: translateY(var(--a)); } to { transform: translateY(var(--b)); } }
  @keyframes send { 0%, 70%, 100% { opacity: .15; } 20%, 40% { opacity: 1; } }
  @keyframes ride { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(2deg); } }
  @keyframes flip { from { transform: scaleY(1); } to { transform: scaleY(-1); } }

  @media (prefers-reduced-motion: reduce) {
    .sign :is(.hub, .arm, .voice, .cap, .ring, .shine, .needle, .wave) { animation: none; }
    .arm, .pack, .voice { transition: none; }
    .free .voice { stroke-dashoffset: .4; }
    .c0 { transform: translateY(-6px); }
    .c1 { transform: translateY(4px); }
    .c2 { transform: translateY(-1px); }
  }
</style>
