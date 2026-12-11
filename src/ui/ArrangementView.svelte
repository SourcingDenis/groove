<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { arrBars, blockAt, blockEnd, clipBars, MAX_BARS } from '../arrangement';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
  }
  let { project, store, engine, pos, playing }: Props = $props();

  let brush = $state(0);
  let sel = $state<{ track: number; start: number } | null>(null);
  let note = $state('');

  const arr = $derived(project.arr);
  const total = $derived(arrBars(arr));
  /** columns shown: the arrangement plus room to add, at least a screenful */
  const cols = $derived(Math.min(MAX_BARS, Math.max(12, total + 4)));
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
    sel = null;
  }

  function append() {
    note = '';
    const at = store.arrAppendScene(brush);
    if (at < 0) note = tl('Nothing to add: the scene is empty or the timeline is full.');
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
    <button class="clear" disabled={!arr.length} onclick={() => { store.arrClear(); sel = null; }}>{tl('Clear')}</button>
  </div>

  <div class="brush" role="group" aria-label={tl('Scene to place')}>
    <button aria-label={tl('Previous scene')} disabled={brush <= 0} onclick={() => (brush = Math.max(0, brush - 1))}>◀</button>
    <span class="scene">{scene(brush)}</span>
    <button aria-label={tl('Next scene')} disabled={brush >= project.patterns.length - 1} onclick={() => (brush = Math.min(project.patterns.length - 1, brush + 1))}>▶</button>
    <button class="add" onclick={append}>{tl('+ Add to end')}</button>
  </div>

  <div class="scroller" role="grid" aria-label={tl('Arrangement timeline')}>
    <div class="grid" style:grid-template-columns="56px repeat({cols}, 44px)">
      <span class="corner"></span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        <span class="num" class:now={bar === nowBar}>{bar + 1}</span>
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
            class:now={bar === nowBar}
            style:--c="var(--clip-{tr.color})"
            aria-label={b ? tl('{name}, scene {n}, bar {bar}', { name: tr.name, n: b.scene + 1, bar: bar + 1 }) : tl('{name}, bar {bar}: empty', { name: tr.name, bar: bar + 1 })}
            onclick={() => tapCell(track, bar)}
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
        <button aria-label={tl('Move earlier')} onclick={() => move(-1)} disabled={selBlock.start <= 0}>◀</button>
        <button aria-label={tl('Move later')} onclick={() => move(1)} disabled={blockEnd(selBlock) >= MAX_BARS}>▶</button>
        <button onclick={duplicate} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Duplicate')}</button>
        <button class="danger" onclick={remove}>{tl('Delete')}</button>
      </div>
    {:else}
      <p class="hint">{note || tl('Tap an empty bar to place the chosen scene’s clip there. Tap a block to edit it.')}</p>
    {/if}
  </div>
</section>

<style>
  .arr { display: flex; flex-direction: column; gap: 6px; }
  .bar, .brush { display: flex; gap: 6px; align-items: center; }
  .bar button, .brush button, .btns button { min-height: 44px; min-width: 44px; padding: 0 10px; font-size: 14px; }
  .mode { flex: 1; }
  .mode.sel { background: var(--accent); color: #000; border-color: var(--accent); }
  .dim { color: var(--dim); font-size: 13px; }
  .scene { flex: 1; min-width: 0; text-align: center; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .add { white-space: nowrap; }
  .scroller { overflow-x: auto; overscroll-behavior-x: contain; border: 1px solid var(--line); border-radius: var(--r-panel); background: var(--panel); }
  .grid { display: grid; width: max-content; gap: 1px; background: var(--line); }
  .grid > * { background: var(--panel); }
  .corner, .name { position: sticky; left: 0; z-index: 1; }
  .name { display: flex; align-items: center; padding: 0 4px; height: 44px; font-size: 13px; border-left: 4px solid var(--c); overflow: hidden; white-space: nowrap; }
  .num { display: grid; place-items: center; height: 28px; font-size: 13px; color: var(--dim); }
  .num.now { background: var(--accent); color: #000; }
  .cell { height: 44px; width: 44px; padding: 0; border: 0; border-radius: 0; background: var(--panel); font-size: 13px; color: #000; font-weight: 600; }
  .cell.blk { background: var(--c); }
  .cell.blk:not(.last) { margin-right: -1px; }
  .cell.now:not(.blk) { background: var(--panel-2); }
  .cell.now.blk { filter: brightness(1.25); }
  .cell.sel { outline: 3px solid var(--hit); outline-offset: -3px; z-index: 0; }
  .panel { min-height: 140px; display: flex; flex-direction: column; gap: 6px; }
  .what { font-size: 14px; }
  .btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .hint { margin: 0; font-size: 13px; color: var(--dim); }
  button:disabled { opacity: 0.4; }
</style>
