<script lang="ts" module>
  import type { TrackKind } from '../model';
  import type { Hits } from '../stepops';
  /** copied steps: they can be pasted into another clip or track */
  let copied: { kind: TrackKind; hits: Hits } | null = null;
  let gestures = 0;
</script>

<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { barsText, tl } from '../i18n.svelte';
  import { onMount, type Snippet, untrack } from 'svelte';
  import { keysFree, usesArrows } from './keys';
  import { copyDrag, feel, forClips } from './feel.svelte';
  import { notify, notifyUndo } from './toast.svelte';
  import type { Store } from '../store/store';
  import { noteName } from '../notes';
  import { DEFAULT_NOTES, LENGTHS, type Step, type Track } from '../model';
  import { copyHits, copySteps, euclidFill, hitsIn, humanize, moveHits, pasteHits, pasteSteps, randomize, removeHits, rotate, clearSteps } from '../stepops';
  import { mulberry32, newSeed } from '../lab/generate';
  import { condLabel } from '../engine/sequencer';

  interface Props {
    store: Store;
    /** the scene shown: another one has other steps */
    scene: number;
    tracks: Track[];
    steps: Step[][];
    /** bar length of the pattern */
    length: number;
    trackLen: number[];
    /** per track: steps since its clip started, -1 when that track isn't playing this pattern */
    pos: number[];
    /** the track shown on a phone */
    sel: number;
    onSel: (track: number) => void;
    onLength: (n: number) => void;
    onTrackLen: (track: number, n: number) => void;
    onToggle: (track: number, step: number) => void;
    onEdit: (track: number, step: number) => void;
    onMute: (track: number) => void;
    onSolo: (track: number) => void;
    /** switch the selected (melodic) track to the piano roll */
    onRoll?: (track: number) => void;
    /** replace a track's steps with the result of an operation, as one undo step */
    /** a page of steps was just cleared (offer Undo) */
    onCleared?: () => void;
    onRow: (track: number, op: (row: Step[], n: number, template: Step) => Step[]) => void;
    /** what stands before and after the grid's own buttons on a wide screen; `lead` brings its own length switch */
    lead?: Snippet;
    tail?: Snippet;
  }
  let { store, scene, tracks, steps, length, trackLen, pos, sel, onSel, onLength, onTrackLen, onToggle, onEdit, onMute, onSolo, onRoll, onRow, onCleared, lead, tail }: Props = $props();

  const LONG_PRESS_MS = 350;

  // Tools for the selected track: rotate, humanize, Euclid, randomize, copy/paste a page
  let hum = $state(0.5);
  let euK = $state(4);
  let dens = $state(0.4);
  let clip = $state<Step[] | null>(null);
  const tt = $derived(Math.min(sel, tracks.length - 1));
  const rng = () => mulberry32(newSeed());
  const range = () => ({ from: first, count: Math.max(0, Math.min(PAGE, trackLen[tt] - first)) });
  const toolMax = $derived(Math.max(1, trackLen[tt] ?? 16));

  // Phones show one track at a time (8 rows won't fit); wide screens show them all.
  let narrow = $state(false);
  onMount(() => {
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  const visible = $derived(narrow ? [Math.min(sel, tracks.length - 1)] : tracks.map((_, i) => i));
  const hasNotes = (t: number) => steps[t].slice(0, trackLen[t]).some((x) => x.on);

  // 16 steps per page; longer patterns get page buttons
  const PAGE = 16;
  let page = $state(0);
  let follow = $state(true);
  const pages = $derived(Math.max(1, Math.ceil(length / PAGE)));
  const shown = $derived(Math.min(page, pages - 1));
  const first = $derived(shown * PAGE);
  const playheadOf = (t: number) => ((pos[t] ?? -1) < 0 ? -1 : pos[t] % Math.max(1, trackLen[t] ?? length));
  // follow the playhead between pages, but never while a finger is on the grid
  $effect(() => {
    const t = visible[0] ?? 0;
    if (!follow || (pos[t] ?? -1) < 0 || g) return;
    const p = Math.floor(playheadOf(t) / PAGE);
    if (p !== page) page = p;
  });

  /**
   * One gesture on the grid:
   *  - quick tap            -> toggle that step (on release)
   *  - hold ~350 ms         -> open the step editor
   *  - press and drag over  -> paint the same state across the cells you cross
   * Rows never reflow while a finger is down, so a touch can't land on a shifted cell.
   * A mouse can do more: drag a step that is on to move it (Alt leaves a copy), Shift + drag to choose several,
   * and rub steps out with the right button.
   */
  interface Gesture { t: number; s: number; timer: ReturnType<typeof setTimeout>; long: boolean; painting: boolean; paint: boolean; mouse?: MouseGesture; x: number }
  interface MouseGesture { kind: 'move' | 'pick' | 'rub'; base: Step[]; sel: number[]; copy: boolean; key: string; moved: boolean; n: number }
  let g: Gesture | null = null;

  // --- chosen steps: of one track at a time ---
  let picked = $state.raw<{ t: number; steps: number[] } | null>(null);
  /** the row as the store has it: a plain object, which edits never change in place */
  const raw = (t: number): Step[] => store.get().patterns[scene].steps[t];
  const chosen = $derived(picked ? picked.steps.filter((s) => s < trackLen[picked!.t] && steps[picked!.t]?.[s]?.on) : []);
  /** the row worked on last: what ⌘A takes when nothing is chosen */
  let touched: number | null = null;
  const isChosen = (t: number, s: number) => picked?.t === t && chosen.includes(s);
  // `project` is a new object after every edit, so the numbers themselves are compared
  const shownScene = $derived(scene);
  $effect(() => {
    void shownScene;
    touched = tt;
    untrack(() => (picked = null));
  });
  const write = (t: number, row: Step[], sel: number[], key: string) => {
    store.setRow(t, row, key);
    picked = { t, steps: sel };
  };
  const newKey = () => `roll:${++gestures}`;

  function mouseDown(e: PointerEvent, t: number, s: number): MouseGesture | undefined {
    const base = raw(t);
    const begun = { base, copy: copyDrag(e), key: newKey(), moved: false, n: 0 };
    if (e.button === 2) {
      const m: MouseGesture = { ...begun, kind: 'rub', sel: [] };
      rub(m, t, s);
      return m;
    }
    if (e.shiftKey) return { ...begun, kind: 'pick', sel: picked?.t === t ? chosen : [] };
    if (base[s].on) return { ...begun, kind: 'move', sel: isChosen(t, s) ? chosen : [s] };
  }
  function rub(m: MouseGesture, t: number, s: number) {
    const row = raw(t);
    if (!row[s]?.on) return;
    m.n++;
    store.setRow(t, removeHits(row, [s]), m.key);
  }
  function mouseEnter(m: MouseGesture, t: number, s: number) {
    const from = g!;
    // the row the drag began on keeps it; only rubbing out goes over the others
    if (m.kind === 'rub') { rub(m, t, s); return; }
    if (s >= trackLen[from.t]) return;
    m.moved = true;
    if (m.kind === 'pick') {
      const n = trackLen[from.t];
      picked = { t: from.t, steps: [...new Set([...m.sel, ...hitsIn(raw(from.t), n, from.s, s)])] };
      return;
    }
    const to = moveHits(m.base, trackLen[from.t], m.sel, s - from.s, m.copy);
    write(from.t, to.row, to.sel, m.key);
  }
  function mouseUp(m: MouseGesture, t: number, s: number) {
    if (m.kind === 'rub') { if (m.n > 1) notifyUndo(tl('Steps deleted: {n}', { n: m.n }), store); return; }
    if (m.moved) return;
    if (m.kind === 'pick') {
      if (raw(t)[s].on) picked = { t, steps: m.sel.includes(s) ? m.sel.filter((x) => x !== s) : [...m.sel, s] };
      return;
    }
    picked = null;
    onToggle(t, s);
  }

  let section: HTMLElement;
  /** Listens on the window, as the piano roll does: no click into the grid is needed first. */
  function key(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (!keysFree(e, section) || forClips(e) || e.altKey) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.shiftKey) return;
    const t = picked && chosen.length ? picked.t : Math.min(touched ?? tt, tracks.length - 1);
    const n = trackLen[t];
    const sel = chosen;
    const move = (by: number) => {
      const to = moveHits(raw(t), n, sel, by);
      if (to.sel[0] !== Math.min(...sel)) write(t, to.row, to.sel, 'stepshift');
    };
    const erase = () => {
      write(t, removeHits(raw(t), sel), [], newKey());
      notifyUndo(sel.length > 1 ? tl('Steps deleted: {n}', { n: sel.length }) : tl('Step cleared'), store);
    };
    const copy = () => {
      const hits = copyHits(raw(t), n, sel);
      if (hits) { copied = { kind: tracks[t].kind, hits }; feel.copied = 'notes'; }
    };
    const put = (c: { kind: TrackKind; hits: Hits }, at: number) => {
      const own = (k: TrackKind) => (k === 'sampler' ? 'slices' : MELODIC(k) ? 'notes' : 'drum');
      const kind = tracks[t].kind;
      const to = pasteHits(raw(t), n, at, c.hits, own(kind) === own(c.kind) ? undefined : kind === 'sampler' ? [0] : [...(DEFAULT_NOTES[kind] ?? [])]);
      if (to.sel.length) write(t, to.row, to.sel, newKey());
      if (to.lost) notify(tl('Did not fit into the clip: {n}. Make the clip longer.', { n: to.lost }));
    };
    const after = () => { const c = copyHits(raw(t), n, sel); return c && c.from + c.span; };
    const keys: Record<string, () => void> = mod
      ? {
          KeyA: () => (picked = { t, steps: hitsIn(raw(t), n) }),
          KeyV: () => { if (copied) put(copied, after() ?? copied.hits.from); },
          ...(sel.length ? {
            KeyC: copy, KeyX: () => { copy(); erase(); },
            KeyD: () => { const hits = copyHits(raw(t), n, sel); if (hits) put({ kind: tracks[t].kind, hits }, hits.from + hits.span); },
          } : {}),
        }
      : sel.length
        ? { ArrowLeft: () => move(-1), ArrowRight: () => move(1), Delete: erase, Backspace: erase, Escape: () => (picked = null) }
        : {};
    if (e.code.startsWith('Arrow') && usesArrows(el)) return;
    const fn = keys[e.code];
    if (fn) { e.preventDefault(); feel.pane = 'editor'; fn(); }
  }

  function down(e: PointerEvent, t: number, s: number) {
    const mouse = e.pointerType === 'mouse';
    if (g || (e.button > 0 && !(mouse && e.button === 2)) || !inRange(t, s)) return;
    // touch pointers are captured by the first cell; release so dragging reaches the others
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* no active pointer */ }
    getSelection()?.removeAllRanges(); // text marked elsewhere would claim the next ⌘C
    touched = t;
    const m = mouse ? mouseDown(e, t, s) : undefined;
    if (!m) picked = null;
    const timer = setTimeout(() => {
      if (g && !g.painting && !g.mouse?.moved && (!g.mouse || g.mouse.kind === 'move')) {
        g.long = true;
        navigator.vibrate?.(15);
        onEdit(g.t, g.s);
      }
    }, LONG_PRESS_MS);
    g = { t, s, timer, long: false, painting: false, paint: false, mouse: m, x: e.clientX };
  }

  const inRange = (t: number, s: number) => s < (trackLen[t] ?? length);

  /** a mouse that has begun to drag is not holding the step to open it */
  function slide(e: PointerEvent) {
    if (g?.mouse && Math.abs(e.clientX - g.x) > 3) clearTimeout(g.timer);
  }

  function enter(t: number, s: number) {
    if (g?.mouse && !g.long) { if (s !== g.s || t !== g.t || g.mouse.moved) { clearTimeout(g.timer); mouseEnter(g.mouse, t, s); } return; }
    if (!inRange(t, s)) return;
    if (!g || g.long || (t === g.t && s === g.s)) return;
    clearTimeout(g.timer);
    if (!g.painting) {
      g.painting = true;
      g.paint = !steps[g.t][g.s].on;
      if (steps[g.t][g.s].on !== g.paint) onToggle(g.t, g.s);
    }
    if (steps[t][s].on !== g.paint) onToggle(t, s);
  }

  function end() {
    if (!g) return;
    clearTimeout(g.timer);
    if (g.mouse) { if (!g.long) mouseUp(g.mouse, g.t, g.s); }
    else if (!g.long && !g.painting) onToggle(g.t, g.s);
    g = null;
  }

  function cancel() {
    if (g) clearTimeout(g.timer);
    g = null;
  }

  // keyboard: Enter / Space toggles (a click with no pointer), Shift+Enter opens the editor
  function click(e: MouseEvent, t: number, s: number) {
    if (e.detail !== 0 || !inRange(t, s)) return;
    if (e.shiftKey) onEdit(t, s);
    else onToggle(t, s);
  }

  const MELODIC = (k: Track['kind']) => k !== 'kick' && k !== 'snare' && k !== 'hat' && k !== 'sampler';

  function label(track: Track, step: Step): string {
    if (!step.on) return '';
    if (track.kind === 'sampler') return String((step.notes[0] ?? 0) + 1);
    if (MELODIC(track.kind) && step.notes.length) {
      return step.notes.length > 1 ? `${noteName(step.notes[0])}+` : noteName(step.notes[0]);
    }
    return '';
  }

  function describe(track: Track, step: Step, s: number): string {
    const bits = [tl('{name} step {n}', { name: track.name, n: s + 1 })];
    if (step.on) {
      bits.push(tl('on'));
      if (step.prob < 1) bits.push(tl('probability {n}%', { n: Math.round(step.prob * 100) }));
      if (step.ratchet > 1) bits.push(tl('ratchet {n}', { n: step.ratchet }));
      if (step.slide) bits.push(tl('slide'));
      if (step.accent) bits.push(tl('accent'));
      if (step.locks) bits.push(tl('own sound'));
      if (step.cond === 'fill') bits.push(tl('only with FILL'));
      if (step.cond === 'nofill') bits.push(tl('without FILL'));
      if (step.cond === 'first') bits.push(tl('first pass only'));
      if (step.cond === 'notfirst') bits.push(tl('not on the first pass'));
      if (step.every) bits.push(tl('pass {a} of every {b}', { a: step.every[0], b: step.every[1] }));
    }
    return bits.join(', ');
  }
</script>

<svelte:window onpointerup={end} onpointercancel={cancel} onpointermove={slide} onkeydown={key} />

<section class="grid" class:wide={!narrow} data-tour="grid" bind:this={section}>
  <div class="topline">
  <div class="bar">
    {@render lead?.()}
    {#if !lead}
      <div class="seg" role="group" aria-label={tl('Pattern length')}>
        <span class="cap">{tl('Length')}</span>
        {#each LENGTHS as n}
          <button class:sel={n === length} aria-pressed={n === length} aria-label={barsText(n / 16)} onclick={() => onLength(n)}>{n}</button>
        {/each}
      </div>
    {/if}
    {#if onRoll && narrow && MELODIC(tracks[sel]?.kind)}
      <div class="seg" role="group" aria-label={tl('View')}>
        <button class="sel" aria-pressed="true">{tl('Step')}</button>
        <button onclick={() => onRoll(sel)}>{tl('Roll')}</button>
      </div>
    {/if}
    {#if pages > 1}
      <div class="seg" role="group" aria-label={tl('Step page')}>
        {#each Array.from({ length: pages }, (_, i) => i) as i}
          <button class:sel={i === shown} aria-pressed={i === shown} aria-label={tl('Steps {a}–{b}', { a: i * PAGE + 1, b: i * PAGE + PAGE })} onclick={() => { page = i; follow = false; }}>{pages > 4 ? i + 1 : `${i * PAGE + 1}–${i * PAGE + PAGE}`}</button>
        {/each}
      </div>
      <button class="follow" class:sel={follow} aria-pressed={follow} onclick={() => (follow = !follow)}>{tl('Follow')}</button>
    {/if}
  </div>
  <details class="tools" data-tour="step-tools">
    <summary>{tl('Tools')} · {tracks[tt]?.name}</summary>
    <div class="trow">
      <Help article="polymeter" /><span class="cap">{tl('Rotate')}</span>
      <button aria-label={tl('Rotate left')} onclick={() => onRow(tt, (r, n) => rotate(r, n, -1))}><Icon name="left" /></button>
      <button aria-label={tl('Rotate right')} onclick={() => onRow(tt, (r, n) => rotate(r, n, 1))}><Icon name="right" /></button>
      <button onclick={() => onRow(tt, (r, n) => rotate(r, n, 4))}>+4</button>
    </div>
    <div class="trow">
      <label class="cap" for="hum">{tl('Humanize')}</label>
      <input id="hum" type="range" min="0" max="1" step="0.05" bind:value={hum} />
      <button onclick={() => onRow(tt, (r, n) => humanize(r, n, hum, rng()))}>{tl('Apply')}</button>
    </div>
    <div class="trow">
      <label class="cap" for="euk">{tl('Euclid')}</label>
      <input id="euk" type="range" min="1" max={toolMax} step="1" bind:value={euK} />
      <span class="lenv">{Math.min(euK, toolMax)}/{toolMax}</span>
      <button onclick={() => onRow(tt, (r, n, tpl) => euclidFill(r, n, Math.min(euK, n), 0, tpl))}>{tl('Fill')}</button>
    </div>
    <div class="trow">
      <label class="cap" for="dens">{tl('Random')}</label>
      <input id="dens" type="range" min="0.05" max="1" step="0.05" bind:value={dens} />
      <button onclick={() => onRow(tt, (r, n, tpl) => randomize(r, n, dens, rng(), tpl))}>{tl('Roll')}</button>
    </div>
    <div class="trow">
      <span class="cap">{tl('Page')}</span>
      <button onclick={() => { const { from, count } = range(); clip = copySteps(steps[tt], from, count); }}>{tl('Copy')}</button>
      <button disabled={!clip} onclick={() => { const { from } = range(); const c = clip; if (c) onRow(tt, (r, n) => pasteSteps(r, n, from, c)); }}>{tl('Paste')}</button>
      <button onclick={() => { const { from, count } = range(); onRow(tt, (r) => clearSteps(r, from, count)); onCleared?.(); }}>{tl('Clear')}</button>
    </div>
  </details>
  {@render tail?.()}
  </div>
  {#if narrow}
    <div class="chips" role="tablist" aria-label={tl('Track')}>
      {#each tracks as track, t}
        <button role="tab" class="chip" class:sel={t === visible[0]} aria-selected={t === visible[0]} onclick={() => onSel(t)}>
          {track.name}{#if hasNotes(t)}<i class="dot" aria-label={tl('has steps')}></i>{/if}
        </button>
      {/each}
    </div>
  {/if}
  {#each visible as t (t)}
    {@const track = tracks[t]}
    <div class="row">
      <div class="head">
        {#if narrow}<span class="label">{track.name}</span>
        {:else}<button class="label pick" class:sel={t === tt} aria-pressed={t === tt} onclick={() => onSel(t)}>{track.name}</button>{/if}
        {#if onRoll && !narrow && MELODIC(track.kind)}<button class="rollbtn" onclick={() => onRoll(t)}>{tl('Roll')}</button>{/if}
        <button class="len" aria-label={tl('Shorter: {name}', { name: track.name })} disabled={trackLen[t] <= 1} onclick={() => onTrackLen(t, trackLen[t] - 1)}>−</button>
        <span class="lenv" aria-label={tl('Track length {name}', { name: track.name })}>{trackLen[t]}</span>
        <button class="len" aria-label={tl('Longer: {name}', { name: track.name })} disabled={trackLen[t] >= length} onclick={() => onTrackLen(t, trackLen[t] + 1)}>+</button>
        <button class="m" class:active={track.muted} onclick={() => onMute(t)} aria-pressed={track.muted}>M</button>
        <button class="s" class:active={track.solo} onclick={() => onSolo(t)} aria-pressed={track.solo}>S</button>
      </div>
      <div class="cells">
        {#each steps[t].slice(first, first + PAGE) as step, i}
          {@const s = first + i}
          <button
            class="cell"
            class:on={step.on}
            class:picked={isChosen(t, s)}
            class:beat={s % 4 === 0}
            class:play={s === playheadOf(t)}
            class:out={s >= trackLen[t]}
            aria-disabled={s >= trackLen[t]}
            class:chance={step.on && step.prob < 1}
            class:acc={step.on && !!step.accent}
            onpointerdown={(e) => down(e, t, s)}
            onpointerenter={() => enter(t, s)}
            onclick={(e) => click(e, t, s)}
            oncontextmenu={(e) => e.preventDefault()}
            aria-label={describe(track, step, s)}
            aria-pressed={step.on}
          >
            {label(track, step)}
            {#if step.on && step.ratchet > 1}<i class="rat">{step.ratchet}</i>{/if}
            {#if step.on && (step.slide || step.locks || condLabel(step))}
              <i class="mark" aria-hidden="true">{step.slide ? '⌒' : ''}{step.locks ? '•' : ''}{condLabel(step)}</i>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  {/each}
  <Help article="steps" text={narrow ? tl('Tap to toggle a step · hold to edit its note and properties') : tl('Click to toggle a step · hold to edit it · drag a step to move it · right click to delete · Shift + drag to choose several')} />
</section>

<style>
  .grid { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; display: flex; flex-direction: column; gap: 10px; }
  .topline { display: flex; flex-direction: column; gap: 10px; }
  .row { display: flex; flex-direction: column; gap: 4px; }
  .grid.wide .row { user-select: none; }
  .head { display: flex; align-items: center; gap: 6px; }
  .label { flex: 1; font-size: var(--fs-body); color: var(--text-2); }
  .m, .s { min-width: var(--ctl); font-size: var(--fs-body); }
  .m.active { background: var(--mute); color: var(--on-mute); border-color: var(--mute); }
  .s.active { background: var(--solo); color: var(--on-solo); border-color: var(--solo); }
  .bar { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .seg { display: flex; gap: 2px; }
  .seg button { min-width: var(--ctl); padding: 0 6px; font-size: var(--fs-body); }
  .seg button.sel, .follow.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .cap { align-self: center; font-size: var(--fs-label); color: var(--text-2); padding: 0 4px; }
  .follow { font-size: var(--fs-body); padding: 0 10px; }
  .len { min-width: var(--ctl); font-size: var(--fs-title); padding: 0; }
  .lenv { min-width: 22px; text-align: center; font-size: var(--fs-body); font-variant-numeric: tabular-nums; }
  .cell.out { opacity: .25; }
  .chips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
  .chip { position: relative; min-width: 0; padding: 0 2px; font-size: var(--fs-body); }
  .chip.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .dot { position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
  /* 2 rows of 8 on phones, one row of 16 on wide screens */
  .cells { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; touch-action: none; }
  .cell {
    position: relative; min-width: 0; min-height: var(--ctl); padding: 0; border-radius: var(--r-cell); background: var(--surface-2);
    touch-action: none; font-size: var(--fs-label); color: var(--on-text); font-weight: 600;
    -webkit-touch-callout: none; user-select: none;
  }
  .cell.beat { background: var(--surface-3); }
  .cell.on { background: var(--on); border-color: var(--on); }
  .cell.chance { border-style: dashed; border-color: var(--text-2); background: var(--text-2); }
  .cell.picked { box-shadow: inset 0 0 0 3px var(--selected); }
  .cell.play { outline: 2px solid var(--accent); outline-offset: -2px; }
  .cell.play.on { background: var(--on); border-color: var(--on); }
  .cell.acc { box-shadow: inset 0 0 0 3px var(--on-text); }
  .mark { position: absolute; left: 3px; top: 1px; font-style: normal; font-size: var(--fs-label); font-weight: 700; line-height: 1; color: var(--on-text); opacity: .75; }
  .rat { position: absolute; right: 3px; bottom: 1px; font-style: normal; font-size: var(--fs-label); font-weight: 700; line-height: 1; color: var(--on-text); opacity: .7; }
  /* 8 cells can't be 44px wide below ~385px: go 4 x 4 */
  @media (max-width: 384px) { .cells { grid-template-columns: repeat(4, 1fr); } }
  @media (min-width: 760px) { .cells { grid-template-columns: repeat(16, 1fr); } }
  /* wide screens: all 8 tracks at once, one line each (label and controls left, 16 cells right) */
  .grid.wide { --ctl: 26px; gap: 3px; }
  :global(:root[data-density='pointer']) .grid.wide { --ctl: 24px; }
  .grid.wide .topline { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  .grid.wide .tools { margin: 0; flex: 1; min-width: 0; }
  .grid.wide .tools[open] { flex-basis: 100%; order: 1; }
  .label.pick { min-height: var(--ctl); padding: 0 4px; border-color: transparent; background: transparent; text-align: left; }
  .label.pick.sel { color: var(--text-1); font-weight: 600; background: var(--surface-3); }
  .grid.wide .tools summary { padding: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .grid.wide { container-type: inline-size; }
  .grid.wide .head { gap: 3px; }
  .grid.wide .rollbtn { padding: 0 6px; }
  /* only when the 16 cells stay at least 24 px wide next to the controls (WCAG 2.2 target size) */
  @container (min-width: 700px) {
    .row { display: grid; grid-template-columns: 250px minmax(0, 1fr); align-items: center; gap: 8px; }
    .label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  }
  .tools { margin: 4px 0; font-size: var(--fs-label); }
  .tools summary { cursor: pointer; padding: 6px 2px; color: var(--text-2, inherit); }
  .trow { display: flex; align-items: center; gap: 8px; margin: 4px 0; flex-wrap: wrap; }
  .trow input[type='range'] { flex: 1; min-width: 80px; }
  .trow button { min-height: var(--ctl, 36px); min-width: 40px; }
</style>
