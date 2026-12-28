<script lang="ts">
  import { GLYPHS } from '../lab/glyphs';
  import { layout, type ScoreEvent } from '../lab/score';

  /** A phrase as a score. `now` is the event that sounds, -1 for none. */
  let { events, bars, fifths, now = -1, label }: { events: ScoreEvent[]; bars: number; fifths: number; now?: number; label: string } = $props();

  let px = $state(0);
  /** screen pixels per unit: a staff space is 8 px */
  const SCALE = 0.8;
  const systems = $derived(px ? layout(events, bars, fifths, px / SCALE) : []);
</script>

<div class="score" class:on={now >= 0} bind:clientWidth={px} role="img" aria-label={label}>
  {#each systems as s (s.bars[0])}
    <svg viewBox="0 {s.top} {s.width} {s.height}" style:height="{s.height * SCALE}px" aria-hidden="true">
      {#each [0, 10, 20, 30, 40] as y}<line class="staff" x1="0" x2={s.width} y1={y} y2={y} />{/each}
      {#each s.barlines as x, i}<line class="bar" x1={x - 0.7} x2={x - 0.7} y1="0" y2="40" class:end={s.bars[0] + i + 1 === bars} />{/each}
      {#each s.ledgers as l}<line class="staff" x1={l.x1} x2={l.x2} y1={l.y1} y2={l.y2} />{/each}
      {#each s.stems as l}<line class="stem" class:now={l.at === now} x1={l.x1} x2={l.x2} y1={l.y1} y2={l.y2} />{/each}
      {#each s.beams as b}<rect x={b.x} y={b.y} width={b.w} height={b.h} />{/each}
      {#each s.ties as t}<path d={t.d} />{/each}
      {#each s.dots as d}<circle cx={d.x} cy={d.y} r="2" class:now={d.at === now} />{/each}
      {#each s.signs as g}<path d={GLYPHS[g.glyph]} transform="translate({g.x} {g.y})" class:now={g.at === now} />{/each}
    </svg>
  {/each}
</div>

<style>
  .score { display: flex; flex-direction: column; gap: 4px; min-height: 60px; padding: var(--s-2); border-radius: var(--r-ctl); background: var(--well); color: var(--text-1); }
  svg { display: block; width: 100%; overflow: visible; fill: currentColor; stroke: none; }
  line { stroke: currentColor; }
  .staff { stroke: var(--text-2); stroke-width: 1; opacity: 0.6; }
  .bar { stroke-width: 1.4; opacity: 0.8; }
  .bar.end { stroke-width: 3; }
  .stem { stroke-width: 1.2; }
  /* while it plays, the note that sounds is in the colour of its track and the rest step back */
  .on path, .on circle, .on rect, .on .stem { opacity: 0.55; }
  .on path.now, .on circle.now { fill: var(--c, var(--on)); opacity: 1; }
  .on .stem.now { stroke: var(--c, var(--on)); opacity: 1; }
</style>
