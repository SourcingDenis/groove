<script lang="ts" module>
  /** strokes are told apart by number: each is its own undo step */
  let strokes = 0;
</script>

<script lang="ts">
  /** The sidechain as a picture: pick a curve or draw one with a finger, and set how deep it goes on each track. */
  import { onMount } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { tl } from '../i18n.svelte';
  import { DUCK_RELEASE_DEFAULT, type Project } from '../model';
  import { DEFAULT_PUMP, drawPump, PUMP_LENGTHS, PUMP_SHAPES, shapeId, type Pump } from '../pump';
  import { isDrum } from '../simple';
  import type { Store } from '../store/store';
  import { START } from '../tracks';
  import Help from './Help.svelte';
  import Slider from './Slider.svelte';

  interface Props { project: Project; store: Store; engine: Engine; /** only this track's amount; without it: every track's */ track?: number }
  let { project, store, engine, track }: Props = $props();

  const pump = $derived(project.pump);
  const id = $derived(shapeId(pump));
  const hint = $derived(!pump ? 'Down at once and straight back: the plain duck' : PUMP_SHAPES.find((s) => s.id === id)?.hint ?? 'Your own curve');
  // drums are ducked rarely: they come last
  const rows = $derived(project.tracks.flatMap((t, i) => (t.kind !== 'kick' && (track === undefined || track === i) ? [i] : [])).sort((a, b) => +isDrum(project.tracks[a].kind) - +isDrum(project.tracks[b].kind)));
  const hasKick = $derived(project.tracks.some((t) => t.kind === 'kick' && !t.muted));
  const stepSec = $derived(60 / project.bpm / 4);

  // what is seen: the curve, or the straight way back of the plain duck over a beat
  const span = $derived((pump?.len ?? 4) * stepSec);
  const points = $derived(pump ? pump.shape : Array.from({ length: 33 }, (_, i) => Math.min(1, ((i / 32) * span) / project.duckRelease)));
  const path = $derived(points.map((v, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * 320).toFixed(1)} ${(112 - v * 104).toFixed(1)}`).join(''));
  const area = $derived(`${path}L320 120L0 120Z`);

  const base = (): Pump => (pump ? $state.snapshot(pump) : { ...DEFAULT_PUMP });
  const set = (over: Partial<Pump>) => store.setPump({ ...base(), ...over });

  // --- the finger ---
  let finger = -1;
  let last = { x: 0, y: 0 };
  let key = '';
  function at(e: PointerEvent, pad: Element) {
    const r = pad.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, 1 - ((e.clientY - r.top) / r.height - 0.067) / 0.867)) };
  }
  function down(e: PointerEvent) {
    if (finger >= 0 || e.button > 0) return;
    e.preventDefault();
    finger = e.pointerId;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    key = `pump:${++strokes}`;
    last = at(e, e.currentTarget as Element);
    move(e);
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    let shape = pump ? pump.shape : [...points];
    for (const one of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const p = at(one, e.currentTarget as Element);
      shape = drawPump(shape, last, p);
      last = p;
    }
    store.setPump({ ...base(), shape }, key);
  }
  function up(e: PointerEvent) { if (e.pointerId === finger) finger = -1; }

  // where the sound is on the curve
  let head = $state<number | null>(null);
  onMount(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const s = engine.sinceDuck();
      head = s === null || s > span ? null : s / span;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
  const headY = $derived(head === null ? 0 : points[Math.min(points.length - 1, Math.round(head * (points.length - 1)))]);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
</script>

<div class="pump">
  <div class="shapes" role="group" aria-label={tl('Curve')}>
    <button class:sel={!pump} aria-pressed={!pump} onclick={() => store.setPump(undefined)}>{tl('Plain')}</button>
    {#each PUMP_SHAPES as s (s.id)}
      <button class:sel={id === s.id} aria-pressed={id === s.id} title={tl(s.hint)} onclick={() => set({ shape: s.shape })}>{tl(s.label)}</button>
    {/each}
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="pad" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <svg viewBox="0 0 320 120" preserveAspectRatio="none" role="img" aria-label={tl('The volume after a hit: draw your own curve with a finger')}>
      {#each [80, 160, 240] as x}<line x1={x} x2={x} y1="0" y2="120" />{/each}
      <path class="area" d={area} />
      <path class="line" d={path} />
    </svg>
    {#if head !== null}<i style:left={`${head * 100}%`} style:top={`${((112 - headY * 104) / 120) * 100}%`}></i>{/if}
  </div>
  <p class="hint">{tl(hint)}</p>

  {#if pump}
    <div class="seg" role="group" aria-label={tl('Length')}>
      {#each PUMP_LENGTHS as l (l.len)}<button class:sel={pump.len === l.len} aria-pressed={pump.len === l.len} onclick={() => set({ len: l.len })}>{tl(l.label)}</button>{/each}
    </div>
    <div class="seg" role="group" aria-label={tl('What starts it')}>
      <button class:sel={pump.by === 'kick'} aria-pressed={pump.by === 'kick'} onclick={() => set({ by: 'kick' })}>{tl('Every kick')}</button>
      <button class:sel={pump.by === 'beat'} aria-pressed={pump.by === 'beat'} onclick={() => set({ by: 'beat' })}>{tl('Steady, no kick needed')}</button>
    </div>
  {:else}
    <Slider label={tl('Release')} value={project.duckRelease} reset={DUCK_RELEASE_DEFAULT} min={0.05} max={0.5} step={0.01} format={(v) => `${Math.round(v * 1000)} ${tl('ms')}`} onChange={(v) => store.setDuckRelease(v)} />
  {/if}
  {#if !hasKick && pump?.by !== 'beat'}<p class="hint warn">{tl('No kick is playing in this project, so nothing starts it.')}</p>{/if}

  {#each rows as i (i)}
    <Slider label={track === undefined ? tl(project.tracks[i].name) : tl('How deep')} value={project.tracks[i].duck} reset={START[project.tracks[i].kind].duck} min={0} max={1} step={0.01} format={pct} onChange={(v) => store.setDuck(i, v)} />
  {/each}
  <Help article="mixer" text={tl('The curve is shared by the whole project; how deep it goes is up to each track.')} />
</div>

<style>
  .pump { display: flex; flex-direction: column; gap: 8px; }
  .shapes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .shapes button, .seg button { min-width: 0; padding: 0 2px; min-height: var(--ctl); }
  .seg { display: flex; gap: 4px; }
  .seg button { flex: 1; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .pad { position: relative; height: 150px; border: 1px solid var(--border); border-radius: var(--r-ctl); background: var(--surface-2); overflow: hidden; touch-action: none; cursor: crosshair; }
  svg { display: block; width: 100%; height: 100%; }
  line { stroke: var(--border); vector-effect: non-scaling-stroke; }
  .area { fill: var(--accent); opacity: .16; }
  .line { fill: none; stroke: var(--accent); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
  .pad i { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: var(--on); pointer-events: none; }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .warn { color: var(--text-1); }
</style>
