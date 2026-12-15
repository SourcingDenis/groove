<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { isDesktop } from './layout.svelte';
  import { densityFor } from './layout';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { arrBars, blockAt, blockEnd, clipBars, loopBetween, MAX_BARS, validLoop } from '../arrangement';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
  }
  let { project, store, engine, pos, playing }: Props = $props();

  const NAME_W = 56;
  let brush = $state(0);
  let sel = $state<{ track: number; start: number } | null>(null);
  let note = $state('');

  const arr = $derived(project.arr);
  const total = $derived(arrBars(arr));
  /** the timeline's width and one bar's width (with its 1px line), measured so the grid fills the panel */
  let scrollW = $state(0);
  let cellW = $state(0);
  const fit = $derived(cellW > 0 ? Math.floor((scrollW - 2 - NAME_W) / cellW) : 0);
  /** columns shown: the arrangement plus room to add, at least a screenful */
  const cols = $derived(Math.min(MAX_BARS, Math.max(12, fit, total + 4)));
  const selBlock = $derived(sel ? arr.find((b) => b.track === sel!.track && b.start === sel!.start) : undefined);
  const nowBar = $derived(playing && project.mode === 'arrangement' ? pos.bar : -1);
  const scene = (i: number) => `${i + 1} · ${project.patterns[i]?.name ?? ''}`;

  function tapCell(track: number, bar: number) {
    note = '';
    const b = blockAt(arr, track, bar);
    if (b) { sel = { track, start: b.start }; return; }
    const pt = project.patterns[brush];
    if (!pt?.has[track]) {
      note = tl('Scene {n} has no clip on {name}.', { n: brush + 1, name: project.tracks[track].name });
      sel = null;
      return;
    }
    store.arrPlace({ track, scene: brush, start: bar, bars: clipBars(pt, track) });
    sel = { track, start: bar };
  }

  function move(d: number) {
    if (!selBlock) return;
    const { track, start, bars } = selBlock;
    const to = Math.max(0, Math.min(MAX_BARS - bars, start + d));
    store.arrMove(track, start, d);
    sel = { track, start: to };
  }

  function duplicate() {
    if (!selBlock) return;
    const copy = { ...selBlock };
    const at = blockEnd(copy);
    if (at >= MAX_BARS) return;
    store.arrPlace({ ...copy, start: at });
    sel = { track: copy.track, start: at };
  }

  function remove() {
    if (!selBlock) return;
    store.arrRemove(selBlock.track, selBlock.start);
    notifyUndo(tl('Block deleted'), store);
    sel = null;
  }

  function append() {
    note = '';
    const at = store.arrAppendScene(brush);
    if (at < 0) note = tl('Nothing to add: the scene is empty or the timeline is full.');
  }

  // --- dragging the selected block: the body moves it, the last bar's right edge stretches it ---
  const CELL = $derived((densityFor(isDesktop()) === 'pointer' ? 24 : 44) + 1); // --ctl cell + 1 px gap
  const EDGE = 14;
  let drag = $state<{ track: number; start: number; bars: number; x0: number; resize: boolean; d: number; id: number } | null>(null);
  let dragged = false;
  const ghost = $derived.by(() => {
    if (!drag || !drag.d) return null;
    if (drag.resize) return { track: drag.track, start: drag.start, bars: Math.max(1, Math.min(MAX_BARS - drag.start, drag.bars + drag.d)) };
    return { track: drag.track, start: Math.max(0, Math.min(MAX_BARS - drag.bars, drag.start + drag.d)), bars: drag.bars };
  });
  const inGhost = (track: number, bar: number) => !!ghost && ghost.track === track && bar >= ghost.start && bar < ghost.start + ghost.bars;

  function dragStart(e: PointerEvent, track: number, bar: number) {
    const b = blockAt(arr, track, bar);
    if (!b || !sel || sel.track !== track || sel.start !== b.start) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const resize = bar === blockEnd(b) - 1 && e.clientX > r.right - EDGE;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { track, start: b.start, bars: b.bars, x0: e.clientX, resize, d: 0, id: e.pointerId };
    dragged = false;
  }
  function dragMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = Math.round((e.clientX - drag.x0) / CELL);
    if (d !== drag.d) { drag = { ...drag, d }; dragged = true; }
  }
  function dragEnd(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const g = ghost;
    const { track, start } = drag;
    drag = null;
    if (!g) return;
    store.arrSet(track, start, g.start, g.bars);
    sel = { track, start: g.start };
  }
  function cellClick(track: number, bar: number) {
    if (dragged) { dragged = false; return; }
    tapCell(track, bar);
  }

  // --- loop range: drag across the bar numbers; a tap clears it ---
  const loop = $derived(validLoop(project.arrLoop));
  let loopFrom = $state<number | null>(null);
  let loopTo = $state(0);
  const loopShown = $derived(loopFrom !== null ? loopBetween(loopFrom, loopTo) : loop);
  const inLoop = (bar: number) => !!loopShown && bar >= loopShown.start && bar < loopShown.start + loopShown.bars;
  function barAt(e: PointerEvent): number | null {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const v = el?.closest<HTMLElement>('[data-bar]')?.dataset.bar;
    return v === undefined ? null : Number(v);
  }
  function loopDown(e: PointerEvent, bar: number) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    loopFrom = bar;
    loopTo = bar;
  }
  function loopMove(e: PointerEvent) {
    if (loopFrom === null) return;
    const b = barAt(e);
    if (b !== null) loopTo = b;
  }
  function loopUp() {
    if (loopFrom === null) return;
    const from = loopFrom;
    loopFrom = null;
    if (from === loopTo) {
      if (loop) store.arrSetLoop(null);
      else note = tl('Drag across the bar numbers to loop part of the arrangement.');
      return;
    }
    store.arrSetLoop(loopBetween(from, loopTo));
    note = '';
  }

  // --- recording Session launches onto the timeline ---
  let recArr = $state(false);
  $effect(() => { recArr = engine.recordingArrangement; });
  function toggleRecArr() {
    recArr = !recArr;
    engine.setArrangementRecord(recArr);
    if (recArr && project.mode === 'arrangement') store.setMode('session');
  }

  function toggleMode() {
    if (project.mode === 'arrangement') { store.setMode('session'); return; }
    store.setMode('arrangement');
    if (!playing) void engine.play('current');
  }
</script>

<section class="arr">
  <div class="bar">
    <button class="mode" class:sel={project.mode === 'arrangement'} aria-pressed={project.mode === 'arrangement'} disabled={!arr.length} onclick={toggleMode}>
      {project.mode === 'arrangement' ? tl('Arrangement: on') : tl('Arrangement: off')}
    </button>
    <span class="dim">{total ? tl('{n} bars', { n: total }) : tl('empty')}</span>
    <button class="recarr" class:on={recArr} aria-pressed={recArr} onclick={toggleRecArr}><Icon name="record" /> {tl('Record launches')}</button>
    <button class="clear danger" disabled={!arr.length} onclick={() => { store.arrClear(); sel = null; notifyUndo(tl('Arrangement cleared'), store); }}>{tl('Clear')}</button>
  </div>
  {#if recArr}<p class="hint rec-hint">{playing ? tl('Recording: clips you launch in Clips are written here bar by bar, from bar 1.') : tl('Press Play and launch clips in Clips: they are written here bar by bar, from bar 1.')}</p>{/if}

  <div class="brush" role="group" aria-label={tl('Scene to place')}>
    <button aria-label={tl('Previous scene')} disabled={brush <= 0} onclick={() => (brush = Math.max(0, brush - 1))}><Icon name="left" /></button>
    <span class="scene">{scene(brush)}</span>
    <button aria-label={tl('Next scene')} disabled={brush >= project.patterns.length - 1} onclick={() => (brush = Math.min(project.patterns.length - 1, brush + 1))}><Icon name="right" /></button>
    <button class="add" onclick={append}>{tl('+ Add to end')}</button>
  </div>

  <div class="scroller" role="grid" aria-label={tl('Arrangement timeline')} bind:clientWidth={scrollW}>
    <div class="grid" style:grid-template-columns="{NAME_W}px repeat({cols}, minmax(var(--cell), 1fr))">
      <i class="probe" aria-hidden="true" bind:clientWidth={cellW}></i>
      <span class="corner"></span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        <span class="num" class:now={bar === nowBar} class:loop={inLoop(bar)} data-bar={bar}
          role="button" tabindex="-1" aria-label={tl('Bar {bar}: drag to set the loop', { bar: bar + 1 })}
          onpointerdown={(e) => loopDown(e, bar)} onpointermove={loopMove} onpointerup={loopUp} onpointercancel={() => (loopFrom = null)}>{bar + 1}</span>
      {/each}
      {#each project.tracks as tr, track (track)}
        <span class="name" style:--c="var(--clip-{tr.color})">{tr.name}</span>
        {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
          {@const b = blockAt(arr, track, bar)}
          <button
            class="cell"
            class:blk={!!b}
            class:first={b && b.start === bar}
            class:last={b && blockEnd(b) - 1 === bar}
            class:sel={b && sel && sel.track === track && sel.start === b.start}
            class:ghost={inGhost(track, bar)}
            class:dragging={!!drag && b && drag.track === track && drag.start === b.start}
            class:grab={b && sel && sel.track === track && sel.start === b.start}
            class:now={bar === nowBar}
            style:--c="var(--clip-{tr.color})"
            aria-label={b ? tl('{name}, scene {n}, bar {bar}', { name: tr.name, n: b.scene + 1, bar: bar + 1 }) : tl('{name}, bar {bar}: empty', { name: tr.name, bar: bar + 1 })}
            onclick={() => cellClick(track, bar)}
            onpointerdown={(e) => dragStart(e, track, bar)}
            onpointermove={dragMove}
            onpointerup={dragEnd}
            onpointercancel={() => (drag = null)}
          >{#if b && b.start === bar}{b.scene + 1}{/if}</button>
        {/each}
      {/each}
    </div>
  </div>

  <div class="panel">
    {#if selBlock}
      <output class="what">{project.tracks[selBlock.track].name} · {scene(selBlock.scene)} · {tl('bars {a}–{b}', { a: selBlock.start + 1, b: blockEnd(selBlock) })}</output>
      <div class="btns">
        <button aria-label={tl('Earlier scene')} onclick={() => store.arrSetScene(selBlock.track, selBlock.start, selBlock.scene - 1)} disabled={selBlock.scene <= 0}>{tl('Scene')} −</button>
        <button aria-label={tl('Later scene')} onclick={() => store.arrSetScene(selBlock.track, selBlock.start, selBlock.scene + 1)} disabled={selBlock.scene >= project.patterns.length - 1}>{tl('Scene')} +</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars - 1); }} disabled={selBlock.bars <= 1}>{tl('Length')} −</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars + 1); }} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Length')} +</button>
        <button aria-label={tl('Move earlier')} onclick={() => move(-1)} disabled={selBlock.start <= 0}><Icon name="left" /></button>
        <button aria-label={tl('Move later')} onclick={() => move(1)} disabled={blockEnd(selBlock) >= MAX_BARS}><Icon name="right" /></button>
        <button onclick={duplicate} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Duplicate')}</button>
        <button class="danger" onclick={remove}>{tl('Delete')}</button>
      </div>
    {:else}
      {#if note}<p class="hint">{note}</p>{/if}<Help text={tl('Tap an empty bar to place the chosen scene’s clip there. Tap a block to edit it, then drag it to move or drag its right edge to stretch it.')} />
    {/if}
  </div>
</section>

<style>
  .arr { --cell: var(--ctl); display: flex; flex-direction: column; gap: 6px; }
  .bar, .brush { display: flex; gap: 6px; align-items: center; }
  .bar button, .brush button, .btns button { min-height: var(--ctl); min-width: var(--ctl); padding: 0 10px; font-size: var(--fs-body); }
  .mode { flex: 1; }
  .mode.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .dim { color: var(--text-2); font-size: var(--fs-label); }
  .scene { flex: 1 1 auto; max-width: 16em; min-width: 0; text-align: center; font-size: var(--fs-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .add { white-space: nowrap; margin-left: auto; }
  .scroller { overflow-x: auto; overscroll-behavior-x: contain; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface-1); }
  .grid { position: relative; display: grid; width: max-content; min-width: 100%; gap: 1px; background: var(--border); }
  /* one bar plus its grid line, measured to fill the panel with bars */
  .probe { position: absolute; visibility: hidden; width: calc(var(--cell) + 1px); height: 0; }
  .grid > * { background: var(--surface-1); }
  .corner, .name { position: sticky; left: 0; z-index: 1; }
  .name { display: flex; align-items: center; padding: 0 4px; height: var(--cell); font-size: var(--fs-label); border-left: 4px solid var(--c); overflow: hidden; white-space: nowrap; }
  .num { display: grid; place-items: center; height: 28px; font-size: var(--fs-label); color: var(--text-2); }
  .num { touch-action: none; cursor: col-resize; user-select: none; -webkit-user-select: none; }
  .num.loop { background: color-mix(in srgb, var(--accent) 35%, var(--surface-1)); color: var(--text-1); }
  .num.now { background: var(--selected); color: var(--on-selected); }
  .cell.grab { touch-action: none; cursor: grab; }
  .cell.grab.last { box-shadow: inset -5px 0 0 rgba(0, 0, 0, 0.35); cursor: ew-resize; }
  .cell.dragging { opacity: 0.45; }
  .cell.ghost { outline: 2px dashed var(--on); outline-offset: -2px; }
  .recarr { white-space: nowrap; }
  .recarr.on { background: var(--record); border-color: var(--record); color: var(--on-record); }
  .rec-hint { color: var(--danger); }
  .cell { height: var(--cell); width: 100%; min-width: var(--cell); padding: 0; border: 0; border-radius: 0; background: var(--surface-1); font-size: var(--fs-label); color: var(--on-track); font-weight: 600; }
  .cell.blk { background: var(--c); }
  .cell.blk:not(.last) { margin-right: -1px; }
  .cell.now:not(.blk) { background: var(--surface-2); }
  .cell.now.blk { filter: brightness(1.25); }
  .cell.sel { outline: 3px solid var(--on); outline-offset: -3px; z-index: 0; }
  .panel { min-height: 140px; display: flex; flex-direction: column; gap: 6px; }
  .what { font-size: var(--fs-body); }
  .btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  button:disabled { opacity: 0.4; }
</style>
