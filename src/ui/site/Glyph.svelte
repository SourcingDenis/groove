<script lang="ts">
  /**
   * A small schematic of each feature at work, drawn in the track colours: the parts get written, the voice becomes steps, the
   * scenes change on the bar. Decorative: the text says the same. It runs while it is on screen (clock.svelte.ts); with reduced
   * motion it holds the moment that explains it best.
   */
  import { untrack } from 'svelte';
  import { bump, clamp01, Clock, ramp, run } from './clock.svelte';

  interface Props { id: string; big?: boolean }
  let { id, big = false }: Props = $props();

  /** seconds of the loop, and the moment to hold */
  const LOOP: Record<string, [number, number]> = {
    generate: [7, 3.3], voice: [6, 3.2], clips: [8, 3.1], steps: [4, 1.1], sound: [6, 0], arrange: [6, 2.1], mix: [4, 0.04], perform: [4, 0.55], keep: [6, 4.4],
  };
  const clock = untrack(() => new Clock(...(LOOP[id] ?? LOOP.keep)));
  const t = $derived(clock.t);
  const TAU = Math.PI * 2;

  const tc = (i: number) => `var(--track-${i % 8})`;
  // fixed patterns, so the drawings never change between renders
  const lit = [
    [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
  ];
  const wave = [3, 6, 12, 22, 9, 4, 18, 26, 8, 3, 5, 14, 24, 10, 4, 7, 20, 12, 5, 3];
  const faders = [0.72, 0.55, 0.8, 0.4, 0.62];
  const roll = [[0, 4, 3], [4, 2, 5], [6, 2, 2], [8, 6, 4], [14, 2, 6]];
  const notes = [[12, 54], [30, 50], [48, 56], [72, 52], [96, 58], [120, 50], [140, 54]];
  const blocks = [[0, 0, 4], [0, 4, 4], [1, 2, 6], [2, 0, 2], [2, 4, 4], [3, 1, 3], [3, 6, 2]];

  /** generate: a lane is written from left to right, one lane after another; then the line plays what was written */
  const written = (lane: number, x: number) => clamp01((t - lane * 0.75 - (x / 160) * 0.7) / 0.12) * (1 - ramp(t, 6.6, 7));
  const genX = $derived(8 + ramp(t, 3.4, 6.5) * 144);
  const genOn = $derived(t > 3.4 && t < 6.5);
  const under = (x: number, w: number) => genOn && genX >= x && genX < x + w;

  /** voice: bars rise as they are sung, then the columns of steps light up from left to right */
  const sung = (i: number) => ramp(t, i * 0.13, i * 0.13 + 0.15) * (t < 1.7 ? 0.7 + 0.3 * Math.sin(t * 17 + i * 1.7) : 1);
  const column = (c: number) => ramp(t, 2 + c * 0.16, 2.15 + c * 0.16) * (1 - ramp(t, 5.7, 6));
  const voiceHead = $derived(t >= 3.3 && t < 5.7 ? Math.floor((t - 3.3) / 0.2) % 6 : -1);

  /** clips: a scene a bar, and the next one blinks before it takes over */
  const row = $derived(Math.floor(t / 2) % 4);
  const bar = $derived((t % 2) / 2);
  const waits = $derived(bar > 0.5 && Math.floor(bar * 16) % 2 === 0 ? (row + 1) % 4 : -1);

  const step = $derived(Math.floor((t / 4) * 16) % 16);
  /** the meters: what is left of the last hit, per channel */
  const HITS = [[0, 2, 4, 6], [1, 3, 5, 7], [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5], [0, 3, 4, 7]];
  const level = (i: number): number => {
    const beat = t * 2;
    if (i === 4) return 0.55 * (level(0) + level(1) * 0.8 + level(3) * 0.4) + 0.2;
    return Math.exp(-Math.min(...HITS[i].map((h) => (beat - h + 8) % 8)) * (i === 2 ? 5 : 2.2));
  };
  const at = (i: number) => faders[i] + [0.1, -0.08, -0.14, 0.16, 0][i] * Math.sin((t / 4) * TAU);

  const arrX = $derived(8 + (t / 6) * 144);

  const PADS = [[0, 1.5, 2, 3.5], [0.5, 1.5, 2.5, 3.5], [0.25, 1, 2.25, 3], [1.75, 3.75]];
  const pad = (i: number) => Math.max(0, 1 - Math.min(...PADS[i].map((h) => (t - h + 4) % 4)) / 0.45);
  const px = $derived(118 + 24 * Math.sin((t / 4) * TAU - 0.6));
  const py = $derived(48 + 24 * Math.sin((t / 2) * TAU - 2.1));

  /** keep: the sound is written into the file, then the link goes out */
  const done = $derived(ramp(t, 0.3, 3) * (1 - ramp(t, 5.7, 6)));
  const sent = $derived(bump(t, 3.9, 0.7));
</script>

<svg class:big viewBox="0 0 160 96" aria-hidden="true" focusable="false" use:run={clock}>
  {#if id === 'generate'}
    <!-- four lanes that line up: chords, bass, melody, drums -->
    {#each [0, 1, 2, 3] as lane}
      <line x1="8" x2="152" y1={18 + lane * 20} y2={18 + lane * 20} class="rule" />
    {/each}
    {#each [[8, 34], [44, 34], [80, 34], [116, 36]] as [x, w], i}
      <rect {x} y="11" width={w} height="14" rx="2" style="fill:{tc(3)}" opacity={(under(x, w) ? 1 : 0.55 + i * 0.12) * written(0, x)} />
    {/each}
    {#each [8, 26, 44, 62, 80, 98, 116, 134] as x, i}
      <rect {x} y={under(x, 14) ? 31 : 33} width={i % 3 === 2 ? 8 : 14} height={under(x, 14) ? 14 : 10} rx="2" style="fill:{tc(1)}" opacity={written(1, x)} />
    {/each}
    {#each notes as [x, y]}
      <circle cx={x} cy={y + 2} r={under(x - 4, 12) ? 5 : 3.5} style="fill:{tc(5)}" opacity={written(2, x)} />
    {/each}
    {#each lit[0] as on, i}
      {#if on}<rect x={8 + i * 9} y={under(8 + i * 9, 9) ? 70 : 73} width="6" height={under(8 + i * 9, 9) ? 16 : 10} rx="1.5" style="fill:{tc(0)}" opacity={written(3, 8 + i * 9)} />{/if}
    {/each}
    {#if genOn}<line x1={genX} x2={genX} y1="6" y2="90" class="head" />{/if}
  {:else if id === 'voice'}
    <!-- a take's waveform turns into steps -->
    {#each wave.slice(0, 12) as h, i}
      {@const s = Math.max(1.5, h * sung(i))}
      <rect x={6 + i * 5} y={48 - s} width="3" height={s * 2} rx="1.5" class="ink2" />
    {/each}
    <path d="M70 48 h18 m-6 -6 l6 6 -6 6" class="arrow" opacity={0.35 + 0.65 * ramp(t, 1.6, 2)} />
    {#each [0, 1, 2] as r}
      {#each [0, 1, 2, 3, 4, 5] as c}
        {@const on = lit[r][c * 2]}
        <rect x={96 + c * 10} y={28 + r * 14} width="8" height="10" rx="2" class="off" />
        {#if on}<rect x={96 + c * 10} y={28 + r * 14} width="8" height="10" rx="2" style="fill:{voiceHead === c ? 'var(--text-1)' : tc(r)}" opacity={column(c)} />{/if}
      {/each}
    {/each}
    {#if voiceHead >= 0}<rect x={95 + voiceHead * 10} y="22" width="10" height="2.5" rx="1" class="acc" />{/if}
  {:else if id === 'clips'}
    <!-- columns are tracks, rows are scenes -->
    {#each [0, 1, 2, 3] as r}
      {#each [0, 1, 2, 3, 4] as c}
        {@const full = (r * 5 + c) % 3 !== 1}
        <rect x={8 + c * 26} y={8 + r * 21} width="22" height="17" rx="3"
          style="fill:{full ? tc(c) : 'var(--surface-3)'}" opacity={full ? (r === row ? 1 : 0.4) : 1} />
        {#if full && r === row}<rect x={8 + c * 26 + bar * 20} y={8 + r * 21} width="2" height="17" class="ink0" />{/if}
      {/each}
      <path d="M{140} {12 + r * 21} l9 4.5 -9 4.5z" class={r === row || r === waits ? 'acc' : 'ink3'} />
    {/each}
  {:else if id === 'steps'}
    <!-- a step grid above a little piano roll -->
    {#each lit as line, r}
      {#each line as on, i}
        {@const hit = on && i === step}
        <rect x={8 + i * 9 - (hit ? 1 : 0)} y={8 + r * 11 - (hit ? 1 : 0)} width={hit ? 9 : 7} height={hit ? 10 : 8} rx="1.5"
          style="fill:{hit ? 'var(--text-1)' : on ? tc(r) : 'var(--surface-3)'}" />
      {/each}
    {/each}
    <rect x="8" y="46" width="143" height="42" rx="3" class="panel" />
    {#each roll as [s, len, p]}
      <rect x={10 + s * 8.8} y={82 - p * 5.5} width={len * 8.8 - 2} height="5" rx="1.5" style="fill:{tc(2)}" opacity={step >= s && step < s + len ? 1 : 0.5} />
    {/each}
    <rect x={7 + step * 9} y="4" width="9" height="2.5" rx="1" class="acc" />
    <line x1={9 + (t / 4) * 141} x2={9 + (t / 4) * 141} y1="46" y2="88" class="head" />
  {:else if id === 'sound'}
    <!-- instrument into a chain of devices: a hand on the knobs, the sound going through -->
    {#each [0, 1, 2] as i}
      {@const a = Math.sin((t / 6) * TAU + i * 2.1)}
      {@const b = Math.sin((t / 3) * TAU + i * 1.3)}
      <rect x={8 + i * 52} y="26" width="40" height="44" rx="4" class="panel" />
      {#each [a, b] as v, k}
        {@const x = 20 + i * 52 + k * 16}
        <circle cx={x} cy="42" r="6" class="knob" />
        <line x1={x} y1="42" x2={x + 5.5 * Math.sin(v * 2.2)} y2={42 - 5.5 * Math.cos(v * 2.2)} class="needle" />
      {/each}
      <rect x={14 + i * 52} y="56" width="28" height="4" rx="2" class="off" />
      <rect x={14 + i * 52} y="56" width={16 + 12 * (a * 0.6 + b * 0.4)} height="4" rx="2" style="fill:{tc(i + 3)}" />
      {#if i < 2}<path d="M{49 + i * 52} 48 h10 m-4 -4 l4 4 -4 4" class="arrow" opacity={0.4 + 0.6 * bump((t - i * 0.25 + 6) % 1, 0.25, 0.25)} />{/if}
    {/each}
  {:else if id === 'arrange'}
    <!-- lanes of blocks on a timeline -->
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as b}
      <line x1={8 + b * 18} x2={8 + b * 18} y1="8" y2="88" class="rule" />
    {/each}
    <rect x="26" y="8" width="54" height="4" class="acc" opacity="0.7" />
    {#each blocks as [lane, start, len]}
      {@const x = 9 + start * 18}
      {@const w = len * 18 - 2}
      <rect {x} y={18 + lane * 18} width={w} height="14" rx="2" style="fill:{tc(lane)}" opacity={arrX >= x && arrX < x + w ? 1 : 0.45} />
    {/each}
    <line x1={arrX} x2={arrX} y1="6" y2="90" class="head" />
  {:else if id === 'mix'}
    <!-- channel faders and the master -->
    {#each faders as _, i}
      {@const x = 18 + i * 26}
      {@const h = 62 * clamp01(level(i)) * (0.4 + 0.6 * at(i))}
      <line x1={x} x2={x} y1="10" y2="86" class="rail" />
      <rect x={x + 10} y="10" width="3" height="76" rx="1" class="off" />
      <rect x={x + 10} y={86 - h} width="3" height={h} rx="1" class="meter" />
      <rect x={x - 8} y={10 + (1 - at(i)) * 70} width="16" height="8" rx="2" style="fill:{i === 4 ? 'var(--now)' : tc(i)}" />
    {/each}
  {:else if id === 'perform'}
    <!-- pads and the XY pad -->
    {#each [0, 1, 2, 3] as i}
      <rect x={8 + (i % 2) * 34} y={12 + Math.floor(i / 2) * 38} width="30" height="34" rx="4" style="fill:{tc(i)}" opacity={0.35 + 0.65 * pad(i)} />
    {/each}
    <rect x="84" y="12" width="68" height="72" rx="4" class="canvas" />
    <line x1="84" x2="152" y1={py} y2={py} class="rule" />
    <line x1={px} x2={px} y1="12" y2="84" class="rule" />
    <circle cx={px} cy={py} r={9 + 3 * pad(0)} class="ring" />
    <circle cx={px} cy={py} r="5" class="acc" />
  {:else}
    <!-- a render into a file, and a link -->
    {#each wave as h, i}
      <rect x={8 + i * 4} y={38 - h / 1.4} width="2.5" height={h * 1.4} rx="1" style="fill:{i / wave.length < done ? tc(i % 4) : 'var(--surface-3)'}" />
    {/each}
    <path d="M92 38 h14 m-5 -5 l5 5 -5 5" class="arrow" />
    <path d="M114 14 h26 l10 10 v40 h-36z" class="panel" />
    <rect x="118" y="57" width="28" height="3" rx="1.5" class="off" />
    <rect x="118" y="57" width={28 * done} height="3" rx="1.5" class="acc" />
    <text x="132" y="46" text-anchor="middle" class="label">WAV</text>
    <g opacity={0.45 + 0.55 * ramp(t, 3.1, 3.5) * (1 - ramp(t, 5.7, 6))}>
      <rect x={26 - 3 * sent} y="70" width="24" height="12" rx="6" class="link" />
      <rect x={42 + 3 * sent} y="70" width="24" height="12" rx="6" class="link" />
      <text x="78" y="80" class="label sm">#beat=…</text>
    </g>
  {/if}
</svg>

<style>
  svg { display: block; width: 100%; height: auto; max-height: 96px; }
  svg.big { max-height: none; }
  .rule { stroke: var(--divider); stroke-width: 1; }
  .rail { stroke: var(--surface-3); stroke-width: 4; stroke-linecap: round; }
  .panel { fill: var(--surface-2); stroke: var(--divider); }
  .canvas { fill: var(--canvas); stroke: var(--divider); }
  .knob { fill: var(--surface-3); stroke: var(--border); }
  .needle { stroke: var(--text-1); stroke-width: 1.5; stroke-linecap: round; }
  .arrow { fill: none; stroke: var(--text-2); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .link { fill: none; stroke: var(--now); stroke-width: 2.5; stroke-linecap: round; }
  .ring { fill: none; stroke: var(--now); stroke-width: 1.5; opacity: 0.5; }
  .head { stroke: var(--now); stroke-width: 1.5; stroke-linecap: round; }
  .acc { fill: var(--now); }
  .off { fill: var(--surface-3); }
  .ink0 { fill: var(--surface-0); opacity: 0.6; }
  .ink2 { fill: var(--text-2); }
  .ink3 { fill: var(--text-3); }
  .meter { fill: var(--track-2); opacity: 0.8; }
  .label { fill: var(--text-1); font: 600 11px var(--font); }
  .label.sm { font-size: 10px; fill: var(--text-2); }
</style>
