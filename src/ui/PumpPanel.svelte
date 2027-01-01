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
  import { DEFAULT_PUMP, drawPump, plainPump, PUMP_LENGTHS, PUMP_SHAPES, shapeId, type Pump } from '../pump';
  import { trackColor } from './color';
  import { isDrum } from '../simple';
  import type { Store } from '../store/store';
  import { START } from '../tracks';
  import Help from './Help.svelte';
  import Slider from './Slider.svelte';

  interface Props { project: Project; store: Store; engine: Engine; /** only this track; without it: every track's amount, and any of them can be picked */ track?: number }
  let { project, store, engine, track: fixed }: Props = $props();

  let picked = $state<number | undefined>();
  const track = $derived(fixed ?? (picked !== undefined && project.tracks[picked]?.kind !== 'kick' && project.tracks[picked] ? picked : undefined));
  /** the curve in hand is this track's own */
  const own = $derived(track !== undefined && !!project.tracks[track].pump);
  const pump = $derived(own ? project.tracks[track!].pump : project.pump);
  const id = $derived(shapeId(pump));
  const hint = $derived(!pump ? 'Down at once and straight back: the plain duck' : PUMP_SHAPES.find((s) => s.id === id)?.hint ?? 'Your own curve');
  // drums are ducked rarely: they come last
  const rowsAll = $derived(project.tracks.flatMap((t, i) => (t.kind !== 'kick' ? [i] : [])).sort((a, b) => +isDrum(project.tracks[a].kind) - +isDrum(project.tracks[b].kind)));
  const rows = $derived(track === undefined ? rowsAll : [track]);
  const hasKick = $derived(project.tracks.some((t) => t.kind === 'kick' && !t.muted));
  const stepSec = $derived(60 / project.bpm / 4);

  // what is seen: the curve, or the straight way back of the plain duck over a beat
  const span = $derived((pump?.len ?? 4) * stepSec);
  const points = $derived(pump ? pump.shape : Array.from({ length: 33 }, (_, i) => Math.min(1, ((i / 32) * span) / project.duckRelease)));
  const path = $derived(points.map((v, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * 320).toFixed(1)} ${(112 - v * 104).toFixed(1)}`).join(''));
  const area = $derived(`${path}L320 120L0 120Z`);

  const base = (): Pump => (pump ? $state.snapshot(pump) : { ...DEFAULT_PUMP });
  const put = (next: Pump, key?: string) => store.setPump(next, key, own ? track : undefined);
  const set = (over: Partial<Pump>) => put({ ...base(), ...over });
  // its own starts as what is heard already
  const makeOwn = () => { if (!own) store.setPump(pump ? base() : plainPump(project.duckRelease, stepSec), undefined, track); };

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
    put({ ...base(), shape }, key);
  }
  function up(e: PointerEvent) { if (e.pointerId === finger) finger = -1; }

  // where the sound is on the curve
  let head = $state<number | null>(null);
  onMount(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const s = engine.sinceDuck(own ? track : undefined);
      head = s === null || s > span ? null : s / span;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
  const headY = $derived(head === null ? 0 : points[Math.min(points.length - 1, Math.round(head * (points.length - 1)))]);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
</script>

<div class="pump" style:--c={track === undefined ? null : trackColor(project.tracks[track])}>
  {#if fixed === undefined}
    <div class="who" role="group" aria-label={tl('Tracks')}>
      <button class:sel={track === undefined} aria-pressed={track === undefined} onclick={() => (picked = undefined)}>{tl('All tracks')}</button>
      {#each rowsAll as i (i)}
        <button class:sel={track === i} aria-pressed={track === i} onclick={() => (picked = i)}>{tl(project.tracks[i].name)}{#if project.tracks[i].pump}<i class="mark" title={tl('Its own curve')}></i>{/if}</button>
      {/each}
    </div>
  {/if}
  {#if track !== undefined}
    <div class="seg" role="group" aria-label={tl('Whose curve')}>
      <button class:sel={!own} aria-pressed={!own} onclick={() => own && store.setPump(undefined, undefined, track)}>{tl('Shared curve')}</button>
      <button class:sel={own} aria-pressed={own} onclick={makeOwn}>{tl('Its own curve')}</button>
    </div>
  {/if}
  <div class="shapes" role="group" aria-label={tl('Curve')}>
    {#if !own}<button class:sel={!pump} aria-pressed={!pump} onclick={() => store.setPump(undefined)}>{tl('Plain')}</button>{/if}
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
  <Help article="mixer" text={own ? tl('This curve moves only this track.') : tl('The curve is shared by the whole project, except for tracks with their own. How deep it goes is up to each track.')} />
</div>

<style>
  .pump { display: flex; flex-direction: column; gap: 8px; }
  .shapes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .who { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: thin; }
  .who button { flex: 0 0 auto; padding: 0 10px; }
  .mark { display: inline-block; width: 6px; height: 6px; margin-left: 6px; border-radius: 50%; background: currentColor; vertical-align: middle; }
  .shapes button, .seg button { min-width: 0; padding: 0 2px; }
  .pad { position: relative; height: 150px; border-radius: var(--r-ctl); background: var(--surface-2); overflow: hidden; touch-action: none; cursor: crosshair; }
  svg { display: block; width: 100%; height: 100%; }
  line { stroke: var(--border); vector-effect: non-scaling-stroke; }
  .area { fill: var(--c, var(--text-1)); opacity: .16; }
  .line { fill: none; stroke: var(--c, var(--text-1)); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
  .pad i { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: var(--on); pointer-events: none; }
  .warn { color: var(--text-1); }
</style>
