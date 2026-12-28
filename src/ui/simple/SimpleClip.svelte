<script lang="ts">
  import { writeVariations } from '../variations';
  import { barsText, tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { isPoly, LENGTHS, type Project } from '../../model';
  import { addNote, clampLen, gridLevel, noteAt, rects, removePitch, rulerLabel } from '../../pianoroll';
  import { canCopyBelow, canStretch, canVaryBelow, clampSpan, clipLen, drumTracks, fitRows, followPage, frameRows, hasClip, isDrum, pinchSpan, rollRows, windowAt, type Column, type RollRow } from '../../simple';
  import type { Store } from '../../store/store';
  import { newSeed } from '../../lab/generate';
  import { onMount, tick, untrack } from 'svelte';
  import Icon from '../Icon.svelte';
  import QuantizeSlider from '../QuantizeSlider.svelte';
  import Sheet from '../Sheet.svelte';
  import KindIcon from './KindIcon.svelte';
  import { gen, type Ghost } from './gen.svelte';
  import { pieceOf } from '../../lab/similar';
  import { notifyUndo } from '../toast.svelte';
  import { trackColor } from '../color';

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
    /** go on with the same instrument in another scene (where a copy was put) */
    onScene: (scene: number) => void;
    /** which of the editor's sheets is open; its buttons are in the bar under the thumb */
    menu?: 'quant' | 'length' | 'more' | null;
  }
  let { project, store, engine, pos, playing, col, scene, onStep, ghost = null, onDrum, onScene, menu = $bindable(null) }: Props = $props();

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
  /** how many steps lie across the screen; `fit` = the whole clip, rows and all */
  let span = $state(16);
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
  const colorOf = (t: number) => trackColor(project.tracks[t]);
  const lenOf = (t: number) => Math.max(1, Math.min(pt.trackLen[t] ?? pt.length, pt.length));
  const melodic = $derived(!drum && project.tracks[col.tracks[0]].kind !== 'sampler');

  // cells fill the screen width for one bar; longer clips scroll sideways. With the whole clip asked for, the rows share the height too.
  let width = $state(360);
  let height = $state(400);
  const viewW = $derived(Math.max(1, width - LABEL_W));
  const cellW = $derived(fit ? Math.max(4, viewW / total) : Math.max(14, viewW / clampSpan(span, total)));
  /** steps in sight */
  const visible = $derived(Math.min(total, viewW / cellW));
  /** wider than the screen: a swipe scrolls the notes sideways, and only a drag on a note stretches it */
  const wide = $derived(total * cellW > viewW + 1);
  const stretch = $derived(canStretch(project.tracks[col.tracks[0]].kind));
  // a kit of a few drums takes the height it is given, up to a comfortable pad; pitches keep their 44 px and scroll
  const rowFit = $derived(Math.floor((height - RULER_H) / Math.max(1, rows.length)));
  const ROW_H = $derived(fit ? Math.min(200, Math.max(28, rowFit)) : drum ? Math.min(84, Math.max(ROW, rowFit)) : ROW);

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
  const page = $derived(head < 0 || !wide ? -1 : followPage(head, visible));
  $effect(() => { if (page >= 0 && follow && !untrack(() => touching)) untrack(() => place(page)); });

  // --- touching the roll: tap adds or removes, drag right stretches, hold opens the step ---
  const HOLD_MS = 450;
  interface Drag { row: RollRow; step: number; x: number; y: number; moved: boolean; created: boolean; hit: boolean; timer: ReturnType<typeof setTimeout> | null; held: boolean }
  /** by finger: two thumbs may write at once */
  const drags = new Map<number, Drag>();
  let touching = $state(false);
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
    release(e.pointerId);
    const d: Drag = { row: r, step: at, x: e.clientX, y: e.clientY, moved: false, created: false, hit, timer: null, held: false };
    d.timer = hit
      ? setTimeout(() => {
          if (d.moved) return;
          d.held = true;
          navigator.vibrate?.(12);
          focus();
          onStep(r.track, at);
        }, HOLD_MS)
      : null;
    drags.set(e.pointerId, d);
    touching = true;
  }
  function move(e: PointerEvent) {
    const drag = drags.get(e.pointerId);
    if (!drag || drag.held) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { release(e.pointerId); return; } // scrolling the rows
      if (Math.abs(dx) < 10) return;
      drag.moved = true;
      if (drag.timer) clearTimeout(drag.timer);
      // the notes go on past the edge: a swipe that starts beside a note scrolls (the browser does it), it writes nothing
      if (wide && !drag.hit && e.pointerType !== 'mouse') { release(e.pointerId); return; }
      // only notes stretch: a sideways drag on a drum row does nothing
      if (drag.row.note === null || !canStretch(project.tracks[drag.row.track].kind)) { release(e.pointerId); return; }
      surface?.setPointerCapture(e.pointerId);
      if (!drag.hit) { add(drag.row, drag.step); drag.created = true; }
    }
    const { step } = cell(e);
    const len = clampLen(step - drag.step + 1, drag.step, lenOf(drag.row.track));
    if ((pt.steps[drag.row.track][drag.step]?.len ?? 1) !== len) store.setStep(drag.row.track, drag.step, { len });
  }
  function release(finger: number) {
    const d = drags.get(finger);
    if (d?.timer) clearTimeout(d.timer);
    drags.delete(finger);
    touching = drags.size > 0;
  }
  const releaseAll = () => { for (const finger of [...drags.keys()]) release(finger); };
  function up(e: PointerEvent) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    release(e.pointerId);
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

  /** A zoom from the sheet: a number of steps across, or the whole clip (null). The bar in sight stays in sight. */
  function zoomTo(n: number | null) {
    const at = barHere * 16;
    fit = n === null;
    if (n !== null) span = n;
    void tick().then(() => {
      if (!scroller) return;
      place(fit ? 0 : page >= 0 && follow ? page : windowAt(at, visible, total));
      if (fit) scroller.scrollTop = 0;
      else showNotes();
    });
  }

  // --- two fingers on the notes or on the overview change how many steps are in sight; what lies between them stays there ---
  /** px two fingers move apart or together before it is a pinch: until then they are two taps */
  const PINCH_PX = 12;
  function pinch(node: HTMLElement, over: boolean) {
    let from: { on: boolean; dist: number; span: number; step: number; px: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const begin = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !scroller) return;
      // two fingers resting on notes hold nothing: only one asks for the step
      for (const d of drags.values()) if (d.timer) clearTimeout(d.timer);
      pick = null;
      overDrag = null;
      // on the notes: the step between the fingers; on the overview: the middle of the window
      const px = over ? viewW / 2 : (e.touches[0].clientX + e.touches[1].clientX) / 2 - scroller.getBoundingClientRect().left - LABEL_W;
      from = { on: false, dist: dist(e.touches), span: viewW / cellW, step: (scroller.scrollLeft + px) / cellW, px };
    };
    const change = (e: TouchEvent) => {
      if (!from || e.touches.length !== 2) return;
      e.preventDefault();
      const f = from;
      if (!f.on) {
        if (Math.abs(dist(e.touches) - f.dist) < PINCH_PX) return;
        f.on = true;
        f.dist = dist(e.touches);
        releaseAll();
      }
      fit = false;
      follow = false;
      span = pinchSpan(f.span, f.dist, dist(e.touches), total);
      void tick().then(() => place(windowAt(f.step - f.px / cellW, visible, total)));
    };
    const end = (e: TouchEvent) => { if (e.touches.length < 2) from = null; };
    node.addEventListener('touchstart', begin, { passive: true });
    node.addEventListener('touchmove', change, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);
    return {
      destroy() {
        node.removeEventListener('touchstart', begin);
        node.removeEventListener('touchmove', change);
        node.removeEventListener('touchend', end);
        node.removeEventListener('touchcancel', end);
      },
    };
  }

  // --- the overview: the whole clip in one strip, the frame is the screen. A tap goes there, a drag scrolls ---
  /** the notes by the rows that have any, so a narrow range still fills the strip */
  const overview = $derived.by(() => {
    const used = [...new Set(bars.map((b) => b.row))].sort((a, b) => a - b);
    const height = Math.max(6, used.length);
    const top = (height - used.length) / 2;
    return { height, notes: bars.map((b) => ({ x: b.step, y: top + used.indexOf(b.row), w: b.len, color: colorOf(rows[b.row].track) })) };
  });
  let overDrag: { x: number; moved: boolean } | null = null;
  const overAt = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.max(0, Math.min(total - 1, ((e.clientX - r.left) / Math.max(1, r.width)) * total));
  };
  /** Shows the part starting at `step`; the roll keeps following the playhead only if that is where it is. */
  function goTo(step: number) {
    const to = windowAt(step, visible, total);
    follow = head >= to && head < to + visible;
    place(to);
  }
  function overDown(e: PointerEvent) {
    if (!e.isPrimary) { overDrag = null; return; }
    overDrag = { x: e.clientX, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function overMove(e: PointerEvent) {
    if (!overDrag || !e.isPrimary) return;
    if (!overDrag.moved && Math.abs(e.clientX - overDrag.x) < 6) return;
    overDrag.moved = true;
    goTo(overAt(e) - visible / 2);
  }
  function overUp(e: PointerEvent) {
    if (!overDrag || !e.isPrimary) return;
    const d = overDrag;
    overDrag = null;
    if (d.moved) return;
    // a tap: the bar under the finger (half a bar when less than one fits)
    const unit = visible >= 16 ? 16 : 8;
    goTo(Math.floor(overAt(e) / unit) * unit);
  }
  function overKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    goBar(Math.max(0, Math.min(barCount - 1, barHere + (e.key === 'ArrowLeft' ? -1 : 1))));
  }

  const barsLabel = (n: number) => barsText(n / 16);
  const canCopy = $derived(canCopyBelow(project, col, scene));
  const canVary = $derived(canVaryBelow(project, col, scene));
  function duplicate() {
    const to = store.duplicateClips(col.tracks, scene);
    menu = null;
    if (to < 0) return;
    notifyUndo(tl('Clip duplicated'), store);
    onScene(to);
  }
  /** Four ways to take the clip further, into the empty scenes below (lab/develop.ts). */
  function vary() {
    menu = null;
    writeVariations(store, col.tracks[0], scene, 4);
  }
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
  <!-- a clip longer than the screen: all of it in one strip, the frame is what is on screen; the generator needs the room -->
  {#if wide && !gen.open}
    <div class="over" role="slider" tabindex="0" aria-label={tl('Bars of the clip')} aria-valuemin={1} aria-valuemax={barCount} aria-valuenow={barHere + 1}
      style:--c={trackColor(col)} onpointerdown={overDown} onpointermove={overMove} onpointerup={overUp} onpointercancel={() => (overDrag = null)} onkeydown={overKey} use:pinch={true}>
      <svg viewBox={`0 0 ${total} ${overview.height}`} preserveAspectRatio="none" aria-hidden="true">
        {#each overview.notes as n}
          <rect x={n.x} y={n.y + 0.1} width={Math.max(0.6, n.w - 0.15)} height="0.8" style:fill={n.color} />
        {/each}
      </svg>
      {#each Array.from({ length: barCount }, (_, b) => b) as b}
        <span class="bn" class:live={b === headBar} style:left={`${((b * 16) / total) * 100}%`} aria-hidden="true">{b + 1}</span>
      {/each}
      <i class="win" style:left={`${(left / (total * cellW)) * 100}%`} style:width={`${(visible / total) * 100}%`}></i>
      {#if head >= 0}<i class="ph" style:left={`${(head / total) * 100}%`}></i>{/if}
    </div>
  {/if}

  <div class="stage">
    <div class="scroll" onscroll={onScroll} bind:this={scroller} bind:clientHeight={height} style:--cw={`${cellW}px`} style:--rh={`${ROW_H}px`}>
      <div class="inner" style:width={`${LABEL_W + total * cellW}px`}>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="ruler" class:picking={gen.open} style:height={`${RULER_H}px`}
          onpointerdown={rulerDown} onpointermove={rulerMove} onpointerup={rulerUp} onpointercancel={() => (pick = null)}>
          <span class="corner" aria-hidden="true"></span>
          {#each Array.from({ length: total }, (_, i) => i) as i}
            <span class="tick {gridLevel(i)}" class:in={!!gen.piece && i >= gen.piece[0] && i < gen.piece[1]}>{cellW < 9 && gridLevel(i) !== 'bar' ? '' : rulerLabel(i)}</span>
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
            style:--c={trackColor(col)}
            onpointerdown={down}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={(e) => release(e.pointerId)}
            oncontextmenu={(e) => e.preventDefault()}
            use:pinch={false}
          >
            {#each rows as r, i}
              <div class="lane" class:own={drum && !whole && i === 0} style:top={`${i * ROW_H}px`}>
                {#if !ghost && lenOf(r.track) < total}<i class="off" style:left={`${lenOf(r.track) * cellW}px`}></i>{/if}
              </div>
            {/each}
            {#each Array.from({ length: total }, (_, i) => i) as i}
              {#if i > 0 && (cellW >= 9 || gridLevel(i) !== 'step')}<i class="vline {gridLevel(i)}" style:left={`${i * cellW}px`}></i>{/if}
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
    <!-- how to write, while there is nothing written; it takes no room and no taps -->
    {#if !hasClip(project, col, scene) && !gen.open}
      <p class="teach">{stretch ? tl('Tap: add or remove. Drag right: longer. Hold: more.') : tl('Tap: add or remove. Hold: more.')}</p>
    {/if}
  </div>
</div>

{#if menu === 'quant'}
  <Sheet title={tl('Quantize')} onClose={() => (menu = null)}>
    <QuantizeSlider {project} {store} {scene} tracks={col.tracks} />
    <p class="hint">{tl('How far notes played off the grid are pulled onto it. It can be changed back at any time.')}</p>
  </Sheet>
{:else if menu === 'length'}
  <Sheet title={tl('Clip length')} onClose={() => (menu = null)}>
    <div class="pair">
      {#each LENGTHS as n}
        <button class:sel={shownLen === n} aria-pressed={shownLen === n} onclick={() => { setLen(n); menu = null; }}>{barsLabel(n)}</button>
      {/each}
    </div>
  </Sheet>
{:else if menu === 'more'}
  <Sheet title={tl('Clip tools')} onClose={() => (menu = null)}>
    {#if melodic}
      <div class="pair">
        <button disabled={fit || !room.down} onclick={() => (shift -= 1)}>▼ {tl('Octave down')}</button>
        <button disabled={fit || !room.up} onclick={() => (shift += 1)}>▲ {tl('Octave up')}</button>
      </div>
    {/if}
    <span class="lbl">{tl('Zoom')}</span>
    <div class="seg" role="group" aria-label={tl('Zoom')}>
      <button class:sel={!fit && span === 8} aria-pressed={!fit && span === 8} onclick={() => zoomTo(8)}>½</button>
      <button class:sel={!fit && span === 16} aria-pressed={!fit && span === 16} onclick={() => zoomTo(16)}>{barsText(1)}</button>
      <button class:sel={!fit && span === 32} aria-pressed={!fit && span === 32} disabled={total < 32} onclick={() => zoomTo(32)}>{barsText(2)}</button>
      <button class:sel={fit} aria-pressed={fit} onclick={() => zoomTo(null)}>{tl('Whole clip')}</button>
    </div>
    <button class="mi" disabled={!canCopy || !!ghost} onclick={duplicate}><Icon name="copy" /> {tl('Duplicate below')}</button>
    {#if col.tracks.length === 1}
      <button class="mi" disabled={!canVary || !!ghost} onclick={vary}><Icon name="spark" /> {tl('4 variations below')}</button>
    {/if}
    <button class="mi danger" disabled={!hasClip(project, col, scene) || !!ghost} onclick={() => { menu = null; eraseAll(); }}><Icon name="close" /> {tl('Erase all')}</button>
  </Sheet>
{/if}

<style>
  .clip { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  /* the whole clip: 44 px for a thumb */
  .over { position: relative; flex: 0 0 44px; height: 44px; margin: 0 8px 4px; border-radius: var(--r-cell); background: var(--well); overflow: hidden; touch-action: none; cursor: pointer; }
  .over svg { position: absolute; left: 0; top: 14px; width: 100%; height: 28px; display: block; }
  .bn { position: absolute; top: 1px; padding-left: 4px; font-size: var(--fs-caption); line-height: 14px; color: var(--text-2); border-left: 1px solid var(--border); height: 100%; pointer-events: none; }
  .bn:first-of-type { border-left: 0; }
  .bn.live { color: var(--now); }
  .win { position: absolute; top: 0; bottom: 0; box-sizing: border-box; border: 2px solid var(--text-1); border-radius: var(--r-cell); background: color-mix(in srgb, var(--text-1) 8%, transparent); pointer-events: none; }
  .ph { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--now); pointer-events: none; }
  .stage { position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
  .teach {
    position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 24px); margin: 0; padding: 6px 12px;
    border-radius: 999px; background: color-mix(in srgb, var(--surface-1) 92%, transparent); font-size: var(--fs-label); color: var(--text-2); text-align: center; pointer-events: none; z-index: 3;
  }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .pair button { min-height: 52px; font-size: var(--fs-title); }
  .lbl { font-size: var(--fs-label); color: var(--text-2); }
  .mi { display: flex; align-items: center; gap: 10px; justify-content: flex-start; min-height: 52px; font-size: var(--fs-title); text-align: left; }
  .scroll { flex: 1 1 auto; overflow: auto; min-height: 0; overscroll-behavior: contain; background: var(--surface-0); }
  .inner { position: relative; }
  .ruler { position: sticky; top: 0; z-index: 3; display: flex; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .corner { position: sticky; left: 0; flex: 0 0 var(--lw); background: var(--surface-1); z-index: 1; }
  .tick { flex: 0 0 var(--cw); font-family: var(--mono); font-size: var(--fs-caption); letter-spacing: -.02em; color: var(--text-2); line-height: 30px; padding-left: 2px; white-space: nowrap; overflow: visible; }
  .tick.step { color: transparent; }
  .body { display: flex; }
  .labels { position: sticky; left: 0; z-index: 2; flex: 0 0 var(--lw); background: var(--surface-1); }
  .lab { display: flex; align-items: center; justify-content: center; height: var(--rh); font-size: var(--fs-caption); color: var(--text-2); border-bottom: 1px solid var(--surface-0); overflow: hidden; white-space: nowrap; }
  /* the kit's names switch the drum; the one being written is lit */
  .lab.drum { width: 100%; min-height: 0; flex-direction: column; gap: 1px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--surface-0); border-radius: 0; background: transparent; opacity: 1; }
  .lab.drum small { max-width: 100%; font-size: var(--fs-caption); line-height: 1.05; white-space: normal; text-align: center; }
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
  .tick.in { background: color-mix(in srgb, var(--c) 35%, var(--surface-1)); color: var(--text-1); }
  .keepout { position: absolute; top: 0; bottom: 0; background: rgba(0, 0, 0, .35); pointer-events: none; z-index: 2; }
  .pieceedge { position: absolute; top: 0; bottom: 0; box-shadow: inset 2px 0 0 var(--c), inset -2px 0 0 var(--c); pointer-events: none; z-index: 2; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--text-1); pointer-events: none; }
</style>
