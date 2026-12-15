<script lang="ts">
  /** A small schematic of each feature, drawn in the track colours. Decorative: the text says the same. */
  interface Props { id: string; big?: boolean }
  let { id, big = false }: Props = $props();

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
</script>

<svg class:big viewBox="0 0 160 96" aria-hidden="true" focusable="false">
  {#if id === 'generate'}
    <!-- four lanes that line up: chords, bass, melody, drums -->
    {#each [0, 1, 2, 3] as lane}
      <line x1="8" x2="152" y1={18 + lane * 20} y2={18 + lane * 20} class="rule" />
    {/each}
    {#each [[8, 34], [44, 34], [80, 34], [116, 36]] as [x, w], i}
      <rect x={x} y="11" width={w} height="14" rx="2" style="fill:{tc(3)}" opacity={0.55 + i * 0.12} />
    {/each}
    {#each [8, 26, 44, 62, 80, 98, 116, 134] as x, i}
      <rect x={x} y="33" width={i % 3 === 2 ? 8 : 14} height="10" rx="2" style="fill:{tc(1)}" />
    {/each}
    {#each [[12, 54], [30, 50], [48, 56], [72, 52], [96, 58], [120, 50], [140, 54]] as [x, y]}
      <circle cx={x} cy={y + 2} r="3.5" style="fill:{tc(5)}" />
    {/each}
    {#each lit[0] as on, i}
      {#if on}<rect x={8 + i * 9} y="73" width="6" height="10" rx="1.5" style="fill:{tc(0)}" />{/if}
    {/each}
  {:else if id === 'voice'}
    <!-- a take's waveform turns into steps -->
    {#each wave.slice(0, 12) as h, i}
      <rect x={6 + i * 5} y={48 - h} width="3" height={h * 2} rx="1.5" class="ink2" />
    {/each}
    <path d="M70 48 h18 m-6 -6 l6 6 -6 6" class="arrow" />
    {#each [0, 1, 2] as r}
      {#each [0, 1, 2, 3, 4, 5] as c}
        <rect x={96 + c * 10} y={28 + r * 14} width="8" height="10" rx="2"
          style="fill:{lit[r][c * 2] ? tc(r) : 'var(--surface-3)'}" />
      {/each}
    {/each}
  {:else if id === 'clips'}
    <!-- columns are tracks, rows are scenes -->
    {#each [0, 1, 2, 3] as r}
      {#each [0, 1, 2, 3, 4] as c}
        {@const full = (r * 5 + c) % 3 !== 1}
        <rect x={8 + c * 26} y={8 + r * 21} width="22" height="17" rx="3"
          style="fill:{full ? tc(c) : 'var(--surface-3)'}" opacity={full ? (r === 1 ? 1 : 0.45) : 1} />
      {/each}
      <path d="M{140} {12 + r * 21} l9 4.5 -9 4.5z" class={r === 1 ? 'acc' : 'ink3'} />
    {/each}
  {:else if id === 'steps'}
    <!-- a step grid above a little piano roll -->
    {#each lit as row, r}
      {#each row as on, i}
        <rect x={8 + i * 9} y={8 + r * 11} width="7" height="8" rx="1.5"
          style="fill:{on ? tc(r) : 'var(--surface-3)'}" />
      {/each}
    {/each}
    <rect x="8" y="46" width="143" height="42" rx="3" class="panel" />
    {#each roll as [s, len, p]}
      <rect x={10 + s * 8.8} y={82 - p * 5.5} width={len * 8.8 - 2} height="5" rx="1.5" style="fill:{tc(2)}" />
    {/each}
  {:else if id === 'sound'}
    <!-- instrument into a chain of devices -->
    {#each [0, 1, 2] as i}
      <rect x={8 + i * 52} y="26" width="40" height="44" rx="4" class="panel" />
      {#each [0, 1] as k}
        <circle cx={20 + i * 52 + k * 16} cy="42" r="6" class="knob" />
        <line x1={20 + i * 52 + k * 16} y1="42" x2={20 + i * 52 + k * 16 + (k ? 4 : -3)} y2={37} class="needle" />
      {/each}
      <rect x={14 + i * 52} y="56" width="28" height="4" rx="2" style="fill:{tc(i + 3)}" />
      {#if i < 2}<path d="M{49 + i * 52} 48 h10 m-4 -4 l4 4 -4 4" class="arrow" />{/if}
    {/each}
  {:else if id === 'arrange'}
    <!-- lanes of blocks on a timeline -->
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as b}
      <line x1={8 + b * 18} x2={8 + b * 18} y1="8" y2="88" class="rule" />
    {/each}
    <rect x="26" y="8" width="54" height="4" class="acc" opacity="0.7" />
    {#each [[0, 0, 4], [0, 4, 4], [1, 2, 6], [2, 0, 2], [2, 4, 4], [3, 1, 3], [3, 6, 2]] as [lane, start, len]}
      <rect x={9 + start * 18} y={18 + lane * 18} width={len * 18 - 2} height="14" rx="2" style="fill:{tc(lane)}" />
    {/each}
  {:else if id === 'mix'}
    <!-- channel faders and the master -->
    {#each faders as v, i}
      {@const x = 18 + i * 26}
      <line x1={x} x2={x} y1="10" y2="86" class="rail" />
      <rect x={x - 8} y={10 + (1 - v) * 70} width="16" height="8" rx="2" style="fill:{i === 4 ? 'var(--accent)' : tc(i)}" />
      <rect x={x + 6} y={86 - v * 60} width="3" height={v * 60} class="meter" />
    {/each}
  {:else if id === 'perform'}
    <!-- pads and the XY pad -->
    {#each [0, 1, 2, 3] as i}
      <rect x={8 + (i % 2) * 34} y={12 + Math.floor(i / 2) * 38} width="30" height="34" rx="4" style="fill:{tc(i)}" opacity={i === 1 ? 1 : 0.5} />
    {/each}
    <rect x="84" y="12" width="68" height="72" rx="4" class="canvas" />
    <line x1="84" x2="152" y1="38" y2="38" class="rule" />
    <line x1="124" x2="124" y1="12" y2="84" class="rule" />
    <circle cx="124" cy="38" r="12" class="ring" />
    <circle cx="124" cy="38" r="5" class="acc" />
  {:else}
    <!-- a render into a file, and a link -->
    {#each wave as h, i}
      <rect x={8 + i * 4} y={38 - h / 1.4} width="2.5" height={h * 1.4} rx="1" style="fill:{tc(i % 4)}" />
    {/each}
    <path d="M92 38 h14 m-5 -5 l5 5 -5 5" class="arrow" />
    <path d="M114 14 h26 l10 10 v40 h-36z" class="panel" />
    <text x="132" y="50" text-anchor="middle" class="label">WAV</text>
    <rect x="26" y="70" width="24" height="12" rx="6" class="link" />
    <rect x="42" y="70" width="24" height="12" rx="6" class="link" />
    <text x="78" y="80" class="label sm">#beat=…</text>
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
  .link { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; }
  .ring { fill: none; stroke: var(--accent); stroke-width: 1.5; opacity: 0.5; }
  .acc { fill: var(--accent); }
  .ink2 { fill: var(--text-2); }
  .ink3 { fill: var(--text-3); }
  .meter { fill: var(--meter-ok); opacity: 0.8; }
  .label { fill: var(--text-1); font: 600 11px var(--mono); }
  .label.sm { font-size: 10px; fill: var(--text-2); }
</style>
