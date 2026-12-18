<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { isPoly, LENGTHS, type Project } from '../../model';
  import { addNote, clampLen, gridLevel, noteAt, rects, removePitch, rulerLabel } from '../../pianoroll';
  import { anchorScroll, canStretch, clipLen, fitRows, hasClip, pinchZoom, rollRows, type Column, type RollRow } from '../../simple';
  import type { Store } from '../../store/store';
  import { onMount, tick, untrack } from 'svelte';
  import { gen, type Ghost } from './gen.svelte';
  import { notifyUndo } from '../toast.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    col: Column;
    scene: number;
    /** hold on a note: the full step editor */
    onStep: (track: number, step: number) => void;
    /** a generated take, drawn dashed over the clip until it is kept or dropped */
    ghost?: Ghost | null;
  }
  let { project, store, engine, pos, playing, col, scene, onStep, ghost = null }: Props = $props();

  const ROW = 44;
  const LABEL_W = 44;
  const RULER_H = 30;

  const pt = $derived(project.patterns[scene]);
  // a take longer than the clip shows at its own length until it is written
  const total = $derived(Math.max(clipLen(project, col, scene), (ghost?.bars ?? 0) * 16));
  let fit = $state(false);
  // the pitch window moves by octaves; it starts around the notes already there
  let shift = $state(0);
  // pitches of the generated take: the window stretches to show them, off-key ones get a row of their own
  const ghostPitches = $derived(ghost ? [...new Set(ghost.parts.flatMap((g) => g.hits.flatMap((h) => h.notes)))] : []);
  const allRows = $derived.by(() => {
    const base = rollRows(project, col, scene, true);
    if (base[0]?.note === null || project.tracks[col.tracks[0]].kind === 'sampler') return base;
    if (!shift && !ghostPitches.length) return base;
    const notes = base.map((r) => r.note as number);
    let lo = Math.min(...notes) + shift * 12;
    let hi = Math.max(...notes) + shift * 12;
    if (ghostPitches.length) { lo = Math.min(lo, ...ghostPitches); hi = Math.max(hi, ...ghostPitches); }
    return rollRows(project, col, scene, true, [Math.max(0, lo), Math.min(127, hi)], ghostPitches);
  });
  const rows = $derived.by(() => {
    if (!fit) return allRows;
    // the whole clip: from the highest to the lowest note (the take's too), one row of air each side
    const kept = new Set(fitRows(project, allRows, scene));
    const idx = allRows.flatMap((r, i) => (kept.has(r) || (r.note !== null && ghostPitches.includes(r.note)) ? [i] : []));
    if (!idx.length || allRows[0]?.note === null || (!ghost && !hasClip(project, col, scene))) return allRows;
    return allRows.slice(Math.max(0, Math.min(...idx) - 1), Math.min(allRows.length, Math.max(...idx) + 2));
  });
  const lenOf = (t: number) => Math.max(1, Math.min(pt.trackLen[t] ?? pt.length, pt.length));
  const melodic = $derived(col.kind !== 'beat' && project.tracks[col.tracks[0]].kind !== 'sampler');

  // cells fill the screen width for one bar; longer clips scroll sideways
  let width = $state(360);
  // ⤢ the whole clip on screen: the loop fits the width, the rows share the height
  let height = $state(400);
  // two fingers on the roll stretch the time axis: zoom 1 is one bar across the screen
  let zoom = $state(1);
  const CELL_MIN = 10;
  const CELL_MAX = 96;
  const baseW = $derived(Math.max(20, Math.floor((width - LABEL_W) / 16)));
  const cellW = $derived(fit ? Math.max(10, Math.floor((width - LABEL_W) / total)) : Math.min(CELL_MAX, Math.max(CELL_MIN, Math.round(baseW * zoom))));
  const ROW_H = $derived(fit ? Math.min(200, Math.max(28, Math.floor((height - RULER_H) / Math.max(1, rows.length)))) : ROW);

  /** every edit goes to this scene: the store edits the current one */
  function focus() {
    if (project.current !== scene) store.selectPattern(scene);
  }

  // --- what is drawn ---
  interface Bar { row: number; step: number; len: number; vel: number }
  const bars = $derived.by(() => {
    const out: Bar[] = [];
    rows.forEach((r, i) => {
      const row = pt.steps[r.track];
      if (r.note === null) {
        for (let s = 0; s < lenOf(r.track); s++) if (row[s]?.on) out.push({ row: i, step: s, len: 1, vel: row[s].vel ?? 0.9 });
      } else {
        for (const b of rects(row, lenOf(r.track))) if (b.pitch === r.note) out.push({ row: i, step: b.step, len: b.len, vel: row[b.step].vel ?? 0.9 });
      }
    });
    return out;
  });
  const ghostBars = $derived.by(() => {
    const out: Bar[] = [];
    if (!ghost) return out;
    rows.forEach((r, i) => {
      for (const g of ghost!.parts) {
        if (g.track !== r.track) continue;
        for (const h of g.hits) {
          if (h.step >= total) continue;
          if (r.note === null || h.notes.includes(r.note)) out.push({ row: i, step: h.step, len: r.note === null ? 1 : Math.max(1, Math.min(h.len, total - h.step)), vel: h.vel });
        }
      }
    });
    return out;
  });
  // a new take scrolls into view
  $effect(() => {
    const g = ghostBars;
    if (!g.length || !scroller) return;
    const top = Math.min(...g.map((b) => b.row)) * ROW_H;
    const bottom = (Math.max(...g.map((b) => b.row)) + 1) * ROW_H;
    const view = scroller.clientHeight - RULER_H;
    void tick().then(() => {
      if (!scroller) return;
      const st = scroller.scrollTop;
      if (top < st || bottom > st + view) scroller.scrollTop = Math.max(0, bottom - top > view ? top - ROW_H : (top + bottom) / 2 - view / 2);
    });
  });
  // when a take is written (or dropped) the roll goes back to the clip's notes
  let hadGhost = false;
  $effect(() => {
    const has = !!ghost;
    if (has) { hadGhost = true; return; }
    if (!hadGhost) return;
    hadGhost = false;
    const rowsWithNotes = untrack(() => bars.map((b) => b.row));
    void tick().then(() => {
      if (!scroller || !rowsWithNotes.length) return;
      scroller.scrollTop = Math.max(0, (Math.min(...rowsWithNotes) - 1) * ROW_H);
    });
  });
  const head = $derived.by(() => {
    if (!playing) return -1;
    const st = col.tracks.map((t) => pos.tracks[t]).find((x) => x?.clip === scene);
    return st && st.pos >= 0 ? st.pos % total : -1;
  });

  // --- touching the roll: tap adds or removes, drag right stretches, hold opens the step ---
  const HOLD_MS = 450;
  let drag: { row: RollRow; step: number; x: number; y: number; moved: boolean; created: boolean; hit: boolean; timer: ReturnType<typeof setTimeout> | null; held: boolean } | null = null;
  let surface: HTMLDivElement | undefined = $state();

  function cell(e: PointerEvent) {
    const r = surface!.getBoundingClientRect();
    return { step: Math.floor((e.clientX - r.left) / cellW), row: Math.floor((e.clientY - r.top) / ROW_H) };
  }
  const isOn = (r: RollRow, step: number) => {
    const row = pt.steps[r.track];
    if (r.note === null) return !!row[step]?.on;
    return !!noteAt(row, lenOf(r.track), step, r.note);
  };
  function start(r: RollRow, step: number) {
    if (r.note === null) return step;
    return noteAt(pt.steps[r.track], lenOf(r.track), step, r.note)?.step ?? step;
  }

  function add(r: RollRow, step: number) {
    focus();
    if (r.note === null) store.toggleStep(r.track, step);
    else store.setStep(r.track, step, addNote(pt.steps[r.track], step, r.note, 1, isPoly(project.tracks[r.track].kind)));
    void engine.audition(r.track, r.note === null ? [] : [r.note]);
  }
  function remove(r: RollRow, step: number) {
    focus();
    if (r.note === null) store.toggleStep(r.track, step);
    else store.setStep(r.track, step, removePitch(pt.steps[r.track][step], r.note));
  }

  // nothing changes on touch-down, so a finger that scrolls the rows leaves the clip alone
  function down(e: PointerEvent) {
    if (!surface || pinch) return;
    const { step, row } = cell(e);
    const r = rows[row];
    if (!r || step < 0 || step >= lenOf(r.track)) return;
    const hit = isOn(r, step);
    const at = start(r, step);
    const timer = hit
      ? setTimeout(() => {
          if (!drag || drag.moved) return;
          drag.held = true;
          navigator.vibrate?.(12);
          focus();
          onStep(r.track, at);
        }, HOLD_MS)
      : null;
    drag = { row: r, step: at, x: e.clientX, y: e.clientY, moved: false, created: false, hit, timer, held: false };
  }
  function move(e: PointerEvent) {
    if (!drag || drag.held) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { release(); return; } // scrolling the rows
      if (Math.abs(dx) < 10) return;
      drag.moved = true;
      if (drag.timer) clearTimeout(drag.timer);
      // only notes stretch: a sideways drag on a drum row does nothing
      if (drag.row.note === null || !canStretch(project.tracks[drag.row.track].kind)) { release(); return; }
      surface?.setPointerCapture(e.pointerId);
      if (!drag.hit) { add(drag.row, drag.step); drag.created = true; }
    }
    const { step } = cell(e);
    const len = clampLen(step - drag.step + 1, drag.step, lenOf(drag.row.track));
    if ((pt.steps[drag.row.track][drag.step]?.len ?? 1) !== len) store.setStep(drag.row.track, drag.step, { len });
  }
  function release() {
    if (drag?.timer) clearTimeout(drag.timer);
    drag = null;
  }
  function up() {
    if (!drag) return;
    const d = drag;
    release();
    if (d.moved || d.held) return;
    if (d.hit) remove(d.row, d.step);
    else add(d.row, d.step);
  }

  // --- pinch: the fingers' distance along x sets the zoom; the step between them stays between them ---
  const fingers = new Map<number, number>();
  let pinch: { d0: number; zoom0: number } | null = null;
  const spread = () => { const x = [...fingers.values()]; return Math.max(24, Math.abs(x[0] - x[1])); };
  function fingerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    fingers.set(e.pointerId, e.clientX);
    if (fingers.size === 2 && !fit) {
      release(); // the first finger was only the start of a pinch: no note
      pinch = { d0: spread(), zoom0: zoom };
    }
  }
  function fingerMove(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e.clientX);
    if (!pinch || fingers.size !== 2 || !scroller) return;
    const left = scroller.getBoundingClientRect().left;
    const mid = [...fingers.values()].reduce((a, b) => a + b, 0) / 2 - left;
    const stepAt = (scroller.scrollLeft + mid - LABEL_W) / cellW;
    zoom = pinchZoom(pinch.zoom0, pinch.d0, spread(), CELL_MIN / baseW, CELL_MAX / baseW);
    void tick().then(() => { if (scroller) scroller.scrollLeft = anchorScroll(stepAt, cellW, mid, LABEL_W); });
  }
  function fingerUp(e: PointerEvent) {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
  }

  // open on the notes already there, not on the top of the range
  let scroller: HTMLDivElement | undefined = $state();
  onMount(() => {
    const first = bars.length ? Math.min(...bars.map((b) => b.row)) : -1;
    if (scroller && first > 0) scroller.scrollTop = Math.max(0, (first - 1) * ROW_H);
  });

  function toggleFit() {
    fit = !fit;
    void tick().then(() => {
      if (!scroller) return;
      scroller.scrollLeft = 0;
      if (fit) scroller.scrollTop = 0;
      else {
        const first = bars.length ? Math.min(...bars.map((b) => b.row)) : -1;
        if (first > 0) scroller.scrollTop = Math.max(0, (first - 1) * ROW_H);
      }
    });
  }

  /** Erase all: every note of this clip goes; the toast brings them back */
  function eraseAll() {
    focus();
    store.deleteClips(col.tracks, scene);
    notifyUndo(tl('Clip erased'), store);
  }

  function setLen(n: number) {
    // while a take is shown the buttons choose its length; it is written with Use
    if (ghost) { gen.want = n / 16; return; }
    zoom = 1;
    store.setClipLen(col.tracks, scene, n);
  }
</script>

<div class="clip" bind:clientWidth={width}>
  <div class="tools">
    <div class="seg" role="group" aria-label={tl('Clip length')}>
      {#each LENGTHS as n}
        <button class:sel={total === n} aria-pressed={total === n} aria-label={n === 16 ? tl('1 bar') : n === 32 ? tl('2 bars') : tl('4 bars')} onclick={() => setLen(n)}>{n / 16}</button>
      {/each}
      <span class="unit" aria-hidden="true">{tl('bars')}</span>
    </div>
    {#if melodic && !fit}
      <button class="ic" onclick={() => (shift -= 1)} aria-label={tl('Octave down')}>▼</button>
      <button class="ic" onclick={() => (shift += 1)} aria-label={tl('Octave up')}>▲</button>
    {/if}
    <button class="ic" class:sel={fit} aria-pressed={fit} onclick={toggleFit} aria-label={fit ? tl('Back to the full range') : tl('Whole clip on screen')} title={fit ? tl('Back to the full range') : tl('Whole clip on screen')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{#if fit}<path d="M10 4v6H4M14 20v-6h6M4 4l6 6M20 20l-6-6" />{:else}<path d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6" />{/if}</svg>
    </button>
    <button class="ic danger erase" onclick={eraseAll} disabled={!hasClip(project, col, scene) || !!ghost} aria-label={tl('Erase all')} title={tl('Erase all')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></svg>
    </button>
  </div>

  {#if !hasClip(project, col, scene)}
    <p class="empty">{tl('Tap the grid to add notes.')}</p>
  {/if}

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="scroll" bind:this={scroller} onpointerdowncapture={fingerDown} onpointermove={fingerMove} onpointerup={fingerUp} onpointercancel={fingerUp} bind:clientHeight={height} style:--cw={`${cellW}px`} style:--rh={`${ROW_H}px`}>
    <div class="inner" style:width={`${LABEL_W + total * cellW}px`}>
      <div class="ruler" style:height={`${RULER_H}px`}>
        <span class="corner" aria-hidden="true"></span>
        {#each Array.from({ length: total }, (_, i) => i) as i}
          <span class="tick {gridLevel(i)}">{rulerLabel(i)}</span>
        {/each}
      </div>
      <div class="body">
        <div class="labels">
          {#each rows as r}
            <span class="lab" class:root={r.note !== null && melodic && ((r.note - project.key.root) % 12 + 12) % 12 === 0}>{r.label}</span>
          {/each}
        </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="surface"
          bind:this={surface}
          style:height={`${rows.length * ROW_H}px`}
          style:width={`${total * cellW}px`}
          style:--c={`var(--clip-${col.color % 14})`}
          onpointerdown={down}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={release}
          oncontextmenu={(e) => e.preventDefault()}
        >
          {#each rows as r, i}
            <div class="lane" style:top={`${i * ROW_H}px`}>
              {#if !ghost && lenOf(r.track) < total}<i class="off" style:left={`${lenOf(r.track) * cellW}px`}></i>{/if}
            </div>
          {/each}
          {#each Array.from({ length: total }, (_, i) => i) as i}
            {#if i > 0}<i class="vline {gridLevel(i)}" style:left={`${i * cellW}px`}></i>{/if}
          {/each}
          {#each ghostBars as b}
            <i class="ghost" style:left={`${b.step * cellW + 1}px`} style:top={`${b.row * ROW_H + 2}px`} style:width={`${b.len * cellW - 2}px`} style:opacity={0.6 + b.vel * 0.4}></i>
          {/each}
          {#each bars as b}
            <i class="note" class:under={!!ghost} style:left={`${b.step * cellW + 1}px`} style:top={`${b.row * ROW_H + 2}px`} style:width={`${b.len * cellW - 2}px`} style:opacity={0.55 + b.vel * 0.45}></i>
          {/each}
          {#if head >= 0}<i class="head" style:left={`${head * cellW + cellW / 2}px`}></i>{/if}
        </div>
      </div>
    </div>
  </div>
  {#if !ghost}<p class="hint">{melodic ? tl('Tap: add or remove. Drag right: longer. Hold: more. Pinch: zoom.') : tl('Tap: add or remove. Hold: more. Pinch: zoom.')}</p>{/if}
</div>

<style>
  .clip { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  .tools { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .seg { display: flex; align-items: center; gap: 2px; margin-right: auto; min-width: 0; }
  .unit { font-size: var(--fs-label); color: var(--text-2); padding-left: 6px; }
  .erase { margin-left: 4px; }
  .seg button { min-height: 36px; min-width: 40px; padding: 0 10px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .sel { background: var(--selected) !important; color: var(--on-selected); }
  .ic { min-width: 40px; min-height: 36px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; }
  .ic svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .empty { margin: 0; padding: 6px 12px; font-size: var(--fs-label); color: var(--text-2); background: var(--surface-1); }
  .scroll { flex: 1 1 auto; overflow: auto; touch-action: pan-x pan-y; min-height: 0; overscroll-behavior: contain; background: var(--surface-0); }
  .inner { position: relative; }
  .ruler { position: sticky; top: 0; z-index: 3; display: flex; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .corner { position: sticky; left: 0; flex: 0 0 44px; background: var(--surface-1); z-index: 1; }
  .tick { flex: 0 0 var(--cw); font-size: 11px; color: var(--text-2); line-height: 30px; padding-left: 2px; white-space: nowrap; overflow: visible; font-variant-numeric: tabular-nums; }
  .tick.step { color: transparent; }
  .body { display: flex; }
  .labels { position: sticky; left: 0; z-index: 2; flex: 0 0 44px; background: var(--surface-1); }
  .lab { display: flex; align-items: center; justify-content: center; height: var(--rh); font-size: 12px; color: var(--text-2); border-bottom: 1px solid var(--surface-0); overflow: hidden; white-space: nowrap; }
  .lab.root { color: var(--text-1); font-weight: 700; }
  .surface { position: relative; flex: 0 0 auto; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .lane { position: absolute; left: 0; right: 0; height: var(--rh); background: var(--surface-2); border-bottom: 1px solid var(--surface-0); }
  .lane:nth-child(even) { background: color-mix(in srgb, var(--surface-2) 80%, var(--surface-1)); }
  .off { position: absolute; top: 0; bottom: 0; right: 0; background: rgba(0, 0, 0, .45); }
  .vline { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--surface-0); opacity: .35; pointer-events: none; }
  .vline.beat { opacity: .8; }
  .vline.bar { opacity: 1; width: 2px; background: var(--surface-0); }
  .note { position: absolute; height: calc(var(--rh) - 4px); background: var(--c); border-radius: 3px; pointer-events: none; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .25); }
  .note.under { filter: saturate(.3); opacity: .35 !important; }
  .ghost { position: absolute; height: calc(var(--rh) - 4px); border-radius: 3px; pointer-events: none; z-index: 1;
    background: color-mix(in srgb, var(--c) 35%, transparent); border: 2px dashed var(--text-1); box-sizing: border-box; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--text-1); pointer-events: none; }
  .hint { margin: 0; padding: 6px 12px; font-size: var(--fs-caption); color: var(--text-3); background: var(--surface-1); }
</style>
