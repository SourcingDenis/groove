<script lang="ts">
  import { barsText, tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { isPoly, LENGTHS, type Project } from '../../model';
  import { addNote, clampLen, gridLevel, noteAt, rects, removePitch, rulerLabel } from '../../pianoroll';
  import { frameRows, canStretch, clipLen, drumTracks, fitRows, followPage, hasClip, isDrum, nextZoom, rollRows, stepWidth, type Column, type RollRow, type RollZoom } from '../../simple';
  import type { Store } from '../../store/store';
  import { onMount, tick, untrack } from 'svelte';
  import Icon from '../Icon.svelte';
  import QuantizeSlider from '../QuantizeSlider.svelte';
  import KindIcon from './KindIcon.svelte';
  import { gen, type Ghost } from './gen.svelte';
  import { pieceOf } from '../../lab/similar';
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
    /** a tap on the name of another drum: go on with that one */
    onDrum: (track: number) => void;
  }
  let { project, store, engine, pos, playing, col, scene, onStep, ghost = null, onDrum }: Props = $props();

  const ROW = 44;
  /** the folded drums: every row is written alike */
  const whole = $derived(col.kind === 'beat');
  /** a drum's clip shows the whole kit around it: this drum on top, the others to write against */
  const drum = $derived(whole || isDrum(col.kind));
  const LABEL_W = $derived(drum ? 60 : 44);
  const RULER_H = 30;

  const pt = $derived(project.patterns[scene]);
  const own = $derived(clipLen(project, col, scene));
  // a take longer than the clip shows at its own length until it is written; so do the other drums
  const kit = $derived(drum ? drumTracks(project).filter((t) => project.patterns[scene].has[t]).map((t) => Math.min(pt.trackLen[t] ?? pt.length, pt.length)) : []);
  const total = $derived(Math.max(own, ...kit, (ghost?.bars ?? 0) * 16));
  /** the length on the buttons: the take's, else this clip's */
  const shownLen = $derived(ghost ? total : own);
  let zoom = $state<RollZoom>('bar');
  const fit = $derived(zoom === 'fit');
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
  /** whether there are pitches left below and above the window */
  const room = $derived.by(() => {
    const notes = rollRows(project, col, scene, true).flatMap((r) => (r.note === null ? [] : [r.note]));
    return { down: Math.min(...notes) + shift * 12 > 2, up: Math.max(...notes) + shift * 12 < 125 };
  });
  const rows = $derived.by(() => {
    if (!fit) return allRows;
    // the whole clip: from the highest to the lowest note (the take's too), one row of air each side
    const kept = new Set(fitRows(project, allRows, scene));
    const idx = allRows.flatMap((r, i) => (kept.has(r) || (r.note !== null && ghostPitches.includes(r.note)) ? [i] : []));
    if (!idx.length || allRows[0]?.note === null || (!ghost && !hasClip(project, col, scene))) return allRows;
    return allRows.slice(Math.max(0, Math.min(...idx) - 1), Math.min(allRows.length, Math.max(...idx) + 2));
  });
  const colorOf = (t: number) => `var(--clip-${project.tracks[t].color % 14})`;
  const lenOf = (t: number) => Math.max(1, Math.min(pt.trackLen[t] ?? pt.length, pt.length));
  const melodic = $derived(!drum && project.tracks[col.tracks[0]].kind !== 'sampler');

  // cells fill the screen width for one bar; longer clips scroll sideways
  let width = $state(360);
  // ⤢ the whole clip on screen: the loop fits the width, the rows share the height
  let height = $state(400);
  const viewW = $derived(width - LABEL_W);
  const cellW = $derived(stepWidth(zoom, viewW, total));
  /** wider than the screen: a swipe scrolls the notes sideways, and only a drag on a note stretches it */
  const wide = $derived(total * cellW > viewW + 1);
  const stretch = $derived(canStretch(project.tracks[col.tracks[0]].kind));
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
    const view = scroller.clientHeight - RULER_H;
    const at = scroller.scrollLeft;
    const seen = scroller.clientWidth - LABEL_W;
    void tick().then(() => {
      if (!scroller) return;
      // the bars in sight count; a take that starts later is framed by all of its notes
      const near = g.filter((b) => (b.step + b.len) * cellW > at && b.step * cellW < at + seen);
      scroller.scrollTop = frameRows((near.length ? near : g).map((b) => b.row), ROW_H, view, scroller.scrollTop);
    });
  });
  /** Scrolls the clip's notes into view: the ones of the bars in sight, else all of them. */
  function showNotes() {
    if (!scroller || !bars.length) return;
    const left = scroller.scrollLeft;
    const near = bars.filter((b) => (b.step + b.len) * cellW > left && b.step * cellW < left + scroller!.clientWidth - LABEL_W);
    scroller.scrollTop = frameRows((near.length ? near : bars).map((b) => b.row), ROW_H, scroller.clientHeight - RULER_H, scroller.scrollTop);
  }
  // when a take is written (or dropped) the roll goes back to the clip's notes
  let hadGhost = false;
  $effect(() => {
    const has = !!ghost;
    if (has) { hadGhost = true; return; }
    if (!hadGhost) return;
    hadGhost = false;
    void tick().then(showNotes);
  });
  const head = $derived.by(() => {
    if (!playing) return -1;
    const st = [...col.tracks, ...(drum ? drumTracks(project) : [])].map((t) => pos.tracks[t]).find((x) => x?.clip === scene);
    return st && st.pos >= 0 ? st.pos % total : -1;
  });

  // --- where the roll is: it turns the page with the playhead until the person scrolls away ---
  let left = $state(0);
  let follow = $state(true);
  /** the last sideways position set from here: a scroll event anywhere else is the person's */
  let placed = 0;
  function place(step: number) {
    if (!scroller) return;
    scroller.scrollLeft = step * cellW;
    placed = left = scroller.scrollLeft;
  }
  function onScroll() {
    if (!scroller) return;
    left = scroller.scrollLeft;
    if (Math.abs(left - placed) > 2) follow = false;
  }
  const barCount = $derived(Math.ceil(total / 16));
  const headBar = $derived(head < 0 ? -1 : Math.floor(head / 16));
  /** the bar in sight: the one under the middle of the screen */
  const barHere = $derived(Math.min(barCount - 1, Math.max(0, Math.floor((left + viewW / 2) / cellW / 16))));
  function goBar(b: number) {
    follow = b === headBar;
    place(b * 16);
  }
  $effect(() => { if (!playing) follow = true; });
  const page = $derived(head < 0 || !wide ? -1 : followPage(head, viewW / cellW));
  $effect(() => { if (page >= 0 && follow && !untrack(() => drag)) untrack(() => place(page)); });

  // --- touching the roll: tap adds or removes, drag right stretches, hold opens the step ---
  const HOLD_MS = 450;
  let drag = $state.raw<{ row: RollRow; step: number; x: number; y: number; moved: boolean; created: boolean; hit: boolean; timer: ReturnType<typeof setTimeout> | null; held: boolean } | null>(null);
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
    if (!surface) return;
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
      // the notes go on past the edge: a swipe that starts beside a note scrolls (the browser does it), it writes nothing
      if (wide && !drag.hit && e.pointerType !== 'mouse') { release(); return; }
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

  // open on the notes already there, not on the top of the range
  let scroller: HTMLDivElement | undefined = $state();
  onMount(() => void tick().then(showNotes));

  // --- choosing a piece: with the generator open, a drag along the ruler picks whole beats; a tap picks a bar ---
  let pick: { from: number; x: number; moved: boolean } | null = null;
  const stepAtX = (x: number) => (surface ? Math.max(0, Math.min(total - 1, Math.floor((x - surface.getBoundingClientRect().left) / cellW))) : 0);
  function rulerDown(e: PointerEvent) {
    if (!gen.open || !surface) return;
    pick = { from: stepAtX(e.clientX), x: e.clientX, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function rulerMove(e: PointerEvent) {
    if (!pick) return;
    if (!pick.moved && Math.abs(e.clientX - pick.x) < 8) return;
    pick.moved = true;
    gen.piece = pieceOf(pick.from, stepAtX(e.clientX), total);
  }
  function rulerUp(e: PointerEvent) {
    if (!pick) return;
    const p0 = pick;
    pick = null;
    if (p0.moved) return;
    // a tap: the bar under the finger, or nothing when that bar is already the piece
    const bar = Math.floor(stepAtX(e.clientX) / 16) * 16;
    const p: [number, number] = [bar, Math.min(total, bar + 16)];
    gen.piece = gen.piece && gen.piece[0] === p[0] && gen.piece[1] === p[1] ? null : p;
  }
  // a piece past the end of a shorter clip goes away
  $effect(() => {
    if (gen.piece && gen.piece[1] > total) gen.piece = null;
  });

  function turnZoom() {
    // keep the same bar in sight
    const at = barHere * 16;
    zoom = nextZoom(zoom);
    void tick().then(() => {
      if (!scroller) return;
      place(fit ? 0 : page >= 0 && follow ? page : at);
      if (fit) scroller.scrollTop = 0;
      else showNotes();
    });
  }

  const barsLabel = (n: number) => barsText(n / 16);
  const zoomLabel = $derived(zoom === 'bar' ? tl('Zoom in: half a bar') : zoom === 'half' ? tl('Whole clip on screen') : tl('Back to the full range'));
  /** Erase all: every note of this clip goes; the toast brings them back */
  function eraseAll() {
    focus();
    store.deleteClips(col.tracks, scene);
    notifyUndo(tl('Clip erased'), store);
  }

  function setLen(n: number) {
    // while a take is shown the buttons choose its length; it is written with Use
    if (ghost) { gen.piece = null; gen.want = n / 16; return; }
    store.setClipLen(col.tracks, scene, n);
  }
</script>

<div class="clip" bind:clientWidth={width} style:--lw={`${LABEL_W}px`}>
  <div class="tools">
    <div class="seg" role="group" aria-label={tl('Clip length')}>
      {#each LENGTHS as n}
        <button class:sel={shownLen === n} aria-pressed={shownLen === n} aria-label={barsLabel(n)} onclick={() => setLen(n)}>{shownLen === n ? barsLabel(n) : n / 16}</button>
      {/each}
    </div>
    {#if melodic && !fit}
      <button class="ic" disabled={!room.down} onclick={() => (shift -= 1)} aria-label={tl('Octave down')}>▼</button>
      <button class="ic" disabled={!room.up} onclick={() => (shift += 1)} aria-label={tl('Octave up')}>▲</button>
    {/if}
    <button class="ic" class:sel={zoom !== 'bar'} onclick={turnZoom} aria-label={zoomLabel} title={zoomLabel}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{#if zoom === 'bar'}<path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20M10.5 7.5v6M7.5 10.5h6" />{:else if fit}<path d="M10 4v6H4M14 20v-6h6M4 4l6 6M20 20l-6-6" />{:else}<path d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6" />{/if}</svg>
    </button>
    <button class="ic danger erase" onclick={eraseAll} disabled={!hasClip(project, col, scene) || !!ghost} aria-label={tl('Erase all')} title={tl('Erase all')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></svg>
    </button>
  </div>

  {#if !gen.open}<div class="quant"><QuantizeSlider {project} {store} {scene} tracks={col.tracks} /></div>{/if}

  {#if !hasClip(project, col, scene)}
    <div class="empty">
      <span>{tl('Tap the grid to add notes.')}</span>
      <!-- the quickest way to a first line: let the generator write one (it has no say over audio tracks) -->
      {#if (drum || melodic) && !gen.open}
        <button class="make" onclick={() => (gen.open = true)}><Icon name="spark" size={18} /> {tl('Generate for me')}</button>
      {/if}
    </div>
  {/if}

  <!-- a clip longer than the screen: which bar is in sight, which one plays, and a way to each; the generator needs the room -->
  {#if wide && barCount > 1 && !gen.open}
    <div class="bars" role="group" aria-label={tl('Bars of the clip')}>
      {#each Array.from({ length: barCount }, (_, b) => b) as b}
        <button class:here={b === barHere} class:live={b === headBar} aria-pressed={b === barHere} aria-label={tl('Go to bar {n}', { n: b + 1 })} onclick={() => goBar(b)}>{b + 1}</button>
      {/each}
    </div>
  {/if}

  <div class="scroll" onscroll={onScroll} bind:this={scroller} bind:clientHeight={height} style:--cw={`${cellW}px`} style:--rh={`${ROW_H}px`}>
    <div class="inner" style:width={`${LABEL_W + total * cellW}px`}>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="ruler" class:picking={gen.open} style:height={`${RULER_H}px`}
        onpointerdown={rulerDown} onpointermove={rulerMove} onpointerup={rulerUp} onpointercancel={() => (pick = null)}>
        <span class="corner" aria-hidden="true"></span>
        {#each Array.from({ length: total }, (_, i) => i) as i}
          <span class="tick {gridLevel(i)}" class:in={!!gen.piece && i >= gen.piece[0] && i < gen.piece[1]}>{rulerLabel(i)}</span>
        {/each}
      </div>
      <div class="body">
        <div class="labels">
          {#each rows as r, i}
            {#if drum}
              <button class="lab drum" class:own={!whole && i === 0} style:--c={colorOf(r.track)} aria-pressed={whole ? undefined : i === 0} disabled={(!whole && i === 0) || !!ghost}
                aria-label={tl(r.label)} onclick={() => { void engine.audition(r.track, []); if (!whole) onDrum(r.track); }}><KindIcon kind={project.tracks[r.track].kind} preset={project.tracks[r.track].preset} size={16} /><small>{tl(r.label)}</small></button>
            {:else}
            <span class="lab" class:root={r.note !== null && melodic && ((r.note - project.key.root) % 12 + 12) % 12 === 0}>{r.label}</span>
            {/if}
          {/each}
        </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="surface"
          class:wide
          class:stretch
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
            <div class="lane" class:own={drum && !whole && i === 0} style:top={`${i * ROW_H}px`}>
              {#if !ghost && lenOf(r.track) < total}<i class="off" style:left={`${lenOf(r.track) * cellW}px`}></i>{/if}
            </div>
          {/each}
          {#each Array.from({ length: total }, (_, i) => i) as i}
            {#if i > 0}<i class="vline {gridLevel(i)}" style:left={`${i * cellW}px`}></i>{/if}
          {/each}
          {#each ghostBars as b}
            <i class="ghost" style:--c={colorOf(rows[b.row].track)} style:left={`${b.step * cellW + 1}px`} style:top={`${b.row * ROW_H + 2}px`} style:width={`${b.len * cellW - 2}px`} style:opacity={0.6 + b.vel * 0.4}></i>
          {/each}
          {#each bars as b}
            <i class="note" class:under={!!ghost} class:side={drum && !whole && b.row > 0} style:--c={colorOf(rows[b.row].track)} style:left={`${b.step * cellW + 1}px`} style:top={`${b.row * ROW_H + 2}px`} style:width={`${b.len * cellW - 2}px`} style:opacity={0.55 + b.vel * 0.45}></i>
          {/each}
          {#if gen.piece}
            <!-- outside the piece is kept: it is shaded -->
            <i class="keepout" style:left="0" style:width={`${gen.piece[0] * cellW}px`}></i>
            <i class="keepout" style:left={`${gen.piece[1] * cellW}px`} style:width={`${(total - gen.piece[1]) * cellW}px`}></i>
            <i class="pieceedge" style:left={`${gen.piece[0] * cellW}px`} style:width={`${(gen.piece[1] - gen.piece[0]) * cellW}px`}></i>
          {/if}
          {#if head >= 0}<i class="head" style:left={`${head * cellW + cellW / 2}px`}></i>{/if}
        </div>
      </div>
    </div>
  </div>
  {#if !gen.open}<p class="hint">{wide && stretch ? tl('Tap: add or remove. Drag a note: longer. Swipe: scroll. Hold: more.') : melodic ? tl('Tap: add or remove. Drag right: longer. Hold: more.') : tl('Tap: add or remove. Hold: more.')}</p>{/if}
</div>

<style>
  .clip { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  .tools { display: flex; align-items: center; gap: 4px; padding: 6px 8px; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  /* no room on the narrowest phones: there the clip's hold menu deletes it */
  @media (max-width: 380px) { .erase { display: none !important; } }
  .seg { display: flex; gap: 2px; margin-right: auto; }
  .seg button { min-width: 36px; min-height: 44px; padding: 0 8px; white-space: nowrap; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .sel { background: var(--selected) !important; color: var(--on-selected); }
  .ic { min-width: 44px; min-height: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; }
  .ic svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .bars { flex: 0 0 auto; display: flex; gap: 2px; padding: 0 8px 4px var(--lw); background: var(--surface-1); }
  .bars button { flex: 1; min-width: 0; padding: 0; background: var(--surface-2); border-color: transparent; color: var(--text-2); font-variant-numeric: tabular-nums; }
  .bars .here { background: var(--surface-3); color: var(--text-1); font-weight: 700; }
  .bars .live { box-shadow: inset 0 -3px 0 var(--accent); }
  .quant { padding: 0 12px; background: var(--surface-1); }
  .empty { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 12px; font-size: var(--fs-label); color: var(--text-2); background: var(--surface-1); }
  .make { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; min-height: var(--ctl); padding: 0 16px; border-radius: 999px; font-size: var(--fs-body); font-weight: 600;
    color: var(--on-accent); background: var(--accent); border-color: var(--accent); }
  .scroll { flex: 1 1 auto; overflow: auto; min-height: 0; overscroll-behavior: contain; background: var(--surface-0); }
  .inner { position: relative; }
  .ruler { position: sticky; top: 0; z-index: 3; display: flex; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .corner { position: sticky; left: 0; flex: 0 0 var(--lw); background: var(--surface-1); z-index: 1; }
  .tick { flex: 0 0 var(--cw); font-size: 11px; color: var(--text-2); line-height: 30px; padding-left: 2px; white-space: nowrap; overflow: visible; font-variant-numeric: tabular-nums; }
  .tick.step { color: transparent; }
  .body { display: flex; }
  .labels { position: sticky; left: 0; z-index: 2; flex: 0 0 var(--lw); background: var(--surface-1); }
  .lab { display: flex; align-items: center; justify-content: center; height: var(--rh); font-size: 12px; color: var(--text-2); border-bottom: 1px solid var(--surface-0); overflow: hidden; white-space: nowrap; }
  /* the kit's names switch the drum; the one being written is lit */
  .lab.drum { width: 100%; min-height: 0; flex-direction: column; gap: 1px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--surface-0); border-radius: 0; background: transparent; opacity: 1; }
  .lab.drum small { max-width: 100%; font-size: 11px; line-height: 1.05; white-space: normal; text-align: center; }
  .lab.drum.own { color: var(--c); background: var(--surface-3); font-weight: 700; }
  .lane.own { background: var(--surface-3) !important; }
  .note.side { opacity: .55 !important; }
  .lab.root { color: var(--text-1); font-weight: 700; }
  .surface { position: relative; flex: 0 0 auto; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .surface.wide { touch-action: pan-x pan-y; }
  /* touch-action is read from what lies under the finger: a note keeps the sideways drag for its length */
  .surface.wide.stretch .note { pointer-events: auto; touch-action: pan-y; }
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
  .ruler.picking { touch-action: none; cursor: col-resize; }
  .ruler.picking .tick { color: var(--text-1); }
  .tick.in { background: color-mix(in srgb, var(--accent) 35%, var(--surface-1)); color: var(--text-1); }
  .keepout { position: absolute; top: 0; bottom: 0; background: rgba(0, 0, 0, .35); pointer-events: none; z-index: 2; }
  .pieceedge { position: absolute; top: 0; bottom: 0; box-shadow: inset 2px 0 0 var(--accent), inset -2px 0 0 var(--accent); pointer-events: none; z-index: 2; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--text-1); pointer-events: none; }
  /* the roll's only teaching line: --text-2 (AA on every surface), never the disabled grey */
  .hint { margin: 0; padding: 6px 12px; font-size: var(--fs-label); color: var(--text-2); background: var(--surface-1); }
  @media (orientation: landscape) and (max-height: 500px) { .hint { display: none; } }
</style>
