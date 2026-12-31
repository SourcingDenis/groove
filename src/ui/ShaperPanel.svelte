<script lang="ts" module>
  /** strokes are told apart by number: each is its own undo step */
  let strokes = 0;
  /** the grid stays as it was left, for all of them */
  const pen = $state({ grid: false });
</script>

<script lang="ts">
  /** Shaper: seven curves over one picture. Pick what moves, take a shape or draw one. */
  import { defOf, formatParam, fromSlider, toSlider, type ParamDef } from '../devices';
  import type { Engine } from '../engine/engine';
  import { tl } from '../i18n.svelte';
  import type { Device } from '../model';
  import { CELLS, curveOf, drawCurve, flip, jumpOf, LANE_LENGTHS, LANES, type LaneId, LENGTH_LABELS, mirror, presetOf, SHAPER_PRESETS, shapesOf, steps, twice, valueAt } from '../shaper';
  import type { Store } from '../store/store';

  interface Props { engine: Engine; store: Store; track: number; device: Device }
  let { engine, store, track, device }: Props = $props();

  const DEF = defOf('shaper').params;
  const isOn = (n: number) => device.params[`on${n}`] >= 0.5;
  // svelte-ignore state_referenced_locally
  let picked = $state(Math.max(0, LANES.findIndex((_, i) => isOn(i + 1))));
  const lane = $derived(LANES[picked]);
  const n = $derived(picked + 1);
  const curve = $derived(curveOf(device, lane.id));
  const jump = $derived(jumpOf(lane.id));
  const length = $derived(LANE_LENGTHS[Math.round(device.params[`len${n}`])]);
  const set = (key: string, v: number) => store.setDeviceParam(track, device.id, key, v);
  /** a new curve switches its lane on */
  const put = (c: number[], key = '') => store.setDeviceCurves(track, device.id, { [lane.id]: c }, isOn(n) ? {} : { [`on${n}`]: 1 }, key);

  const W = 320, H = 128;
  const y = (v: number) => H - 6 - v * (H - 12);
  /** the way the sound goes: jumps stand upright on the grid */
  function lineOf(c: number[], id: LaneId, w: number, y: (v: number) => number) {
    let d = `M0 ${y(c[0]).toFixed(1)}`;
    for (let i = 0; i < CELLS; i++) {
      const x = ((i + 1) / CELLS) * w;
      d += steps(c, i, jumpOf(id)) ? `H${x.toFixed(1)}${i < CELLS - 1 ? `V${y(c[i + 1]).toFixed(1)}` : ''}` : `L${x.toFixed(1)} ${y(c[i + 1]).toFixed(1)}`;
    }
    return d;
  }
  const path = $derived(lineOf(curve, lane.id, W, y));
  const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 2e-3);
  const preset = $derived(SHAPER_PRESETS.find((p) => {
    const x = presetOf(p);
    return Object.entries(x.params).every(([k, v]) => Math.abs(device.params[k] - v) < 1e-6) && Object.entries(x.curves).every(([k, c]) => same(c, curveOf(device, k as LaneId)));
  })?.id);
  function take(p: (typeof SHAPER_PRESETS)[number]) {
    const x = presetOf(p);
    store.setDeviceCurves(track, device.id, x.curves as Record<string, number[]>, x.params);
    picked = LANES.findIndex((l) => p.lanes[l.id]);
  }

  // --- the finger ---
  let finger = -1;
  let last = { x: 0, y: 0 };
  let key = '';
  function at(e: PointerEvent, pad: Element) {
    const r = pad.getBoundingClientRect();
    const v = Math.min(1, Math.max(0, (H - 6 - ((e.clientY - r.top) / r.height) * H) / (H - 12)));
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: v };
  }
  function down(e: PointerEvent) {
    if (finger >= 0 || e.button > 0) return;
    e.preventDefault();
    finger = e.pointerId;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    key = `shaper:${++strokes}`;
    last = at(e, e.currentTarget as Element);
    move(e);
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    let c = curve;
    for (const one of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const p = at(one, e.currentTarget as Element);
      c = drawCurve(c, last, p, pen.grid);
      last = p;
    }
    put(c, key);
  }
  function up(e: PointerEvent) { if (e.pointerId === finger) finger = -1; }

  // --- the sound as it comes out, laid along the round ---
  const BARS = 64;
  let bars = $state.raw<number[]>([]);
  let head = $state<number | null>(null);
  $effect(() => {
    const tap = engine.shaperOf(track, device.id);
    const len = length;
    let frame = 0;
    const paint = () => {
      frame = requestAnimationFrame(paint);
      if (document.hidden) return;
      const news = tap.read();
      if (!news.length) return;
      const next = bars.length ? [...bars] : Array<number>(BARS).fill(0);
      for (const x of news) {
        if (!x) { head = null; continue; }
        const to = (x[0] / len) % 1;
        // in a short round one report covers several bars
        const i = Math.floor(to * BARS), from = head === null ? i : Math.floor(head * BARS);
        for (let k = from; ; k = (k + 1) % BARS) { next[k] = x[1]; if (k === i) break; }
        head = to;
      }
      bars = next;
    };
    frame = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(frame); tap.stop(); bars = []; head = null; };
  });
  const wave = $derived(bars.map((v, i) => { const h = Math.min(1, v ** 0.6) * H; return h < 1 ? '' : `M${(i / BARS) * W} ${H}v${(-h).toFixed(1)}h${W / BARS - 1}v${h.toFixed(1)}z`; }).join(''));

  const rows = $derived<ParamDef[]>([DEF.find((p) => p.key === `amt${n}`)!, ...DEF.filter((p) => (lane.id === 'filter' && p.key === 'res') || p.key === 'keep' || p.key === 'mix')]);
  const CUT = DEF.find((p) => p.key === 'cut')!;
</script>

<div class="shaper">
  <div class="four" role="group" aria-label={tl('Presets')}>
    {#each SHAPER_PRESETS as p (p.id)}<button class:sel={preset === p.id} aria-pressed={preset === p.id} onclick={() => take(p)}>{tl(p.label)}</button>{/each}
  </div>

  <div class="lanes" role="group" aria-label={tl('What moves')}>
    {#each LANES as l, i (l.id)}
      <button class:cur={picked === i} class:works={isOn(i + 1)} aria-pressed={picked === i} onclick={() => (picked = i)}>
        <svg viewBox="0 0 32 14" preserveAspectRatio="none" aria-hidden="true"><path d={lineOf(curveOf(device, l.id), l.id, 32, (v) => 13 - v * 12)} /></svg>{tl(l.label)}
      </button>
    {/each}
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="pad" class:idle={!isOn(n) || !device.on} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label={tl('The curve of {name}: draw with a finger', { name: tl(lane.label) })}>
      <path class="wave" d={wave} />
      {#each Array.from({ length: pen.grid ? 15 : 3 }) as _, i}{@const x = ((i + 1) * W) / (pen.grid ? 16 : 4)}<line x1={x} x2={x} y1="0" y2={H} />{/each}
      <path class="line" d={path} />
    </svg>
    <span class="top">{tl(lane.top)}</span><span class="bottom">{tl(lane.bottom)}</span>
    {#if head !== null}<i style:left={`${head * 100}%`} style:top={`${(y(valueAt(curve, head, jump)) / H) * 100}%`}></i>{/if}
  </div>

  <div class="tools">
    <button class:sel={isOn(n)} aria-pressed={isOn(n)} aria-label={isOn(n) ? tl('This curve is on') : tl('This curve is off')} onclick={() => set(`on${n}`, isOn(n) ? 0 : 1)}>{isOn(n) ? tl('On') : tl('Off')}</button>
    <button class:sel={pen.grid} aria-pressed={pen.grid} title={tl('Draws in 16 even steps')} onclick={() => (pen.grid = !pen.grid)}>{tl('Grid')}</button>
    <button onclick={() => put(twice(curve))}>{tl('Twice')}</button>
    <button onclick={() => put(flip(curve))}>{tl('Upside down')}</button>
    <button onclick={() => put(mirror(curve))}>{tl('Backwards')}</button>
  </div>
  <div class="four" role="group" aria-label={tl('Shape')}>
    {#each shapesOf(lane.id) as s (s.id)}{@const on = same(s.curve, curve)}<button class:sel={on} aria-pressed={on} onclick={() => put([...s.curve])}>{tl(s.label)}</button>{/each}
  </div>
  <div class="lens" role="group" aria-label={tl('Length')}>
    {#each LENGTH_LABELS as label, i}{@const on = Math.round(device.params[`len${n}`]) === i}<button class:sel={on} aria-pressed={on} onclick={() => set(`len${n}`, i)}>{tl(label)}</button>{/each}
  </div>
  {#if lane.id === 'filter'}
    <div class="two" role="group" aria-label={tl('Filter')}>
      {#each CUT.options! as o, i}{@const on = Math.round(device.params.cut) === i}<button class:sel={on} aria-pressed={on} onclick={() => set('cut', i)}>{tl(o)}</button>{/each}
    </div>
  {/if}
  {#each rows as p (p.key)}
    <label class="row">
      <span>{tl(p.label)}</span>
      <input type="range" min="0" max="1" step="0.001" data-reset={toSlider(p, p.def)} value={toSlider(p, device.params[p.key])} aria-label={`Shaper ${tl(p.label)}`} oninput={(e) => set(p.key, fromSlider(p, +e.currentTarget.value))} />
      <output>{formatParam(p, device.params[p.key])}</output>
    </label>
  {/each}
  {#if head === null}<p class="hint">{tl('The curves move while the song plays.')}</p>{/if}
</div>

<style>
  .shaper { display: flex; flex-direction: column; gap: 6px; }
  .four, .lanes, .lens, .two, .tools { display: grid; gap: 4px; }
  .four, .lanes { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .two { grid-template-columns: 1fr 1fr; }
  .tools { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .tools button { grid-column: span 2; }
  .tools button:nth-child(n + 4) { grid-column: span 3; }
  .lens { grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
  .four button, .tools button, .lens button, .two button { min-width: 0; padding: 2px; font-size: var(--fs-label); line-height: 1.15; overflow-wrap: anywhere; }
  .lanes button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; padding: 4px 2px; font-size: var(--fs-label); color: var(--text-2); }
  .lanes svg { width: 32px; height: 14px; opacity: .45; }
  .lanes path { fill: none; stroke: currentColor; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
  .lanes .works { color: var(--c, var(--text-1)); }
  .lanes .works svg { opacity: 1; }
  .lanes .cur { box-shadow: inset 0 0 0 2px var(--text-1); }
  /* the screen is dark in both themes */
  .pad { position: relative; height: 150px; border-radius: var(--r-ctl); background: var(--canvas); overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; cursor: crosshair; }
  .pad svg { display: block; width: 100%; height: 100%; }
  .wave { fill: rgba(255, 255, 255, .16); }
  line { stroke: rgba(255, 255, 255, .12); vector-effect: non-scaling-stroke; }
  .line { fill: none; stroke: var(--c, #ececee); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
  .idle .line { opacity: .4; }
  .pad span { position: absolute; left: 6px; color: rgba(255, 255, 255, .6); font-size: var(--fs-label); pointer-events: none; }
  .top { top: 3px; }
  .bottom { bottom: 3px; }
  .pad i { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #fff; pointer-events: none; }
  .row { display: grid; grid-template-columns: 6.5em 1fr 4.5em; align-items: center; gap: 8px; min-height: var(--ctl); }
  .row span { color: var(--text-2); }
  .row output { text-align: right; font-family: var(--mono); }
</style>
