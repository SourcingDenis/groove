<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { onMount, untrack } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { canSlide } from '../engine/sequencer';
  import { DEFAULT_NOTES, isPoly, type Project } from '../model';
  import { isBlackKey, noteName } from '../notes';
  import { addNote, clampLen, clippedByLoop, gridLevel, noteAt, type NoteRect, rects, removePitch, rowsFor, rulerLabel, shiftPitch, soundingLen, windowFor } from '../pianoroll';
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
  const total = $derived(pattern.length);
  const rulerSteps = $derived(Array.from({ length: total }, (_, i) => i));
  const tonic = (p: number) => (((p - project.key.root) % 12) + 12) % 12 === 0;
  const GRIP = 18;
  /** what the engine really plays for a bar, and the badges that change how it plays */
  function info(b: NoteRect) {
    const s = row[b.step];
    const sounding = soundingLen(row, b.step, trackLen, mono);
    const badges: string[] = [];
    if (s.slide && mono) badges.push('S');
    if (s.accent && mono) badges.push('A');
    if ((s.ratchet ?? 1) > 1) badges.push(`×${s.ratchet}`);
    if ((s.prob ?? 1) < 1) badges.push(`${Math.round(s.prob * 100)}%`);
    if (s.nudge) badges.push(s.nudge < 0 ? '‹' : '›');
    return { sounding, cut: sounding < b.len, loopCut: clippedByLoop(s, b.step, trackLen), vel: s.vel ?? 0.9, badges };
  }
  const whole = (n: number) => Math.round(n);
  let tip = $state<{ step: number; pitch: number; len: number } | null>(null);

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
    const el = e.currentTarget as HTMLElement;
    // the grip on the right edge of the selected note stretches it right away
    if (selBar && pitch === selBar.pitch) {
      const x = e.clientX - el.getBoundingClientRect().left;
      const end = (selBar.step + selBar.len) * CELL;
      if (x >= end - GRIP && x <= end + 4) {
        el.setPointerCapture(e.pointerId);
        drag = { step: selBar.step, pitch, startX: e.clientX, moved: true, wasSelected: true, created: false };
        return;
      }
    }
    if (pitch === undefined || step < 0 || step >= trackLen) return;
    el.setPointerCapture(e.pointerId);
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
    tip = { step: drag.step, pitch: drag.pitch, len };
  }

  function up() {
    if (!drag) return;
    const d = drag;
    drag = null;
    tip = null;
    // a plain tap on the note that was already selected removes it
    if (!d.moved && d.wasSelected && !d.created) removeSelected();
  }

  function eraseAll() {
    store.deleteClips([track], project.current);
    sel = null;
    notifyUndo(tl('Clip erased'), store);
  }

  function removeSelected() {
    if (!selBar) return;
    store.setStep(track, selBar.step, removePitch(row[selBar.step], selBar.pitch));
    sel = null;
    notifyUndo(tl('Note deleted'), store);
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
    <button onclick={() => page(-1)} aria-label={tl('Back through steps')}><Icon name="left" /></button>
    <button onclick={() => page(1)} aria-label={tl('Forward through steps')}><Icon name="right" /></button>
    <button class="danger" disabled={!pattern.has[track]} onclick={eraseAll}>{tl('Erase all')}</button>
  </div>

  <div class="map" aria-hidden="true" title={tl('Visible range')}>
    <i class="win" style:left={`${(lo / 128) * 100}%`} style:width={`${((hi - lo + 1) / 128) * 100}%`}></i>
    {#each bars as b}<i class="dot" style:left={`${(b.pitch / 128) * 100}%`}></i>{/each}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="scroller" bind:this={scroller} tabindex="0" role="application" aria-label={tl('Piano roll')} onkeydown={key}>
    <div class="inner" style:width={`${KEYS_W + total * CELL}px`} style:height={`${RULER_H + rows.length * CELL}px`}>
      <div class="ruler" style:height={`${RULER_H}px`}>
        {#each rulerSteps as i}
          <span class={gridLevel(i)} class:out={i >= trackLen} class:now={i === head} style:left={`${KEYS_W + i * CELL}px`} style:width={`${CELL}px`}>{rulerLabel(i)}</span>
        {/each}
      </div>
      {#if total > trackLen}
        <i class="beyond" style:left={`${KEYS_W + trackLen * CELL}px`} style:top={`${RULER_H}px`} style:width={`${(total - trackLen) * CELL}px`} style:height={`${rows.length * CELL}px`}></i>
      {/if}
      <i class="loopend" style:left={`${KEYS_W + trackLen * CELL - 2}px`} style:height={`${RULER_H + rows.length * CELL}px`}><b>{tl('Loop end')}</b></i>
      <div class="keys">
        {#each rows as p}
          <span class="key" class:black={isBlackKey(p)} class:c={p % 12 === 0} class:tonic={tonic(p)} style:height={`${CELL}px`}>{noteName(p)}</span>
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
        onpointercancel={() => { drag = null; tip = null; }}
        oncontextmenu={(e) => e.preventDefault()}
      >
        {#each rows as p, r}
          <i class="lane" class:black={isBlackKey(p)} class:tonic={tonic(p)} class:c={p % 12 === 0} style:top={`${r * CELL}px`} style:height={`${CELL}px`}></i>
        {/each}
        {#if head >= 0}<i class="play" style:left={`${head * CELL}px`} style:width={`${CELL}px`}></i>{/if}
        {#each bars as b (`${b.step}:${b.pitch}`)}
          {#if rowOf(b.pitch) >= 0}
            {@const n = info(b)}
            {@const on = !!sel && sel.step === b.step && sel.pitch === b.pitch}
            <i
              class="note"
              class:sel={on}
              class:loopcut={n.loopCut}
              style={barStyle(b)}
              style:background={`var(--clip-${project.tracks[track].color})`}
              title={n.cut ? tl('Cut by the next note') : n.loopCut ? tl('Cut by the loop end') : undefined}
            >
              {#if n.cut}<u class="ghost" style:left={`${n.sounding * CELL - 2}px`}></u>{/if}
              <span class="txt">{noteName(b.pitch)}{#if n.badges.length} <em>{n.badges.join(' ')}</em>{/if}{#if n.cut || n.loopCut} <em><Icon name="scissors" size={12} /></em>{/if}</span>
              <u class="vel" style:width={`${whole(n.vel * 100)}%`}></u>
              {#if on}<u class="grip" style:width={`${GRIP}px`}></u>{/if}
            </i>
          {/if}
        {/each}
        {#if tip && rowOf(tip.pitch) >= 0}
          <i class="tip" style:left={`${(tip.step + tip.len) * CELL}px`} style:top={`${Math.max(0, rowOf(tip.pitch) * CELL - 24)}px`}>{tl('{n} steps · to {end}', { n: tip.len, end: tip.step + tip.len })}</i>
        {/if}
      </div>
    </div>
  </div>

  <div class="note-bar" aria-label={tl('Selected note')}>
    <span class="what">{selBar ? `${noteName(selBar.pitch)} · ${tl('step {n}', { n: selBar.step + 1 })} · ${selBar.len}` : tl('Tap a cell to add a note')}</span>
    <div class="btns">
      <button disabled={!selBar} onclick={() => setLen(-1)} aria-label={tl('Shorter note')}>{tl('Len −')}</button>
      <button disabled={!selBar} onclick={() => setLen(1)} aria-label={tl('Longer note')}>{tl('Len +')}</button>
      <button disabled={!selBar} onclick={() => shiftRow(1)} aria-label={tl('Higher')}><Icon name="up" /></button>
      <button disabled={!selBar} onclick={() => shiftRow(-1)} aria-label={tl('Lower')}><Icon name="down" /></button>
      <button disabled={!selBar} onclick={() => shiftTime(-1)} aria-label={tl('Earlier')}><Icon name="left" /></button>
      <button disabled={!selBar} onclick={() => shiftTime(1)} aria-label={tl('Later')}><Icon name="right" /></button>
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
  <Help text={tl('Tap — note · drag right — length · tap the selected note again — delete')} />
</section>

<style>
  .roll { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; display: flex; flex-direction: column; gap: 6px; }
  .bar { display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; flex-wrap: wrap; gap: 2px; }
  .chip { min-height: var(--ctl); padding: 0 8px; font-size: var(--fs-body); }
  .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .tools { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2px; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }

  .scroller { position: relative; overflow: auto; height: min(52vh, 420px); border: 1px solid var(--border); border-radius: var(--r-cell); background: var(--surface-0); overscroll-behavior: contain; }
  .inner { position: relative; }
  .ruler { position: sticky; top: 0; z-index: 3; background: var(--surface-1); border-bottom: 1px solid var(--border); }
  .ruler span { position: absolute; bottom: 0; box-sizing: border-box; font-size: var(--fs-label); line-height: 16px; padding-left: 4px; color: var(--text-2); border-left: 1px solid var(--divider); height: 8px; }
  .ruler span.beat { height: 16px; border-left-color: var(--text-3); color: var(--text-1); }
  .ruler span.bar { height: 100%; border-left: 2px solid var(--text-1); color: var(--text-1); font-weight: 700; line-height: 26px; }
  .ruler span.out { opacity: .35; }
  .ruler span.now { background: color-mix(in srgb, var(--accent) 35%, transparent); }
  .keys { position: sticky; left: 0; z-index: 2; width: 48px; background: var(--surface-1); }
  .key { display: flex; align-items: center; justify-content: flex-end; padding-right: 4px; box-sizing: border-box; font-size: var(--fs-label); color: var(--on-text); background: var(--on); border-bottom: 1px solid var(--surface-3); border-right: 1px solid var(--border); }
  .key.black { background: var(--key-black); color: var(--text-2); width: 70%; margin-left: 30%; border-radius: 0 var(--r-cell) var(--r-cell) 0; border-bottom-color: var(--surface-1); }
  .key.c { font-weight: 700; border-bottom: 2px solid var(--text-3); }
  .key.tonic { box-shadow: inset 4px 0 0 var(--accent); }
  .surface { position: absolute; touch-action: pan-y; user-select: none; -webkit-touch-callout: none; cursor: crosshair;
    background-image:
      linear-gradient(to right, var(--text-3) 2px, transparent 2px),
      linear-gradient(to right, var(--border) 1px, transparent 1px),
      linear-gradient(to right, var(--divider) 1px, transparent 1px);
    background-size: calc(var(--cell) * 16) 100%, calc(var(--cell) * 4) 100%, var(--cell) 100%; }
  .beyond { position: absolute; pointer-events: none; z-index: 1; background: repeating-linear-gradient(135deg, rgba(0, 0, 0, .5) 0 6px, rgba(0, 0, 0, .25) 6px 12px); }
  .loopend { position: absolute; top: 0; width: 2px; background: var(--accent); z-index: 4; pointer-events: none; }
  .loopend b { position: absolute; top: 2px; right: 4px; font-size: var(--fs-caption); line-height: 1; color: var(--on-accent); background: var(--accent); padding: 2px 4px; border-radius: var(--r-cell); white-space: nowrap; }
  .lane { position: absolute; left: 0; right: 0; border-bottom: 1px solid var(--divider); background: transparent; pointer-events: none; }
  .lane.black { background: rgba(0, 0, 0, .18); }
  .lane.c { border-bottom: 1px solid var(--text-3); }
  .lane.tonic { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .play { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 16%, transparent); border-left: 2px solid var(--accent); box-sizing: border-box; pointer-events: none; }
  .note { position: absolute; box-sizing: border-box; border-radius: var(--r-cell); border: 1px solid rgba(0, 0, 0, .35); box-shadow: inset 3px 0 0 rgba(255, 255, 255, .9); color: var(--on-track); font-size: var(--fs-label); font-style: normal; line-height: 1; padding: 4px 4px 4px 7px; overflow: hidden; pointer-events: none; }
  .note.sel { outline: 2px solid var(--text-1); outline-offset: 1px; z-index: 1; overflow: visible; }
  .note.loopcut { border-right: 3px dashed var(--danger); }
  .note .txt { position: relative; white-space: nowrap; }
  .note em { font-style: normal; font-weight: 700; opacity: .8; }
  .note .ghost { position: absolute; top: 0; bottom: 0; right: 0; background: repeating-linear-gradient(135deg, rgba(0, 0, 0, .45) 0 4px, rgba(0, 0, 0, .15) 4px 8px); border-left: 2px solid rgba(0, 0, 0, .7); }
  .note .vel { position: absolute; left: 0; bottom: 0; height: 4px; background: rgba(0, 0, 0, .55); }
  .note .grip { position: absolute; right: -1px; top: -1px; bottom: -1px; border-radius: 0 var(--r-cell) var(--r-cell) 0; background: var(--text-1); opacity: .9;
    background-image: linear-gradient(to right, transparent 5px, var(--surface-0) 5px 7px, transparent 7px 11px, var(--surface-0) 11px 13px, transparent 13px); }
  .tip { position: absolute; z-index: 5; transform: translateX(-100%); font-style: normal; font-size: var(--fs-caption); line-height: 1; padding: 4px 6px; border-radius: var(--r-cell); background: var(--text-1); color: var(--surface-0); pointer-events: none; white-space: nowrap; }
  .map { position: relative; height: 10px; margin: 0 4px; background: var(--surface-0); border: 1px solid var(--divider); border-radius: var(--r-cell); }
  .map .win { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--selected) 45%, transparent); border: 1px solid var(--selected); box-sizing: border-box; }
  .map .dot { position: absolute; top: 3px; width: 3px; height: 3px; background: var(--text-1); }

  .note-bar { display: flex; flex-direction: column; gap: 4px; min-height: 196px; }
  .what { font-size: var(--fs-body); color: var(--text-2); height: 22px; line-height: 22px; }
  .btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
  .btns button { min-height: var(--ctl); padding: 0 2px; font-size: var(--fs-body); }
  .props { display: flex; flex-direction: column; gap: 2px; }
  .toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .hint { margin: 0 4px; font-size: var(--fs-label); color: var(--text-2); }
</style>
