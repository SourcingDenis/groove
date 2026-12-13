<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { onMount, untrack } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { canSlide } from '../engine/sequencer';
  import { DEFAULT_NOTES, isPoly, type Project } from '../model';
  import { isBlackKey, noteName } from '../notes';
  import { addNote, clampLen, noteAt, type NoteRect, rects, removePitch, rowsFor, shiftPitch, windowFor } from '../pianoroll';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    track: number;
    /** steps since this track's clip started, -1 when it isn't playing the shown scene */
    pos: number;
    onSel: (track: number) => void;
    onGrid: () => void;
  }
  let { project, store, engine, track, pos, onSel, onGrid }: Props = $props();

  const CELL = 44;
  const KEYS_W = 48;
  const RULER_H = 28;

  const pattern = $derived(project.patterns[project.current]);
  const row = $derived(pattern.steps[track]);
  const trackLen = $derived(Math.max(1, Math.min(pattern.trackLen[track] ?? pattern.length, pattern.length)));
  const kind = $derived(project.tracks[track].kind);
  const poly = $derived(isPoly(kind));
  const mono = $derived(canSlide(kind));
  const bars = $derived(rects(row, trackLen));

  let fold = $state(true);
  let lo = $state(48);
  let hi = $state(83);
  let lastLen = $state(1);
  let sel = $state<{ step: number; pitch: number } | null>(null);
  let scroller: HTMLDivElement;

  // the pitch window starts around the notes already there
  function resetWindow() {
    const [l, h] = windowFor(row, trackLen, DEFAULT_NOTES[kind]?.[0] ?? 60);
    lo = l;
    hi = h;
    sel = null;
  }
  let shownTrack = -1;
  $effect(() => {
    if (shownTrack === track) return;
    shownTrack = track;
    untrack(resetWindow);
  });
  onMount(() => {
    const top = bars.length ? Math.max(...bars.map((b) => b.pitch)) : hi - 12;
    const r = rows.indexOf(top);
    if (r > 0) scroller.scrollTop = Math.max(0, (r - 1) * CELL);
  });

  const rows = $derived(rowsFor(project.key, fold, lo, hi, bars.map((b) => b.pitch)));
  const rowOf = (pitch: number) => rows.indexOf(pitch);
  const selBar = $derived(sel ? noteAt(row, trackLen, sel.step, sel.pitch) : null);
  const selStep = $derived(selBar ? row[selBar.step] : null);

  // --- gestures on the surface ---
  type Drag = { step: number; pitch: number; startX: number; moved: boolean; wasSelected: boolean; created: boolean };
  let drag: Drag | null = null;

  function cellAt(e: PointerEvent, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const step = Math.floor((e.clientX - r.left) / CELL);
    const rowIdx = Math.floor((e.clientY - r.top) / CELL);
    return { step, pitch: rows[rowIdx] };
  }

  function down(e: PointerEvent) {
    const { step, pitch } = cellAt(e, e.currentTarget as HTMLElement);
    if (pitch === undefined || step < 0 || step >= trackLen) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const hit = noteAt(row, trackLen, step, pitch);
    if (hit) {
      const was = !!sel && sel.step === hit.step && sel.pitch === hit.pitch;
      sel = { step: hit.step, pitch: hit.pitch };
      drag = { step: hit.step, pitch, startX: e.clientX, moved: false, wasSelected: was, created: false };
      void engine.audition(track, [hit.pitch]);
    } else {
      const len = clampLen(lastLen, step, trackLen);
      store.setStep(track, step, addNote(row, step, pitch, len, poly));
      sel = { step, pitch };
      drag = { step, pitch, startX: e.clientX, moved: false, wasSelected: false, created: true };
      void engine.audition(track, [pitch]);
    }
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.startX) > 8) drag.moved = true;
    if (!drag.moved) return;
    const { step } = cellAt(e, e.currentTarget as HTMLElement);
    const len = clampLen(step - drag.step + 1, drag.step, trackLen);
    if (row[drag.step]?.len !== len && !(len === 1 && row[drag.step]?.len === undefined)) {
      store.setStep(track, drag.step, { len });
      lastLen = len;
    }
  }

  function up() {
    if (!drag) return;
    const d = drag;
    drag = null;
    // a plain tap on the note that was already selected removes it
    if (!d.moved && d.wasSelected && !d.created) removeSelected();
  }

  function removeSelected() {
    if (!selBar) return;
    store.setStep(track, selBar.step, removePitch(row[selBar.step], selBar.pitch));
    sel = null;
  }

  // --- selected-note toolbar ---
  function setLen(delta: number) {
    if (!selBar) return;
    const len = clampLen(selBar.len + delta, selBar.step, trackLen);
    store.setStep(track, selBar.step, { len });
    lastLen = len;
  }
  function shiftTime(delta: number) {
    if (!selBar) return;
    const to = selBar.step + delta;
    if (to < 0 || to >= trackLen) return;
    store.moveStep(track, selBar.step, to);
    sel = { step: to, pitch: selBar.pitch };
  }
  function shiftRow(delta: number) {
    if (!selBar || !selStep) return;
    const next = shiftPitch(rows, selBar.pitch, delta);
    if (next === selBar.pitch) return;
    const notes = selStep.notes.map((n) => (n === selBar.pitch ? next : n));
    store.setStepNotes(track, selBar.step, [...new Set(notes)]);
    sel = { step: selBar.step, pitch: next };
    void engine.audition(track, [next]);
  }
  function key(e: KeyboardEvent) {
    if (!selBar) return;
    const map: Record<string, () => void> = {
      ArrowUp: () => shiftRow(1), ArrowDown: () => shiftRow(-1),
      ArrowLeft: () => (e.shiftKey ? setLen(-1) : shiftTime(-1)), ArrowRight: () => (e.shiftKey ? setLen(1) : shiftTime(1)),
      Delete: removeSelected, Backspace: removeSelected,
    };
    const fn = map[e.key];
    if (fn) { e.preventDefault(); e.stopPropagation(); fn(); }
  }

  function octave(d: number) {
    lo = Math.max(0, Math.min(96, lo + d * 12));
    hi = lo + 36 - 1;
  }

  // follow the playhead horizontally while playing and nothing is being touched
  const head = $derived(pos < 0 ? -1 : pos % trackLen);
  $effect(() => {
    if (head < 0 || drag || !scroller) return;
    const x = head * CELL;
    const w = scroller.clientWidth - KEYS_W;
    if (x < scroller.scrollLeft || x > scroller.scrollLeft + w - CELL) scroller.scrollLeft = Math.max(0, x - CELL);
  });
  function page(d: number) {
    scroller.scrollBy({ left: d * CELL * 4, behavior: 'smooth' });
  }

  const barStyle = (b: NoteRect) => `left:${b.step * CELL + 1}px;top:${rowOf(b.pitch) * CELL + 1}px;width:${b.len * CELL - 2}px;height:${CELL - 2}px`;
</script>

<section class="roll" data-tour="grid">
  <div class="bar">
    <div class="chips" role="tablist" aria-label={tl('Track')}>
      {#each project.tracks as t, i}
        <button role="tab" class="chip" class:sel={i === track} aria-selected={i === track} onclick={() => onSel(i)}>{t.name}</button>
      {/each}
    </div>
    <div class="seg" role="group" aria-label={tl('View')}>
      <button onclick={onGrid}>{tl('Step')}</button>
      <button class="sel" aria-pressed="true">{tl('Roll')}</button>
    </div>
  </div>

  <div class="tools">
    <button onclick={() => octave(-1)} aria-label={tl('Octave down')}>−8va</button>
    <button onclick={() => octave(1)} aria-label={tl('Octave up')}>+8va</button>
    <button class:sel={fold} aria-pressed={fold} onclick={() => (fold = !fold)}>{tl('Scale')}</button>
    <button onclick={() => page(-1)} aria-label={tl('Back through steps')}>◀</button>
    <button onclick={() => page(1)} aria-label={tl('Forward through steps')}>▶</button>
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="scroller" bind:this={scroller} tabindex="0" role="application" aria-label={tl('Piano roll')} onkeydown={key}>
    <div class="inner" style:width={`${KEYS_W + trackLen * CELL}px`} style:height={`${RULER_H + rows.length * CELL}px`}>
      <div class="ruler" style:height={`${RULER_H}px`}>
        {#each Array.from({ length: trackLen }, (_, i) => i) as i}
          <span class:beat={i % 4 === 0} style:left={`${KEYS_W + i * CELL}px`} style:width={`${CELL}px`}>{i % 4 === 0 ? i + 1 : ''}</span>
        {/each}
      </div>
      <div class="keys">
        {#each rows as p}
          <span class="key" class:black={isBlackKey(p)} class:c={p % 12 === 0} style:height={`${CELL}px`}>{noteName(p)}</span>
        {/each}
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="surface"
        style:left={`${KEYS_W}px`}
        style:top={`${RULER_H}px`}
        style:width={`${trackLen * CELL}px`}
        style:height={`${rows.length * CELL}px`}
        style:--cell={`${CELL}px`}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={() => (drag = null)}
        oncontextmenu={(e) => e.preventDefault()}
      >
        {#each rows as p, r}
          <i class="lane" class:black={isBlackKey(p)} style:top={`${r * CELL}px`} style:height={`${CELL}px`}></i>
        {/each}
        {#if head >= 0}<i class="play" style:left={`${head * CELL}px`} style:width={`${CELL}px`}></i>{/if}
        {#each bars as b (`${b.step}:${b.pitch}`)}
          {#if rowOf(b.pitch) >= 0}
            <i
              class="note"
              class:sel={!!sel && sel.step === b.step && sel.pitch === b.pitch}
              style={barStyle(b)}
              style:background={`var(--clip-${project.tracks[track].color})`}
            >{noteName(b.pitch)}</i>
          {/if}
        {/each}
      </div>
    </div>
  </div>

  <div class="note-bar" aria-label={tl('Selected note')}>
    <span class="what">{selBar ? `${noteName(selBar.pitch)} · ${tl('step {n}', { n: selBar.step + 1 })} · ${selBar.len}` : tl('Tap a cell to add a note')}</span>
    <div class="btns">
      <button disabled={!selBar} onclick={() => setLen(-1)} aria-label={tl('Shorter note')}>{tl('Len −')}</button>
      <button disabled={!selBar} onclick={() => setLen(1)} aria-label={tl('Longer note')}>{tl('Len +')}</button>
      <button disabled={!selBar} onclick={() => shiftRow(1)} aria-label={tl('Higher')}>▲</button>
      <button disabled={!selBar} onclick={() => shiftRow(-1)} aria-label={tl('Lower')}>▼</button>
      <button disabled={!selBar} onclick={() => shiftTime(-1)} aria-label={tl('Earlier')}>◀</button>
      <button disabled={!selBar} onclick={() => shiftTime(1)} aria-label={tl('Later')}>▶</button>
      <button disabled={!selBar} class="danger" onclick={removeSelected}>{tl('Delete')}</button>
    </div>
    <div class="props">
      <Slider label={tl('Volume')} value={selStep?.vel ?? 0.9} min={0.05} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => selBar && store.setStep(track, selBar.step, { vel: v })} />
      {#if mono}
        <div class="toggles">
          <button disabled={!selBar} class:sel={!!selStep?.slide} aria-pressed={!!selStep?.slide} onclick={() => selBar && store.setStep(track, selBar.step, { slide: !selStep?.slide })}>{tl('Slide')}</button>
          <button disabled={!selBar} class:sel={!!selStep?.accent} aria-pressed={!!selStep?.accent} onclick={() => selBar && store.setStep(track, selBar.step, { accent: !selStep?.accent })}>{tl('Accent')}</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">{tl('Tap — note · drag right — length · tap the selected note again — delete')}</p>
</section>

<style>
  .roll { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; display: flex; flex-direction: column; gap: 6px; }
  .bar { display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; flex-wrap: wrap; gap: 2px; }
  .chip { min-height: var(--ctl); padding: 0 8px; font-size: var(--fs-body); }
  .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .tools { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }

  .scroller { position: relative; overflow: auto; height: min(52vh, 420px); border: 1px solid var(--border); border-radius: var(--r-cell); background: var(--surface-0); overscroll-behavior: contain; }
  .inner { position: relative; }
  .ruler { position: sticky; top: 0; z-index: 3; background: var(--surface-1); border-bottom: 1px solid var(--border); }
  .ruler span { position: absolute; top: 0; height: 100%; font-size: var(--fs-label); line-height: 28px; padding-left: 4px; color: var(--text-2); box-sizing: border-box; }
  .ruler span.beat { border-left: 1px solid var(--border); color: var(--text-1); }
  .keys { position: sticky; left: 0; z-index: 2; width: var(--ctl); background: var(--surface-1); }
  .key { display: flex; align-items: center; justify-content: flex-end; padding-right: 4px; box-sizing: border-box; font-size: var(--fs-label); color: var(--text-1); background: var(--surface-2); border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); }
  .key.black { background: var(--key-black); color: var(--text-2); }
  .key.c { font-weight: 700; }
  .surface { position: absolute; touch-action: pan-y; user-select: none; -webkit-touch-callout: none; cursor: crosshair;
    background-image: linear-gradient(to right, var(--border) 1px, transparent 1px);
    background-size: var(--cell) var(--cell); }
  .surface::after { content: ''; position: absolute; inset: 0; pointer-events: none; background-image: linear-gradient(to right, var(--surface-3) 2px, transparent 2px); background-size: calc(var(--cell) * 4) 100%; }
  .lane { position: absolute; left: 0; right: 0; border-bottom: 1px solid var(--border); background: transparent; pointer-events: none; }
  .lane.black { background: rgba(0, 0, 0, .18); }
  .play { position: absolute; top: 0; bottom: 0; background: var(--accent); opacity: .16; pointer-events: none; }
  .note { position: absolute; box-sizing: border-box; border-radius: var(--r-cell); border: 1px solid rgba(0, 0, 0, .35); color: var(--on-track); font-size: var(--fs-label); font-style: normal; line-height: 1; padding: 4px; overflow: hidden; pointer-events: none; }
  .note.sel { outline: 2px solid var(--text-1); outline-offset: 1px; z-index: 1; }

  .note-bar { display: flex; flex-direction: column; gap: 4px; min-height: 196px; }
  .what { font-size: var(--fs-body); color: var(--text-2); height: 22px; line-height: 22px; }
  .btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
  .btns button { min-height: var(--ctl); padding: 0 2px; font-size: var(--fs-body); }
  .danger { color: var(--danger); }
  .props { display: flex; flex-direction: column; gap: 2px; }
  .toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .hint { margin: 0 4px; font-size: var(--fs-label); color: var(--text-2); }
</style>
