<script lang="ts">
  import Help from './Help.svelte';
  import { notifyUndo } from './toast.svelte';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { denorm, envelopesOf, findParam, nearestPoint, norm, paramList, snapT, valueAt, type AutoParam } from '../automation';
  import { formatParam, type ParamDef } from '../devices';
  import { clipsOf } from '../engine/sequencer';
  import Slider from './Slider.svelte';

  interface Props {
    project: Project;
    store: Store;
    track: number;
    /** steps the clip has been playing (not wrapped), -1 when it is not playing */
    pos: number;
  }
  let { project, store, track, pos }: Props = $props();

  const PAGE = 16;
  const H = 132;
  let chosen = $state<Record<number, string>>({});
  let page = $state(0);
  let selT = $state<number | null>(null);
  let width = $state(320);
  let lane = $state<HTMLDivElement>();

  const scene = $derived(project.current);
  const pattern = $derived(project.patterns[scene]);
  const tr = $derived(project.tracks[track]);
  const params = $derived(paramList(tr));
  const paramId = $derived(params.some((p) => p.id === chosen[track]) ? chosen[track] : 'vol');
  const param = $derived(findParam(tr, paramId) as AutoParam);
  const len = $derived(Math.max(1, Math.min(pattern.trackLen[track] ?? pattern.length, pattern.length)));
  const pages = $derived(Math.ceil(len / PAGE));
  const curPage = $derived(Math.min(page, pages - 1));
  const start = $derived(curPage * PAGE);
  const span = $derived(Math.min(PAGE, len - start));
  const hasClip = $derived(!!clipsOf(pattern)[track]);
  const env = $derived(pattern.auto?.find((e) => e.track === track && e.param === paramId));
  const points = $derived(env?.points ?? []);
  const hasCurve = (id: string) => (pattern.auto ?? []).some((e) => e.track === track && e.param === id);
  const selIndex = $derived(selT === null ? -1 : points.findIndex((p) => p.t === selT));
  const sel = $derived(selIndex >= 0 ? points[selIndex] : null);
  const groups = $derived([...new Set(params.map((p) => p.group))]);
  const wrapped = $derived(pos < 0 ? -1 : pos % len);
  const playX = $derived(wrapped >= start && wrapped < start + span ? ((wrapped - start) / span) * width : -1);

  const xOf = (t: number) => ((t - start) / span) * width;
  const yOf = (v: number) => (1 - norm(param, v)) * (H - 16) + 8;

  const line = $derived.by(() => {
    if (!points.length) return '';
    const pts: string[] = [];
    const v0 = valueAt(points, start)!;
    pts.push(`0,${yOf(v0)}`);
    for (const p of points) if (p.t > start && p.t < start + span) pts.push(`${xOf(p.t)},${yOf(p.v)}`);
    pts.push(`${width},${yOf(valueAt(points, start + span)!)}`);
    return pts.join(' ');
  });

  function fmt(p: AutoParam, v: number) {
    if (p.id === 'pan') return Math.abs(v) < 0.01 ? 'C' : `${v < 0 ? 'L' : 'R'} ${Math.round(Math.abs(v) * 100)}`;
    if (p.id === 'vol') return v <= -60 ? '−∞' : `${Math.round(v * 10) / 10} dB`;
    if (p.id === 'tune') return `${v > 0 ? '+' : ''}${Math.round(v)}`;
    if (['tone', 'decay'].includes(p.id)) return `${Math.round(v * 100)}%`;
    return formatParam({ ...p, key: p.id, def: 0 } as ParamDef, v);
  }

  let dragging = $state(false);
  function at(e: PointerEvent) {
    const r = lane!.getBoundingClientRect();
    const t = snapT(start + ((e.clientX - r.left) / r.width) * span, len);
    const v = denorm(param, 1 - (e.clientY - r.top - 8) / (H - 16));
    return { t, v, px: e.clientX - r.left, py: e.clientY - r.top };
  }

  function down(e: PointerEvent) {
    if (!hasClip) return;
    e.preventDefault();
    lane!.setPointerCapture(e.pointerId);
    const a = at(e);
    // grab the nearest visible point within a finger's reach, otherwise make a new one
    let best = -1;
    let bestD = 24;
    points.forEach((p, i) => {
      if (p.t < start || p.t > start + span) return;
      const d = Math.hypot(xOf(p.t) - a.px, yOf(p.v) - a.py);
      if (d <= bestD) { best = i; bestD = d; }
    });
    if (best >= 0) {
      selT = points[best].t;
    } else {
      store.setEnvPoint(scene, track, paramId, a.t, a.v);
      selT = a.t;
    }
    dragging = true;
  }

  function move(e: PointerEvent) {
    if (!dragging || selT === null) return;
    const a = at(e);
    const i = points.findIndex((p) => p.t === selT);
    if (i < 0 || (points[i].t === a.t && points[i].v === a.v)) return;
    store.moveEnvPoint(scene, track, paramId, i, a.t, a.v);
    selT = a.t;
  }

  function up() { dragging = false; }

  function key(e: KeyboardEvent) {
    if (selIndex < 0) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      store.moveEnvPoint(scene, track, paramId, selIndex, sel!.t + (e.key === 'ArrowLeft' ? -0.5 : 0.5), sel!.v);
      selT = snapT(sel!.t + (e.key === 'ArrowLeft' ? -0.5 : 0.5), len);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const x = norm(param, sel!.v) + (e.key === 'ArrowUp' ? 0.05 : -0.05);
      store.moveEnvPoint(scene, track, paramId, selIndex, sel!.t, denorm(param, x));
    }
  }

  function remove() {
    if (selIndex < 0) return;
    store.removeEnvPoint(scene, track, paramId, selIndex);
    selT = null;
    notifyUndo(tl('Point deleted'), store);
  }

  const topLabel = $derived(fmt(param, param.max));
  const bottomLabel = $derived(fmt(param, param.min));
</script>

<section class="lane" aria-label={tl('Automation')} data-tour="automation">
  <header>
    <label class="pick">
      <span class="cap">{tl('Automation')}<Help article="automation" /></span>
      <select
        value={paramId}
        onchange={(e) => { chosen = { ...chosen, [track]: e.currentTarget.value }; selT = null; }}
      >
        {#each groups as g (g)}
          <optgroup label={tl(g)}>
            {#each params.filter((p) => p.group === g) as p (p.id)}
              <option value={p.id}>{hasCurve(p.id) ? '● ' : ''}{tl(p.label)}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </label>
    {#if pages > 1}
      <div class="pages" role="group" aria-label={tl('Curve page')}>
        {#each Array.from({ length: pages }, (_, i) => i) as i (i)}
          <button class:on={i === curPage} onclick={() => { page = i; selT = null; }} aria-label={tl('Steps {a}–{b}', { a: i * PAGE + 1, b: Math.min(len, (i + 1) * PAGE) })}>{i + 1}</button>
        {/each}
      </div>
    {/if}
  </header>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="area"
    class:off={!hasClip}
    bind:this={lane}
    bind:clientWidth={width}
    style:height="{H}px"
    role="application"
    aria-label={tl('Parameter curve')}
    tabindex="0"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <svg width={width} height={H} aria-hidden="true">
      {#each Array.from({ length: span }, (_, i) => i) as i (i)}
        <line x1={xOf(start + i)} x2={xOf(start + i)} y1="0" y2={H} class:beat={(start + i) % 4 === 0} />
      {/each}
      {#if line}
        <polyline points={line} />
        {#each points as p (p.t)}
          {#if p.t >= start && p.t <= start + span}
            <circle cx={xOf(p.t)} cy={yOf(p.v)} r={p.t === selT ? 8 : 6} class:sel={p.t === selT} />
          {/if}
        {/each}
      {/if}
      {#if playX >= 0}<line class="play" x1={playX} x2={playX} y1="0" y2={H} />{/if}
    </svg>
    <span class="end top">{topLabel}</span>
    <span class="end bottom">{bottomLabel}</span>
    {#if !hasClip}<span class="hint">{tl('Add a clip to this track first')}</span>{:else if !points.length}<span class="hint">{tl('Tap to place a point')}</span>{/if}
  </div>

  <div class="panel">
    <output class="val">{sel ? `${fmt(param, sel.v)} · ${tl('step {n}', { n: sel.t + 1 })}` : tl('No point selected')}</output>
    <div class="edit">
      <Slider
        label={tl('Value')}
        value={sel ? norm(param, sel.v) : 0}
        min={0}
        max={1}
        step={0.005}
        format={() => (sel ? fmt(param, sel.v) : '–')}
        onChange={(x) => { if (sel) store.moveEnvPoint(scene, track, paramId, selIndex, sel.t, denorm(param, x)); }}
      />
    </div>
    <div class="btns">
      <button class="danger" disabled={!sel} onclick={remove}>{tl('Delete point')}</button>
      <button class="danger" disabled={!points.length} onclick={() => { store.clearEnv(scene, track, paramId); selT = null; notifyUndo(tl('Curve cleared'), store); }}>{tl('Clear curve')}</button>
    </div>
  </div>
</section>

<style>
  .lane { margin-top: 12px; padding: 8px; background: var(--surface-1); border-radius: var(--r-panel); display: grid; gap: 8px; }
  header { display: flex; align-items: flex-end; gap: 8px; flex-wrap: wrap; }
  .pick { display: grid; gap: 2px; flex: 1 1 180px; min-width: 0; }
  .cap { display: flex; align-items: center; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  select { min-height: var(--ctl); font-size: var(--fs-title); background: var(--surface-2); color: var(--text-1); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 8px; width: 100%; }
  .pages { display: flex; gap: 4px; }
  .pages button, .btns button { min-height: var(--ctl); min-width: var(--ctl); font-size: var(--fs-body); background: var(--surface-2); color: var(--text-1); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .pages button.on { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .area { position: relative; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); touch-action: none; overflow: hidden; user-select: none; outline-offset: 2px; }
  .area.off { opacity: 0.6; }
  svg { display: block; position: absolute; inset: 0; pointer-events: none; }
  line { stroke: var(--surface-3); stroke-width: 1; }
  line.beat { stroke: var(--border); }
  line.play { stroke: var(--accent); stroke-width: 2; }
  polyline { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linejoin: round; }
  circle { fill: var(--accent); stroke: var(--surface-0); stroke-width: 2; }
  circle.sel { fill: var(--on); stroke: var(--accent); }
  .end { position: absolute; right: 6px; font-size: var(--fs-label); color: var(--text-2); pointer-events: none; }
  .end.top { top: 2px; }
  .end.bottom { bottom: 2px; }
  .hint { position: absolute; inset: 0; display: grid; place-items: center; font-size: var(--fs-body); color: var(--text-2); pointer-events: none; }
  .panel { display: grid; gap: 4px; min-height: 160px; align-content: start; }
  .val { font-size: var(--fs-body); min-height: 20px; color: var(--text-1); font-variant-numeric: tabular-nums; }
  .btns { display: flex; gap: 8px; }
  .btns button { flex: 1; }
  button:disabled { opacity: 0.4; }
</style>
