<script lang="ts" module>
  /** A column: an instrument. */
  export interface GridCol {
    id: string;
    name: string;
    color: string;
    /** one of many side by side (the drums, each by itself): narrower */
    slim?: boolean;
    /** muted or out of the solo: its clips are faint */
    dim?: boolean;
  }
  /** A row: a part of the song. */
  export interface GridScene { label: string; used: boolean; live: boolean; queued: boolean; /** ▶ starts from here */ current: boolean }
</script>

<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Thumb } from '../../simple';
  import Icon from '../Icon.svelte';

  /**
   * The clip grid: instruments across, scenes down, a key at the left of every row that starts all of it. It knows nothing of
   * projects: whoever uses it says what stands in a cell, so the same grid shows the project's clips and those of Live.
   * A tap plays, a hold asks for more, and colour is sound: a clip is dim until it plays.
   */
  interface Props {
    cols: GridCol[];
    rows: number;
    /** what stands above a column */
    head: Snippet<[number]>;
    headLabel: (c: number) => string;
    cellLabel: (c: number, s: number) => string;
    scene: (s: number) => GridScene;
    has: (c: number, s: number) => boolean;
    live: (c: number, s: number) => boolean;
    /** waits for its bar */
    queued: (c: number, s: number) => boolean;
    /** how far through its loop a playing clip is, 0..1 */
    progress: (c: number, s: number) => number;
    thumb?: (c: number, s: number) => Thumb[];
    /** a clip's own name and colour, where clips have them */
    title?: (c: number, s: number) => string;
    tint?: (c: number, s: number) => string | undefined;
    /** what reads on that colour while it plays */
    ink?: (c: number, s: number) => string | undefined;
    /** a ■ under each column, as Live has: whether it plays, or a stop waits for its bar */
    stops?: (c: number) => 'playing' | 'pending' | undefined;
    stopLabel?: (c: number) => string;
    onStop?: (c: number) => void;
    /** the clip whose actions are on screen */
    chosen: (c: number, s: number) => boolean;
    /** the row where a column's "+" stands */
    free?: (c: number) => number;
    playing: boolean;
    /** ■ was pressed: the clips stop at the end of the bar, not at once */
    stopping: boolean;
    onTap: (c: number, s: number) => void;
    onHold: (c: number, s: number) => void;
    onHead: (c: number) => void;
    onScene: (s: number) => void;
    onStopAll: () => void;
    onAdd?: () => void;
    /** where the grid was scrolled to: kept while another screen is open */
    at?: { x: number; y: number };
    /** px at the bottom that something floats over */
    foot?: number;
  }
  let { cols, rows, head, headLabel, cellLabel, scene, has, live, queued, progress, thumb, title, tint, ink, stops, stopLabel, onStop, chosen,
    free = () => -1, playing, stopping, onTap, onHold, onHead, onScene, onStopAll, onAdd, at, foot = 0 }: Props = $props();

  const scenes = $derived(Array.from({ length: rows }, (_, i) => i));

  // a tap is the click itself, so nothing can land on the screen it opens; a hold is a finger that stays where it is
  const HOLD_MS = 420;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let from = { x: 0, y: 0 };
  let held = false;
  function down(e: PointerEvent, c: number, s: number) {
    held = false;
    from = { x: e.clientX, y: e.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => { held = true; navigator.vibrate?.(12); onHold(c, s); }, HOLD_MS);
  }
  function move(e: PointerEvent) {
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) clearTimeout(timer);
  }
  const end = () => clearTimeout(timer);
  function click(e: MouseEvent, c: number, s: number) {
    if (held && e.detail !== 0) { held = false; return; }
    onTap(c, s);
  }

  let el: HTMLDivElement | undefined = $state();
  onMount(() => {
    if (el && at) el.scrollTo(at.x, at.y);
    return end;
  });
  /** Bring a cell into sight, clear of the heads and of what floats at the bottom. */
  export function show(c: number, s: number) {
    const cell = el?.querySelector<HTMLElement>(`[data-cell="${c}:${s}"]`);
    if (!el || !cell) return;
    const box = el.getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    const top = box.top + HEAD;
    const bottom = box.bottom - foot;
    const dy = r.top < top ? r.top - top - 4 : r.bottom > bottom ? r.bottom - bottom + 4 : 0;
    const dx = r.left < box.left + RAIL ? r.left - box.left - RAIL : r.right > box.right ? r.right - box.right : 0;
    if (dx || dy) el.scrollBy({ left: dx, top: dy, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const HEAD = 48;
  const RAIL = 44;
</script>

<div class="grid" data-tour="simple-grid" bind:this={el} onscroll={() => { if (at && el) { at.x = el.scrollLeft; at.y = el.scrollTop; } }}
  style:--n={cols.length} style:--foot={`${foot}px`} class:many={cols.length > 4} class:noadd={!onAdd}>
  <div class="cols">
    <!-- the rail: every row is a part of the song; its key plays the whole row, ■ stops every clip -->
    <div class="rail">
      <button class="corner" class:pending={stopping} disabled={!playing} onclick={onStopAll} aria-label={tl('Stop all clips')}><Icon name="stop" size={18} /></button>
      {#each scenes as s}
        {@const row = scene(s)}
        <button class="scene" data-tour={s === 0 ? 'simple-rail' : undefined} class:used={row.used} class:live={row.live} class:queued={row.queued} class:current={row.current}
          onclick={() => onScene(s)} aria-label={row.label}>
          <span class="num">{s + 1}</span><Icon name="play" size={12} />
        </button>
      {/each}
      {#if stops}<span class="corner-foot" aria-hidden="true"></span>{/if}
    </div>

    {#each cols as c, ci (c.id)}
      <div class="col" class:slim={c.slim} class:dim={c.dim} style:--c={c.color}>
        <button class="head" data-tour={ci === 0 ? 'simple-head' : undefined} onclick={() => onHead(ci)} aria-label={headLabel(ci)}>
          {@render head(ci)}
          <span class="nm">{c.name}</span>
        </button>
        {#each scenes as s}
          {@const full = has(ci, s)}
          <button
            class="cell"
            class:has={full}
            class:live={live(ci, s)}
            class:queued={queued(ci, s)}
            class:chosen={chosen(ci, s)}
            data-cell="{ci}:{s}"
            style:--c={tint?.(ci, s)}
            style:--on-track={ink?.(ci, s)}
            aria-label={cellLabel(ci, s)}
            onpointerdown={(e) => down(e, ci, s)}
            onpointermove={move}
            onpointerup={end}
            onpointercancel={end}
            onpointerleave={end}
            oncontextmenu={(e) => e.preventDefault()}
            onclick={(e) => click(e, ci, s)}
          >
            {#if full}
              {#if thumb}
                <svg class="thumb" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {#each thumb(ci, s) as b}<rect x={b.x * 100} y={b.y * 100 - 4} width={Math.max(1.6, b.w * 100 - 1)} height="8" />{/each}
                </svg>
              {/if}
              {#if title}<span class="title">{title(ci, s)}</span>{/if}
              {#if live(ci, s)}<i class="prog" style:width={`${progress(ci, s) * 100}%`}></i>{/if}
            {:else if s === free(ci)}
              <span class="plus" aria-hidden="true">+</span>
            {/if}
          </button>
        {/each}
        {#if stops}
          {@const now = stops(ci)}
          <button class="halt" class:playing={now === 'playing'} class:pending={now === 'pending'} onclick={() => onStop?.(ci)} aria-label={stopLabel?.(ci)}>
            <Icon name="stop" size={14} />
          </button>
        {/if}
      </div>
    {/each}

    {#if onAdd}
      <button class="add" data-tour="simple-add" onclick={onAdd} aria-haspopup="dialog" aria-label={tl('Add an instrument')}><span aria-hidden="true">+</span></button>
    {/if}
  </div>
</div>

<style>
  .grid {
    flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; background: var(--surface-0);
    --head: 48px; --row: 72px; --rail: 44px; --add: 44px; --halt: 44px;
    /* up to four instruments fill the screen exactly; with more, the next one peeks in, so it is clear the grid goes on */
    --col: max(68px, min(128px, (var(--w, 100vw) - var(--rail) - var(--add)) / var(--n)));
  }
  .grid.noadd { --add: 0px; }
  .grid.many { --col: max(68px, min(128px, (var(--w, 100vw) - var(--rail)) / 4.45)); }
  /* sideways: shorter rows, so four of them fit a phone's 300 px */
  @media (orientation: landscape) and (max-height: 500px) { .grid { --row: 62px; --col: max(84px, min(128px, (var(--w, 100vw) - var(--rail) - var(--add) - var(--side, 84px)) / var(--n))); } }
  .cols { display: flex; width: max-content; min-width: 100%; padding-bottom: var(--foot); }

  .rail { position: sticky; left: 0; z-index: 4; flex: 0 0 var(--rail); display: flex; flex-direction: column; background: var(--surface-0); }
  .rail button { width: var(--rail); padding: 0; border-radius: 0; background: transparent; }
  .rail .corner { position: sticky; top: 0; z-index: 5; flex: 0 0 var(--head); display: grid; place-items: center; background: var(--surface-0); }
  .corner.pending { color: var(--now); animation: blink .5s steps(2, jump-none) infinite; }
  .scene { flex: 0 0 var(--row); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: var(--text-2); }
  .scene .num { font-size: var(--fs-label); }
  .scene :global(svg) { opacity: .5; }
  .scene.used { color: var(--text-1); }
  .scene.used :global(svg) { opacity: 1; }
  /* the row ▶ starts from: a light at its edge, amber while it plays */
  .scene { box-shadow: inset 0 0 0 0 var(--now); }
  .scene.current { box-shadow: inset 3px 0 0 var(--text-1); }
  .scene.live { box-shadow: inset 3px 0 0 var(--now); }
  .scene.queued { color: var(--now); animation: blink .5s steps(2, jump-none) infinite; }

  .col { flex: 0 0 var(--col); min-width: 0; display: flex; flex-direction: column; }
  .col.dim .cell, .col.dim .head { opacity: .45; }
  /* Live's clip stop row: stays at the bottom while the scenes scroll */
  .halt, .corner-foot { position: sticky; bottom: var(--foot, 0px); z-index: 2; flex: 0 0 var(--halt); min-height: 0; padding: 0; border: 0; border-radius: 0; background: var(--surface-0); display: grid; place-items: center; }
  .halt { color: var(--text-3); }
  .halt.playing { color: var(--text-1); }
  .halt.pending { color: var(--now); animation: blink .5s steps(2, jump-none) infinite; }
  /* the six drums of a kit fit a phone side by side: a hit needs less room than a melody */
  .col.slim { flex-basis: clamp(50px, calc((var(--w, 100vw) - var(--rail)) / 6), 80px); }
  .head {
    position: sticky; top: 0; z-index: 2; flex: 0 0 var(--head); min-height: 0; min-width: 0; padding: 0 2px; border-radius: 0; background: var(--surface-0); color: var(--c);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  }
  .nm { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-caption); line-height: 1.15; color: var(--text-2); }
  .slim .nm { letter-spacing: -.03em; }

  .cell {
    position: relative; flex: 0 0 var(--row); min-width: 0; padding: 0; border: 0; border-radius: 0; background: none; overflow: hidden; color: var(--text-2);
    touch-action: pan-x pan-y; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none;
  }
  /* the key itself stands 2 px inside its slot: the slot is the target, with no dead gap between two of them */
  .cell::before { content: ''; position: absolute; inset: 2px; border-radius: 8px; background: var(--surface-1); }
  .cell.has::before { background: color-mix(in srgb, var(--c) 30%, var(--surface-1)); }
  .cell.live::before { background: var(--c); }
  .cell:active::before { background: color-mix(in srgb, var(--c) 60%, var(--surface-1)); }
  .cell.live:active::before { background: var(--c); }
  .cell::after { content: ''; position: absolute; inset: 2px; border-radius: 8px; pointer-events: none; }
  .cell.chosen::after { box-shadow: inset 0 0 0 2px var(--text-1); }
  .cell.queued::after { box-shadow: inset 0 0 0 4px var(--now); animation: blink .5s steps(2, jump-none) infinite; }
  @keyframes blink { 50% { opacity: .25; } }
  @media (prefers-reduced-motion: reduce) { .cell.queued::after, .scene.queued, .corner.pending, .halt.pending { animation: none; } }
  .thumb { position: absolute; inset: 12px 8px 14px; width: calc(100% - 16px); height: calc(100% - 26px); }
  .thumb rect { fill: var(--c); }
  .live .thumb rect { fill: var(--on-track); opacity: .72; }
  .title { position: absolute; left: 8px; right: 6px; top: 8px; text-align: left; font-size: var(--fs-caption); line-height: 1.2; color: var(--text-1); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .live .title { color: var(--on-track); }
  .prog { position: absolute; left: 2px; bottom: 2px; height: 5px; max-width: calc(100% - 4px); border-radius: 0 0 0 8px; background: var(--on-track); opacity: .6; }
  .plus { position: relative; font-size: var(--fs-display); font-weight: 400; line-height: 1; }

  .add { position: sticky; top: 0; flex: 0 0 var(--add); align-self: flex-start; min-height: var(--head); padding: 0; border-radius: 0; background: transparent; color: var(--text-2); font-size: var(--fs-display); line-height: 1; }
</style>
