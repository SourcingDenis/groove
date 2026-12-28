<script lang="ts" module>
  import type { Fragment } from '../rolledit';
  /** copied notes: they can be pasted into another clip or track */
  let clipboard = $state.raw<Fragment | null>(null);
  let gestures = 0;
</script>

<script lang="ts">
  import { notify, notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { onMount, type Snippet, tick, untrack } from 'svelte';
  import { isDesktop } from './layout.svelte';
  import type { Engine } from '../engine/engine';
  import { canSlide } from '../engine/sequencer';
  import { DEFAULT_NOTES, isPoly, type Project, type Step } from '../model';
  import { isBlackKey, noteName } from '../notes';
  import { keysFree, usesArrows } from './keys';
  import { copyDrag, feel, forClips, setDraw } from './feel.svelte';
  import { addNote, clampLen, clippedByLoop, edgePull, gridLevel, HIGHEST, LOWEST, nearestRow, noteAt, type NoteRect, rects, rowsFor, rulerLabel, soundingLen } from '../pianoroll';
  import { frameRows } from '../simple';
  import { clampVel, copyNotes, drawVel, has, inBox, moveNotes, type Note, pasteNotes, removeNotes, resizeNotes, scaleVel, stepsOf, toggle } from '../rolledit';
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
    /** on a wide screen: what stands before and after the roll's own buttons, in one bar with them instead of the track list */
    lead?: Snippet;
    tail?: Snippet;
  }
  let { project, store, engine, track, pos, onSel, onGrid, lead, tail }: Props = $props();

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
  /** a mouse needs less room than a finger: lower rows, and steps as wide as lets the clip fill the window */
  const dense = $derived(isDesktop());
  let viewW = $state(0);
  /** 1: as much of the clip as fits; + and − or Ctrl + wheel change it */
  let zoom = $state(1);
  const CELL = $derived(dense && viewW ? Math.max(8, Math.min(120, Math.round(Math.max(28, Math.min(72, Math.floor((viewW - KEYS_W) / total))) * zoom))) : 44);
  const ROW = $derived(dense ? 22 : 44);
  const LANE_H = $derived(dense ? 48 : 60);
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
  let lastLen = $state(1);
  let sel = $state.raw<Note[]>([]);
  /** taps and drags select instead of drawing (a mouse can also hold Shift) */
  let selecting = $state(false);
  /** the pencil: a click draws. Without it a click selects, a drag draws a box and a double click adds, as in Live. Fingers always draw. */
  const pencil = $derived(!dense || feel.draw);
  /** the step last clicked without the pencil: pasted notes go there */
  let marker = $state<number | null>(null);
  let box = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /** while notes are dragged the rows stay as they were, or an off-key row would vanish from under the pointer */
  let heldPitches = $state.raw<number[] | null>(null);
  let scroller: HTMLDivElement;
  let surface: HTMLDivElement;
  let section: HTMLElement;
  /** the row as the store has it: a plain object, which edits never change in place */
  const raw = (): Step[] => store.get().patterns[store.get().current].steps[track];

  let shownTrack = -1;
  $effect(() => {
    if (shownTrack === track) return;
    shownTrack = track;
    sel = [];
    marker = null;
    void tick().then(() => reveal());
  });
  // another scene: other notes (`project` is a new object after every edit, so the number itself is compared)
  const scene = $derived(project.current);
  $effect(() => {
    void scene;
    untrack(() => { sel = []; marker = null; });
    // its notes may lie elsewhere; a clip still empty leaves the view alone
    void tick().then(() => { if (bars.length) reveal(true); });
  });

  // --- every pitch there is, in one scroll: it opens on the notes ---
  let top = $state(0);
  let viewH = $state(0);
  /** the height the rows show in: without the ruler and the lane of volumes */
  const seen = $derived(Math.max(ROW, viewH - RULER_H - LANE_H));
  function scrollToRow(r: number) {
    scroller.scrollTop = (r + 0.5) * ROW - seen / 2;
    top = scroller.scrollTop;
  }
  const scrollToPitch = (pitch: number) => scrollToRow(nearestRow(rows, pitch));
  const middle = () => rows[Math.max(0, Math.min(rows.length - 1, Math.floor((top + seen / 2) / ROW)))];
  /** Puts the notes in the middle, or the register of the instrument when there are none. `lazy`: only if none is in sight. */
  function reveal(lazy = false) {
    if (!scroller) return;
    viewH = scroller.clientHeight;
    const at = bars.map((b) => rowOf(b.pitch)).filter((r) => r >= 0);
    if (!at.length) return scrollToPitch(DEFAULT_NOTES[kind]?.[0] ?? 60);
    if (lazy && at.some((r) => r * ROW >= top && (r + 1) * ROW <= top + seen)) return;
    scroller.scrollTop = frameRows(at, ROW, seen, -Infinity);
    top = scroller.scrollTop;
  }
  onMount(() => reveal());
  /** The rows change under the view: the pitch in the middle stays there. */
  function toggleFold() {
    const mid = middle();
    fold = !fold;
    void tick().then(() => scrollToPitch(mid));
  }

  const rows = $derived(rowsFor(project.key, fold, LOWEST, HIGHEST, heldPitches ?? bars.map((b) => b.pitch)));
  const rowOf = (pitch: number) => rows.indexOf(pitch);
  const selBars = $derived(bars.filter((b) => has(sel, b)));
  const selBar = $derived(selBars[0] ?? null);
  const selStep = $derived(selBar ? row[selBar.step] : null);
  const many = $derived(selBars.length > 1);
  /** every pitch there is, high to low: notes can be moved beyond the rows in view */
  const ladder = () => rowsFor(project.key, fold, LOWEST, HIGHEST, bars.map((b) => b.pitch));

  // --- gestures on the surface ---
  type Drag = {
    kind: 'new' | 'move' | 'size' | 'box';
    /** the row and the selection when it began: every move is worked out from them */
    base: Step[];
    baseSel: Note[];
    note: Note;
    x: number;
    y: number;
    moved: boolean;
    wasSelected: boolean;
    /** Shift, or the Select button: a tap adds a note to the selection or takes it out */
    adding: boolean;
    copy: boolean;
    ladder: number[];
    dx: number;
    dy: number;
    key: string;
  };
  let drag: Drag | null = null;

  /** Position on the surface, in cells. */
  function at(e: MouseEvent, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    return { x: (e.clientX - r.left) / CELL, y: (e.clientY - r.top) / ROW };
  }
  /** The end of a note that changes its length: a mouse needs only a few pixels, and the rest of the note moves it. */
  const gripOf = (b: NoteRect, mouse: boolean) => (mouse ? Math.min(b.len > 1 ? 10 : 6, (b.len * CELL) / 4) : Math.min(GRIP, (b.len * CELL) / 3)) / CELL;
  let hover = $state<'' | 'grab' | 'grabbing' | 'ew-resize'>('');
  /** the note the last press drew, and when: a double click on an empty cell must not take it away again */
  let fresh: { note: Note; at: number } | null = null;
  const DOUBLE_MS = 600;

  // --- the right button rubs out: the note under it, and those it passes while held ---
  let rub: { key: string; n: number } | null = null;
  function rubAt(e: PointerEvent) {
    if (!rub) return;
    const { x, y } = at(e, surface);
    const pitch = rows[Math.floor(y)];
    const hit = pitch === undefined ? null : noteAt(raw(), trackLen, Math.floor(x), pitch);
    if (!hit) return;
    store.setRow(track, removeNotes(raw(), [hit]), rub.key);
    sel = sel.filter((n) => n.step !== hit.step || n.pitch !== hit.pitch);
    rub.n++;
  }
  function double(e: MouseEvent) {
    if (selecting || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const { x, y } = at(e, surface);
    const hit = noteAt(raw(), trackLen, Math.floor(x), rows[Math.floor(y)] ?? -1);
    if (!pencil && !hit) {
      const step = Math.floor(x);
      const pitch = rows[Math.floor(y)];
      if (pitch === undefined || step < 0 || step >= trackLen) return;
      const row = raw();
      store.setRow(track, row.map((s, i) => (i === step ? addNote(row, step, pitch, clampLen(lastLen, step, trackLen), poly) : s)), `roll:${++gestures}`);
      sel = [{ step, pitch }];
      void engine.audition(track, [pitch]);
      return;
    }
    if (!hit || (fresh && e.timeStamp - fresh.at < DOUBLE_MS && has([fresh.note], hit))) return;
    sel = [{ step: hit.step, pitch: hit.pitch }];
    removeSelected();
  }

  function down(e: PointerEvent) {
    if (drag || rub) return;
    getSelection()?.removeAllRanges(); // text marked elsewhere would claim the next ⌘C
    if (e.button === 2 && e.pointerType === 'mouse') {
      surface.setPointerCapture(e.pointerId);
      rub = { key: `roll:${++gestures}`, n: 0 };
      rubAt(e);
      return;
    }
    if (e.button > 0) return;
    const { x, y } = at(e, surface);
    const step = Math.floor(x);
    const pitch = rows[Math.floor(y)];
    if (pitch === undefined || step < 0 || step >= trackLen) return;
    surface.setPointerCapture(e.pointerId);
    const adding = selecting || e.shiftKey || e.ctrlKey || e.metaKey;
    const base = raw();
    const begun = { base, baseSel: sel, x, y, moved: false, wasSelected: false, adding, copy: false, ladder: ladder(), dx: 0, dy: 0, key: `roll:${++gestures}` };
    const hit = noteAt(base, trackLen, step, pitch);
    // Live's pencil rubs out the notes it is pressed on
    if (hit && feel.live && feel.draw && dense && e.pointerType === 'mouse' && !adding && !e.altKey) {
      rub = { key: begun.key, n: 0 };
      rubAt(e);
      return;
    }
    if (hit) {
      const note = { step: hit.step, pitch: hit.pitch };
      const was = has(sel, note);
      if (!was) sel = adding ? [...sel, note] : [note];
      const size = x > hit.step + hit.len - gripOf(hit, e.pointerType === 'mouse');
      drag = { ...begun, kind: size ? 'size' : 'move', baseSel: sel, note, wasSelected: was, copy: copyDrag(e) && !size };
      hover = size ? 'ew-resize' : 'grabbing';
      heldPitches = bars.map((b) => b.pitch);
      void engine.audition(track, [hit.pitch]);
    } else if (adding || (!pencil && e.pointerType === 'mouse')) {
      if (!adding) { sel = []; begun.baseSel = []; marker = step; }
      drag = { ...begun, kind: 'box', note: { step, pitch } };
    } else {
      const len = clampLen(lastLen, step, trackLen);
      store.setRow(track, base.map((s, i) => (i === step ? addNote(base, step, pitch, len, poly) : s)), begun.key);
      sel = [{ step, pitch }];
      fresh = { note: { step, pitch }, at: e.timeStamp };
      drag = { ...begun, kind: 'new', note: { step, pitch } };
      void engine.audition(track, [pitch]);
    }
  }

  // --- a drag held at the edge pulls the rows and the steps along ---
  let last: PointerEvent | null = null;
  let pulling = 0;
  function pull() {
    pulling = 0;
    if (!drag?.moved || !last) return;
    const r = scroller.getBoundingClientRect();
    const dx = edgePull(last.clientX, r.left + KEYS_W, r.left + scroller.clientWidth);
    const dy = drag.kind === 'move' || drag.kind === 'box' ? edgePull(last.clientY, r.top + RULER_H, r.top + scroller.clientHeight - LANE_H) : 0;
    if (!dx && !dy) return;
    const was = [scroller.scrollLeft, scroller.scrollTop];
    scroller.scrollLeft += dx;
    scroller.scrollTop += dy;
    if (was[0] === scroller.scrollLeft && was[1] === scroller.scrollTop) return;
    move(last);
  }

  function move(e: PointerEvent) {
    if (rub) { rubAt(e); return; }
    const { x, y } = at(e, surface);
    if (!drag) {
      if (e.pointerType !== 'mouse') return;
      const pitch = rows[Math.floor(y)];
      const hit = pitch === undefined || selecting ? null : noteAt(row, trackLen, Math.floor(x), pitch);
      hover = !hit ? '' : x > hit.step + hit.len - gripOf(hit, true) ? 'ew-resize' : 'grab';
      return;
    }
    const d = drag;
    last = e;
    pulling ||= requestAnimationFrame(pull);
    // a finger going up or down from an empty place means to scroll, not to draw
    if (d.kind === 'new' && !d.moved && e.pointerType === 'touch' && Math.abs(y - d.y) * ROW > 10 && Math.abs(y - d.y) * ROW > Math.abs(x - d.x) * CELL) { cancel(); return; }
    if (Math.hypot((x - d.x) * CELL, d.kind === 'new' || d.kind === 'size' ? 0 : (y - d.y) * ROW) > (e.pointerType === 'mouse' && d.kind !== 'new' ? 3 : 8)) d.moved = true;
    if (!d.moved) return;
    if (d.kind === 'box') {
      box = { x0: d.x, y0: d.y, x1: x, y1: y };
      const inside = inBox(bars, rowOf, d.x, d.y, x, y);
      sel = [...d.baseSel, ...inside.filter((n) => !has(d.baseSel, n))];
      return;
    }
    if (d.kind === 'move') {
      const dx = Math.round(x - d.x);
      const dy = Math.round(d.y - y);
      if (dx === d.dx && dy === d.dy) return;
      const up = dy !== d.dy;
      d.dx = dx;
      d.dy = dy;
      const to = moveNotes(d.base, d.baseSel, dx, dy, { ladder: d.ladder, poly, trackLen, copy: d.copy });
      store.setRow(track, to.row, d.key);
      sel = to.sel;
      if (up && to.sel.length === 1) void engine.audition(track, [to.sel[0].pitch]);
      return;
    }
    const { step, pitch } = d.note;
    const was = d.kind === 'size' ? clampLen(d.base[step].len ?? 1, step, trackLen) : 0;
    const len = clampLen(Math.floor(x) - step + 1, step, trackLen);
    if (len !== (raw()[step].len ?? 1)) {
      // a new note is measured from nothing; the edge of a selected one takes the others along
      if (d.kind === 'new') store.setRow(track, raw().map((s, i) => (i === step ? { ...s, len } : s)), d.key);
      else store.setRow(track, resizeNotes(d.base, d.baseSel, len - was, trackLen), d.key);
      lastLen = len;
    }
    tip = { step, pitch, len };
  }

  function finish() {
    drag = null;
    tip = null;
    box = null;
    heldPitches = null;
    last = null;
    hover = '';
    if (pulling) cancelAnimationFrame(pulling);
    pulling = 0;
  }
  function up(e: PointerEvent) {
    if (rub) {
      if (rub.n) notifyUndo(rub.n > 1 ? tl('Notes deleted: {n}', { n: rub.n }) : tl('Note deleted'), store);
      rub = null;
      return;
    }
    if (!drag) return;
    const d = drag;
    finish();
    if (d.moved || d.kind === 'new') return;
    if (d.kind === 'box') { if (!d.baseSel.length || selecting) sel = []; return; }
    if (d.adding) { if (d.wasSelected) sel = toggle(sel, d.note); return; }
    if (!d.wasSelected) return;
    // a plain tap on one of several selected notes picks that one; on the only one it removes it, but a
    // mouse has better ways to do that (right button, double click, Delete), and a click there only selects
    if (d.baseSel.length > 1) sel = [d.note];
    else if (e.pointerType !== 'mouse') removeSelected();
  }
  /** The browser took the touch over (it scrolls): whatever the gesture had begun is taken back. */
  function cancel() {
    rub = null;
    if (!drag) return;
    const d = drag;
    finish();
    if (d.kind === 'box') sel = d.baseSel;
    else if (raw() !== d.base) { store.setRow(track, d.base, d.key); sel = d.kind === 'new' ? [] : d.baseSel; }
  }
  // a finger on a note drags it, on an empty place it may still scroll the rows; Svelte's own touch handlers can't hold the scroll back
  $effect(() => {
    const hold = (e: TouchEvent) => {
      const r = surface.getBoundingClientRect();
      const t = e.touches[0];
      const pitch = rows[Math.floor((t.clientY - r.top) / ROW)];
      if (selecting || (pitch !== undefined && noteAt(row, trackLen, Math.floor((t.clientX - r.left) / CELL), pitch))) e.preventDefault();
    };
    surface.addEventListener('touchstart', hold, { passive: false });
    return () => surface.removeEventListener('touchstart', hold);
  });

  // --- velocity lane: a bar per step; draw over it, or pull a selected one to move all that are selected ---
  let vdrag: { base: Step[]; from: { step: number; vel: number }; last: { step: number; vel: number }; group: number[] | null; key: string } | null = null;
  function velAt(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { step: Math.max(0, Math.min(trackLen - 1, Math.floor((e.clientX - r.left) / CELL))), vel: clampVel(1 - (e.clientY - r.top - 4) / (LANE_H - 8)) };
  }
  function velDown(e: PointerEvent) {
    if (e.button > 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = velAt(e);
    const steps = stepsOf(selBars);
    vdrag = { base: raw(), from: p, last: p, group: steps.length > 1 && steps.includes(p.step) ? steps : null, key: `roll:${++gestures}` };
    velMove(e);
  }
  function velMove(e: PointerEvent) {
    if (!vdrag) return;
    const p = velAt(e);
    const v = vdrag;
    const now = raw();
    const next = v.group ? scaleVel(v.base, v.group, p.vel, v.from.step) : drawVel(now, v.last, p);
    v.last = p;
    if (next.some((s, i) => s.vel !== now[i].vel)) store.setRow(track, next, v.key);
  }

  function eraseAll() {
    store.deleteClips([track], project.current);
    sel = [];
    notifyUndo(tl('Clip erased'), store);
  }

  function removeSelected() {
    const n = selBars.length;
    if (!n) return;
    store.setRow(track, removeNotes(raw(), sel), `roll:${++gestures}`);
    sel = [];
    notifyUndo(n > 1 ? tl('Notes deleted: {n}', { n }) : tl('Note deleted'), store);
  }
  function copySelected() {
    const f = copyNotes(raw(), selBars, trackLen);
    if (f) { clipboard = f; feel.copied = 'notes'; }
    return f;
  }
  function insert(f: Fragment, to: number) {
    const e = pasteNotes(raw(), f, to, { poly, trackLen });
    if (e.sel.length) {
      store.setRow(track, e.row, `roll:${++gestures}`);
      sel = e.sel;
      // pasted notes may be outside the rows in view
      const pitches = e.sel.map((n) => n.pitch);
      void tick().then(() => {
        const at = pitches.map((p) => nearestRow(rows, p));
        scroller.scrollTop = frameRows(at, ROW, seen, scroller.scrollTop);
      });
      scroller.scrollLeft = Math.min(scroller.scrollLeft, to * CELL);
      if ((to + 1) * CELL > scroller.scrollLeft + scroller.clientWidth - KEYS_W) scroller.scrollLeft = to * CELL;
    }
    if (e.lost) notify(tl('Did not fit into the clip: {n}. Make the clip longer.', { n: e.lost }));
  }
  /** After the selected notes, so pasting again goes on from there; with nothing selected, where they were copied from. */
  function paste() {
    if (!clipboard) return;
    const here = copyNotes(raw(), selBars, trackLen);
    insert(clipboard, here ? here.from + here.span : marker ?? clipboard.from);
  }
  function duplicate() {
    const f = copyNotes(raw(), selBars, trackLen);
    if (f) insert(f, f.from + f.span);
  }
  const selectAll = () => (sel = bars.map(({ step, pitch }) => ({ step, pitch })));

  // --- toolbar for the selected notes ---
  function setLen(delta: number) {
    if (!selBar) return;
    store.setRow(track, resizeNotes(raw(), selBars, delta, trackLen), 'rolllen');
    lastLen = clampLen(selBar.len + delta, selBar.step, trackLen);
  }
  function shift(dStep: number, dUp: number) {
    if (!selBar) return;
    const to = moveNotes(raw(), selBars, dStep, dUp, { ladder: ladder(), poly, trackLen });
    if (to.sel.every((n) => has(sel, n))) return;
    store.setRow(track, to.row, 'rollshift');
    sel = to.sel;
    if (dUp && to.sel.length === 1) void engine.audition(track, [to.sel[0].pitch]);
  }
  /** A whole octave, or not at all: at the edge of the keyboard the notes stay. */
  function shiftOctave(d: 1 | -1) {
    if (!selBar || selBars.some((b) => b.pitch + d * 12 > HIGHEST || b.pitch + d * 12 < LOWEST)) return;
    const to = moveNotes(raw(), selBars, 0, d * 12, { ladder: rowsFor(project.key, false, LOWEST, HIGHEST), poly, trackLen });
    store.setRow(track, to.row, 'rollshift');
    sel = to.sel;
    const pitches = to.sel.map((n) => n.pitch);
    void tick().then(() => { scroller.scrollTop = frameRows(pitches.map((p) => nearestRow(rows, p)), ROW, seen, scroller.scrollTop); });
    if (sel.length === 1) void engine.audition(track, [sel[0].pitch]);
  }
  const louder = (d: number) => store.setRow(track, scaleVel(raw(), stepsOf(selBars), clampVel(topVel + d)), 'rollvel');
  /** The step at `px` from the left edge of the notes stays where it is. */
  function zoomBy(k: number, px = (scroller.clientWidth - KEYS_W) / 2) {
    const at = (scroller.scrollLeft + px) / CELL;
    zoom = Math.max(0.25, Math.min(4, zoom * k));
    void tick().then(() => (scroller.scrollLeft = at * CELL - px));
  }
  $effect(() => {
    if (!dense) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); // the browser would zoom the page
      zoomBy(Math.exp(-e.deltaY / 300), Math.max(0, e.clientX - scroller.getBoundingClientRect().left - KEYS_W));
    };
    scroller.addEventListener('wheel', wheel, { passive: false });
    return () => scroller.removeEventListener('wheel', wheel);
  });
  /** Sets something on every selected step. */
  const patch = (p: Partial<Step>, key = `roll:${++gestures}`) => {
    const steps = stepsOf(selBars);
    if (steps.length) store.setRow(track, raw().map((s, i) => (steps.includes(i) ? { ...s, ...p } : s)), key);
  };
  const topVel = $derived(selBars.length ? Math.max(...selBars.map((b) => row[b.step].vel ?? 0.9)) : 0.9);
  /** Listens on the window: the keys work without a click into the roll first, as long as nothing else on screen wants them. */
  function key(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (!keysFree(e, section) || forClips(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    // letters by position, so they work on any layout
    const keys: Record<string, () => void> = mod
      ? { KeyA: selectAll, KeyV: paste, ...(selBar ? { KeyC: () => void copySelected(), KeyX: () => { if (copySelected()) removeSelected(); }, KeyD: duplicate, ArrowUp: () => louder(0.05), ArrowDown: () => louder(-0.05) } : {}) }
      : { ...(dense ? { Equal: () => zoomBy(1.25), NumpadAdd: () => zoomBy(1.25), Minus: () => zoomBy(0.8), NumpadSubtract: () => zoomBy(0.8) } : {}), ...(selBar
        ? {
            ArrowUp: () => (e.shiftKey ? shiftOctave(1) : shift(0, 1)), ArrowDown: () => (e.shiftKey ? shiftOctave(-1) : shift(0, -1)),
            ArrowLeft: () => (e.shiftKey ? setLen(-1) : shift(-1, 0)), ArrowRight: () => (e.shiftKey ? setLen(1) : shift(1, 0)),
            Delete: removeSelected, Backspace: removeSelected, Escape: () => (sel = []),
          }
        : {}) };
    if (e.altKey || (mod && e.shiftKey)) return;
    if (e.code.startsWith('Arrow') && usesArrows(el)) return;
    const fn = keys[e.code];
    if (fn) { e.preventDefault(); feel.pane = 'editor'; fn(); }
  }

  const octave = (d: number) => scrollToPitch(Math.max(LOWEST, Math.min(HIGHEST, middle() + d * 12)));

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

  /** the pitches in sight, for the map above the rows */
  const inView = $derived.by((): [number, number] => {
    const r = (y: number) => rows[Math.max(0, Math.min(rows.length - 1, Math.floor(y / ROW)))];
    return [r(top + seen - 1), r(top)];
  });

  const barStyle = (b: NoteRect) => `left:${b.step * CELL + 1}px;top:${rowOf(b.pitch) * ROW + 1}px;width:${b.len * CELL - 2}px;height:${ROW - 2}px`;
  const colour = $derived(`var(--clip-${project.tracks[track].color})`);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions -->
<svelte:window onkeydown={key} />
<section class="roll" class:dense data-tour="grid" bind:this={section}>
  {#if !lead}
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
  {/if}

  <div class="tools" class:one={!!lead}>
    {@render lead?.()}
    <button onclick={() => octave(-1)} aria-label={tl('Octave down')}>−8va</button>
    <button onclick={() => octave(1)} aria-label={tl('Octave up')}>+8va</button>
    <button class:sel={fold} aria-pressed={fold} onclick={toggleFold}>{tl('Scale')}</button>
    {#if dense}<button class:sel={feel.draw} aria-pressed={feel.draw} aria-label={tl('Draw mode')} title={tl('Draw mode (B). On: a click draws. Off: a click selects, a double click adds a note.')} onclick={() => setDraw(!feel.draw)}><Icon name="pencil" /></button>{/if}
    <button class:sel={selecting} aria-pressed={selecting} onclick={() => (selecting = !selecting)} title={tl('Drag a box around notes to select them. With a mouse: hold Shift.')}>{tl('Select')}</button>
    {#if !dense}
      <button onclick={() => page(-1)} aria-label={tl('Back through steps')}><Icon name="left" /></button>
      <button onclick={() => page(1)} aria-label={tl('Forward through steps')}><Icon name="right" /></button>
    {/if}
    <button class="danger" disabled={!pattern.has[track]} onclick={eraseAll}>{tl('Erase all')}</button>
    {@render tail?.()}
  </div>

  <div class="map" aria-hidden="true" title={tl('Visible range')}>
    <i class="win" style:left={`${(inView[0] / 128) * 100}%`} style:width={`${((inView[1] - inView[0] + 1) / 128) * 100}%`}></i>
    {#each bars as b}<i class="dot" style:left={`${(b.pitch / 128) * 100}%`}></i>{/each}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="scroller" bind:this={scroller} bind:clientWidth={viewW} bind:clientHeight={viewH} onscroll={() => (top = scroller.scrollTop)} tabindex="0" role="application" aria-label={tl('Piano roll')}>
    <div class="inner" style:width={`${KEYS_W + total * CELL}px`} style:height={`${RULER_H + rows.length * ROW + LANE_H}px`}>
      <div class="ruler" style:height={`${RULER_H}px`}>
        {#each rulerSteps as i}
          <span class={gridLevel(i)} class:out={i >= trackLen} class:now={i === head} style:left={`${KEYS_W + i * CELL}px`} style:width={`${CELL}px`}>{rulerLabel(i)}</span>
        {/each}
      </div>
      {#if total > trackLen}
        <i class="beyond" style:left={`${KEYS_W + trackLen * CELL}px`} style:top={`${RULER_H}px`} style:width={`${(total - trackLen) * CELL}px`} style:height={`${rows.length * ROW}px`}></i>
      {/if}
      <i class="loopend" style:left={`${KEYS_W + trackLen * CELL - 2}px`} style:height={`${RULER_H + rows.length * ROW}px`}><b>{tl('Loop end')}</b></i>
      <div class="keys">
        {#each rows as p}
          <span class="key" class:black={isBlackKey(p)} class:c={p % 12 === 0} class:tonic={tonic(p)} style:height={`${ROW}px`}>{noteName(p)}</span>
        {/each}
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="surface"
        class:selecting
        bind:this={surface}
        style:left={`${KEYS_W}px`}
        style:top={`${RULER_H}px`}
        style:width={`${trackLen * CELL}px`}
        style:height={`${rows.length * ROW}px`}
        style:--cell={`${CELL}px`}
        style:cursor={hover || (pencil ? undefined : 'default')}
        ondblclick={double}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={cancel}
        oncontextmenu={(e) => e.preventDefault()}
      >
        {#each rows as p, r}
          <i class="lane" class:black={isBlackKey(p)} class:tonic={tonic(p)} class:c={p % 12 === 0} style:top={`${r * ROW}px`} style:height={`${ROW}px`}></i>
        {/each}
        {#if marker !== null && !pencil && marker < trackLen}<i class="marker" style:left={`${marker * CELL}px`}></i>{/if}
        {#if head >= 0}<i class="play" style:left={`${head * CELL}px`} style:width={`${CELL}px`}></i>{/if}
        {#each bars as b (`${b.step}:${b.pitch}`)}
          {#if rowOf(b.pitch) >= 0}
            {@const n = info(b)}
            {@const on = has(sel, b)}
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
              {#if on}<u class="grip" style:width={`${gripOf(b, dense) * CELL}px`}></u>{/if}
            </i>
          {/if}
        {/each}
        {#if box}<i class="box" style:left={`${Math.min(box.x0, box.x1) * CELL}px`} style:top={`${Math.min(box.y0, box.y1) * ROW}px`} style:width={`${Math.abs(box.x1 - box.x0) * CELL}px`} style:height={`${Math.abs(box.y1 - box.y0) * ROW}px`}></i>{/if}
        {#if tip && rowOf(tip.pitch) >= 0}
          <i class="tip" style:left={`${(tip.step + tip.len) * CELL}px`} style:top={`${Math.max(0, rowOf(tip.pitch) * ROW - 24)}px`}>{tl('{n} steps · to {end}', { n: tip.len, end: tip.step + tip.len })}</i>
        {/if}
      </div>
      <div class="lanebar" style:height={`${LANE_H}px`}>
        <span class="vname">{tl('Vol')}</span>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="vlane" style:width={`${trackLen * CELL}px`} style:--cell={`${CELL}px`} title={tl('Volume of each step: drag across to draw')}
          onpointerdown={velDown} onpointermove={velMove} onpointerup={() => (vdrag = null)} onpointercancel={() => (vdrag = null)}>
          {#each row.slice(0, trackLen) as s, i}
            {#if s.on}<i class="vbar" class:sel={selBars.some((b) => b.step === i)} style:left={`${i * CELL + 6}px`} style:width={`${CELL - 12}px`} style:height={`${(s.vel ?? 0.9) * (LANE_H - 8)}px`} style:--c={colour}></i>{/if}
          {/each}
        </div>
      </div>
    </div>
  </div>

  <div class="note-bar" aria-label={tl('Selected note')}>
    <span class="what">{many ? tl('Notes selected: {n}', { n: selBars.length }) : selBar ? `${noteName(selBar.pitch)} · ${tl('step {n}', { n: selBar.step + 1 })} · ${selBar.len}` : pencil ? tl('Tap a cell to add a note') : tl('Double-click to add a note, drag to select')}</span>
    <div class="btns">
      <button disabled={!selBar} onclick={() => setLen(-1)} aria-label={tl('Shorter note')}>{tl('Len −')}</button>
      <button disabled={!selBar} onclick={() => setLen(1)} aria-label={tl('Longer note')}>{tl('Len +')}</button>
      <button disabled={!selBar} onclick={() => shift(0, 1)} aria-label={tl('Higher')}><Icon name="up" /></button>
      <button disabled={!selBar} onclick={() => shift(0, -1)} aria-label={tl('Lower')}><Icon name="down" /></button>
      <button disabled={!selBar} onclick={() => shift(-1, 0)} aria-label={tl('Earlier')}><Icon name="left" /></button>
      <button disabled={!selBar} onclick={() => shift(1, 0)} aria-label={tl('Later')}><Icon name="right" /></button>
      <button disabled={!selBar} onclick={copySelected}>{tl('Copy')}</button>
      <button disabled={!clipboard} onclick={paste}>{tl('Paste')}</button>
      <button disabled={!selBar} onclick={duplicate}>{tl('Duplicate')}</button>
      <button disabled={!bars.length} onclick={selectAll}>{tl('Select all')}</button>
      <button disabled={!selBar} class="danger" onclick={removeSelected}>{tl('Delete')}</button>
    </div>
    <div class="props">
      <!-- with a mouse the lane under the notes does this -->
      {#if !dense}<Slider label={tl('Volume')} value={topVel} reset={0.9} min={0.05} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => selBar && store.setRow(track, scaleVel(raw(), stepsOf(selBars), v), 'rollvel')} />{/if}
      {#if mono}
        <div class="toggles">
          <button disabled={!selBar} class:sel={!!selStep?.slide} aria-pressed={!!selStep?.slide} onclick={() => patch({ slide: !selStep?.slide })}>{tl('Slide')}</button>
          <button disabled={!selBar} class:sel={!!selStep?.accent} aria-pressed={!!selStep?.accent} onclick={() => patch({ accent: !selStep?.accent })}>{tl('Accent')}</button>
        </div>
      {/if}
    </div>
    <Help article="piano-roll" text={!pencil ? tl('Double click — note, or delete one · click — select · drag over an empty place — select several · drag a note — move it · drag its right edge — length · B — draw mode. The bars below are volume: drag across them to draw.') : dense ? tl('Click — note · drag a note — move it · drag its right edge — length · right click, double click or Delete — delete. Shift + drag — several notes at once · Alt + drag — a copy. The bars below are volume: drag across them to draw.') : tl('Tap — note · drag a note — move it · drag its right edge — length · tap the selected note again — delete. Shift + drag or Select — several notes at once · Alt + drag — a copy. The bars below are volume: drag across them to draw.')} />
  </div>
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
  .marker { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed var(--text-1); pointer-events: none; }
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
  .surface.selecting { cursor: default; touch-action: none; }
  .box { position: absolute; z-index: 5; pointer-events: none; box-sizing: border-box; border: 1px dashed var(--text-1); background: color-mix(in srgb, var(--selected) 25%, transparent); }
  /* stays at the bottom of the window while the rows scroll */
  .lanebar { position: sticky; bottom: 0; z-index: 3; display: flex; width: max-content; background: var(--surface-0); border-top: 1px solid var(--border); box-sizing: border-box; }
  .vname { position: sticky; left: 0; z-index: 1; flex: 0 0 48px; box-sizing: border-box; padding: 4px; font-size: var(--fs-label); color: var(--text-2); background: var(--surface-1); border-right: 1px solid var(--border); }
  .vlane { position: relative; flex: 0 0 auto; touch-action: none; user-select: none; cursor: ns-resize;
    background-image: linear-gradient(to right, var(--border) 1px, transparent 1px); background-size: calc(var(--cell) * 4) 100%; }
  .vbar { position: absolute; bottom: 0; background: var(--c); border-radius: 2px 2px 0 0; box-sizing: border-box; pointer-events: none; }
  .vbar.sel { background: var(--c); border: 0; outline: 2px solid var(--text-1); }
  .map { position: relative; height: 10px; margin: 0 4px; background: var(--surface-0); border: 1px solid var(--divider); border-radius: var(--r-cell); }
  .map .win { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--selected) 45%, transparent); border: 1px solid var(--selected); box-sizing: border-box; }
  .map .dot { position: absolute; top: 3px; width: 3px; height: 3px; background: var(--text-1); }

  .note-bar { display: flex; flex-direction: column; gap: 4px; min-height: 196px; }
  .what { font-size: var(--fs-body); color: var(--text-2); height: 22px; line-height: 22px; }
  .btns { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2px; }
  .btns button { min-height: var(--ctl); padding: 0 2px; font-size: var(--fs-body); }
  .props { display: flex; flex-direction: column; gap: 2px; }
  .toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .tools.one { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .tools.one > button { padding: 0 8px; }
  /* a wide screen: the notes take whatever height the editor has */
  .roll.dense { border: 0; padding: 0; gap: 4px; }
  .dense .scroller { flex: 1 1 0; height: auto; min-height: 160px; }
  .dense .note { padding: 2px 4px 2px 7px; line-height: 14px; }
  .dense .note .vel { height: 3px; }
  .dense .note-bar { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 0; }
  .dense .what { flex: 0 0 auto; min-width: 11em; }
  .dense .btns { display: flex; flex-wrap: wrap; }
  .dense .btns button, .dense .toggles button { padding: 0 8px; }
  .hint { margin: 0 4px; font-size: var(--fs-label); color: var(--text-2); }
</style>
