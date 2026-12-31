<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import { askName, openMenu, type MenuEntry } from './menu.svelte';
  import { trackMenu } from './trackmenu';
  import Icon from './Icon.svelte';
  import { tick, untrack } from 'svelte';
  import { trackIdeas, type TrackIdea } from '../trackideas';
  import Popover from './Popover.svelte';
  import ClipPicture from './ClipPicture.svelte';
  import { clipLen, columns, isDrum, timeline, type Thumb } from '../simple';
  import { doublePress } from './range';
  import { byKeyboard, keysFree, usesArrows } from './keys';
  import { copyDrag, feel, forClips } from './feel.svelte';
  import { isDesktop } from './layout.svelte';
  import { tl } from '../i18n.svelte';
  import { CLIP_COLORS, type ArrBlock, type Project } from '../model';
  import type { Store } from '../store/store';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { arrBars, blockAt, blockEnd, clipBar, clipBars, loopBetween, MAX_BARS, skeleton, validLoop, type FormId } from '../arrangement';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    /** the bar Play starts from, null = the beginning */
    songFrom: number | null;
    onSongFrom: (bar: number | null) => void;
    onPlayFrom: (bar: number) => void;
    /** launches are being written here */
    recArr: boolean;
    onRecArr: () => void;
    /** the loop on or off, when no block is selected */
    onLoop: () => void;
    /** the track the keys act on (mute, solo), chosen by its name or a block */
    selTrack: number;
    onTrack: (track: number) => void;
    /** the notes are open under the timeline: they follow the chosen block, and the keys go where the last click was */
    editing?: boolean;
    onBlock?: (track: number, scene: number) => void;
    /** open the notes of a block */
    onOpen?: (track: number, scene: number) => void;
  }
  let { project, store, engine, pos, playing, songFrom, onSongFrom, onPlayFrom, recArr, onRecArr, onLoop, selTrack, onTrack, editing = false, onBlock, onOpen }: Props = $props();

  /** the mouse of Ableton Live: a click on an empty bar sets where Play starts, a double click places a clip */
  const live = $derived(feel.live && isDesktop());
  let brush = $state(0);
  let sel = $state<{ track: number; start: number } | null>(null);
  let note = $state('');

  const arr = $derived(project.arr);
  const total = $derived(arrBars(arr));
  /** the timeline's width and one bar's width (with its 1px line), measured so the grid fills the panel */
  let scrollW = $state(0);
  /** a name fits where there is room for one */
  const NAME_W = $derived(scrollW > 900 ? 104 : 64);
  let cellW = $state(0);
  const fit = $derived(cellW > 0 ? Math.floor((scrollW - 2 - NAME_W) / cellW) : 0);
  /** columns shown: the arrangement plus room to add, at least a screenful */
  const cols = $derived(Math.min(MAX_BARS, Math.max(12, fit, total + 4)));
  const selBlock = $derived(sel ? arr.find((b) => b.track === sel!.track && b.start === sel!.start) : undefined);
  const nowBar = $derived(playing && project.mode === 'arrangement' ? pos.bar : -1);
  const scene = (i: number) => `${i + 1} · ${project.patterns[i]?.name ?? ''}`;

  // --- the notes of every block, its clip repeated along it ---
  const cols1 = $derived(columns(project));
  /** a clip is drawn once, however many blocks play it */
  const drawn = $derived.by(() => {
    const out = new Map<string, { len: number; notes: Thumb[] }>();
    for (const b of arr) {
      const id = `${b.track}:${b.scene}`;
      const c = cols1[b.track];
      if (c && !out.has(id)) out.set(id, { len: clipLen(project, c, b.scene), notes: timeline(project, c, b.scene) });
    }
    return out;
  });
  function pictures(b: ArrBlock) {
    const { len, notes } = drawn.get(`${b.track}:${b.scene}`) ?? { len: 16, notes: [] };
    const steps = b.bars * 16;
    const skip = ((b.from ?? 0) * 16) % len;
    return { len, notes, steps, skip, times: notes.length ? Math.ceil((skip + steps) / len) : 0 };
  }

  // --- the cut: the bar clicked last, in a block or on the numbers; Ctrl+E splits the block there ---
  let cutBar = $state<number | null>(null);
  const cut = $derived.by(() => {
    if (cutBar === null) return null;
    const b = blockAt(arr, selBlock?.track ?? selTrack, cutBar);
    return b && cutBar > b.start && (!selBlock || b === selBlock) ? { track: b.track, at: cutBar } : null;
  });
  function split() {
    if (!cut) { note = tl('Click the bar of a block where it should be cut: any but its first.'); return; }
    const { track, at } = cut;
    if (!store.arrSplit(track, at)) return;
    note = '';
    sel = { track, start: at };
  }

  /** the notes under the timeline are those of the chosen block */
  function follow(b: { track: number; scene: number }) { if (editing) onBlock?.(b.track, b.scene); }
  function open(b: ArrBlock | undefined) {
    if (!b || !onOpen) return;
    onOpen(b.track, b.scene);
    // the timeline has just become lower: keep the track of the block in sight
    void tick().then(() => section.querySelector('.tr.cur')?.scrollIntoView({ block: 'nearest' }));
  }
  function setScene(b: ArrBlock, to: number) {
    store.arrSetScene(b.track, b.start, to);
    follow({ track: b.track, scene: to });
  }

  function tapCell(track: number, bar: number, place = !live) {
    note = '';
    onTrack(track);
    cutBar = bar;
    const b = blockAt(arr, track, bar);
    if (b) { sel = { track, start: b.start }; follow(b); return; }
    if (!place) { sel = null; onSongFrom(bar); return; }
    const pt = project.patterns[brush];
    if (!pt?.has[track]) {
      note = tl('Scene {n} has no clip on {name}.', { n: brush + 1, name: project.tracks[track].name });
      sel = null;
      return;
    }
    store.arrPlace({ track, scene: brush, start: bar, bars: clipBars(pt, track) });
    sel = { track, start: bar };
    follow({ track, scene: brush });
  }

  function move(d: number) {
    if (!selBlock) return;
    const { track, start, bars } = selBlock;
    const to = Math.max(0, Math.min(MAX_BARS - bars, start + d));
    store.arrMove(track, start, d);
    cutBar = null;
    sel = { track, start: to };
  }

  // --- keys: the selected block is worked on as in the clip grid ---
  let section: HTMLElement;
  let copied: ArrBlock | null = null;
  function copy() { if (selBlock) { copied = { ...selBlock }; feel.copied = 'clips'; } }
  function pasteAt(start: number): boolean {
    if (!copied || !project.tracks[copied.track] || start >= MAX_BARS) return false;
    store.arrPlace({ ...copied, start });
    sel = { track: copied.track, start };
    return true;
  }
  function key(e: KeyboardEvent) {
    if (!keysFree(e, section) || e.altKey || e.shiftKey) return;
    // cutting and looping are only for blocks; the rest goes to the notes when they were touched last
    if (editing && !forClips(e) && !((e.ctrlKey || e.metaKey) && (e.code === 'KeyE' || e.code === 'KeyL'))) return;
    if (e.code.startsWith('Arrow') && usesArrows(e.target as HTMLElement | null)) return;
    const b = selBlock;
    const paste = () => {
      if (!copied) return;
      const { track } = copied;
      const start = songFrom ?? (b && b.track === track ? blockEnd(b) : blockEnd(copied));
      if (!pasteAt(start)) return;
      // the next one goes after it, not on top
      if (songFrom !== null) onSongFrom(Math.min(MAX_BARS - 1, start + copied.bars));
    };
    const beside = (d: number) => {
      if (!b) return;
      for (let t = b.track + d; project.tracks[t]; t += d) {
        const n = blockAt(arr, t, b.start) ?? arr.find((x) => x.track === t);
        if (n) { sel = { track: t, start: n.start }; onTrack(t); follow(n); return; }
      }
    };
    const keys: Record<string, () => void> = e.ctrlKey || e.metaKey
      ? {
          KeyV: paste,
          ...(b ? { KeyC: copy, KeyX: () => { copy(); remove(); }, KeyD: duplicate } : {}),
          ...(b || cut || live ? { KeyE: split } : {}),
          ...(live ? { KeyL: () => (b && !(loop && loop.start === b.start && loop.bars === b.bars) ? store.arrSetLoop({ start: b.start, bars: b.bars }) : onLoop()) } : {}),
        }
      : b
        ? { ArrowLeft: () => move(-1), ArrowRight: () => move(1), ArrowUp: () => beside(-1), ArrowDown: () => beside(1), Delete: remove, Backspace: remove, Escape: () => (sel = null), ...(onOpen && !byKeyboard() ? { Enter: () => open(b) } : {}) }
        : {};
    const fn = keys[e.code];
    if (fn) { e.preventDefault(); fn(); }
  }

  // --- the right button: a menu at the pointer ---
  const looped = (b: { start: number; bars: number }) => !!loop && loop.start === b.start && loop.bars === b.bars;
  const barEntries = (bar: number): MenuEntry[] => [
    { name: tl('Play from bar {n}', { n: bar + 1 }), icon: 'play', run: () => onPlayFrom(bar) },
    { name: markAt(bar) ? tl('Rename the section') : tl('Name a section here'), icon: 'pencil', run: () => askName(tl('Section at bar {bar}', { bar: bar + 1 }), markAt(bar)?.label ?? '', (v) => setMark(bar, v)) },
    ...(markAt(bar) ? [{ name: tl('Remove the section name'), icon: 'close' as const, run: () => setMark(bar, '') }] : []),
    ...(loop ? [{ name: tl('Loop off'), icon: 'loop' as const, run: () => store.arrSetLoop(null) }] : []),
  ];
  function cellMenu(e: MouseEvent, track: number, bar: number) {
    note = '';
    feel.pane = 'clips';
    const b = blockAt(arr, track, bar);
    onTrack(track);
    cutBar = bar;
    sel = b ? { track, start: b.start } : null;
    const name = project.tracks[track].name;
    if (!b) {
      openMenu(e, `${name} · ${tl('bar {n}', { n: bar + 1 })}`, [
        { name: tl('Put the clip here: {scene}', { scene: scene(brush) }), icon: 'nav-create', off: !project.patterns[brush]?.has[track], run: () => tapCell(track, bar, true) },
        { name: tl('Paste'), keys: 'Mod + V', off: !copied, run: () => pasteAt(bar) },
        'line', ...barEntries(bar),
      ]);
      return;
    }
    follow(b);
    openMenu(e, `${name} · ${scene(b.scene)}`, [
      ...(onOpen ? [{ name: tl('Edit notes'), icon: 'pencil' as const, keys: 'Enter', run: () => open(b) }] : []),
      { name: tl('Play from here'), icon: 'play', run: () => onPlayFrom(bar) },
      looped(b) ? { name: tl('Loop off'), icon: 'loop', run: () => store.arrSetLoop(null) } : { name: tl('Loop the block'), icon: 'loop', run: () => store.arrSetLoop({ start: b.start, bars: b.bars }) },
      'line',
      { name: tl('Cut'), keys: 'Mod + X', run: () => { copy(); remove(); } },
      { name: tl('Copy'), icon: 'copy', keys: 'Mod + C', run: copy },
      { name: tl('Duplicate'), icon: 'arrow-right', keys: 'Mod + D', off: blockEnd(b) >= MAX_BARS, run: duplicate },
      { name: tl('Split at bar {n}', { n: bar + 1 }), icon: 'scissors', keys: 'Mod + E', off: bar === b.start, run: split },
      'line',
      { name: tl('Later scene'), icon: 'arrow-down', off: b.scene >= project.patterns.length - 1, run: () => setScene(b, b.scene + 1) },
      { name: tl('Earlier scene'), icon: 'arrow-up', off: b.scene <= 0, run: () => setScene(b, b.scene - 1) },
      'line', { name: tl('Delete'), icon: 'close', keys: 'Delete', danger: true, run: remove },
    ]);
  }
  /** the numbers and the section names have one menu */
  const barMenu = (e: MouseEvent, bar: number) => openMenu(e, tl('bar {n}', { n: bar + 1 }), barEntries(bar));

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
  const EDGE = 14;
  let drag = $state<{ track: number; start: number; bars: number; x0: number; /** px from one bar to the next */ bar: number; resize: boolean; d: number; id: number; copy: boolean } | null>(null);
  let dragged = false;
  const ghost = $derived.by(() => {
    if (!drag || !drag.d) return null;
    if (drag.resize) return { track: drag.track, start: drag.start, bars: Math.max(1, Math.min(MAX_BARS - drag.start, drag.bars + drag.d)) };
    return { track: drag.track, start: Math.max(0, Math.min(MAX_BARS - drag.bars, drag.start + drag.d)), bars: drag.bars };
  });
  const inGhost = (track: number, bar: number) => !!ghost && ghost.track === track && bar >= ghost.start && bar < ghost.start + ghost.bars;

  function dragStart(e: PointerEvent, track: number, bar: number) {
    const b = blockAt(arr, track, bar);
    if (!b || e.button > 0) return;
    // a mouse takes a block at once; a finger selects it first, so that it can scroll
    if (e.pointerType === 'mouse') sel = { track, start: b.start };
    else if (!sel || sel.track !== track || sel.start !== b.start) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const resize = bar === blockEnd(b) - 1 && e.clientX > r.right - EDGE;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { track, start: b.start, bars: b.bars, x0: e.clientX, bar: r.width + 1, resize, d: 0, id: e.pointerId, copy: false };
    dragged = false;
  }
  function dragMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = Math.round((e.clientX - drag.x0) / drag.bar);
    const copy = !drag.resize && copyDrag(e);
    if (d !== drag.d || copy !== drag.copy) { if (d !== drag.d) dragged = true; drag = { ...drag, d, copy }; }
  }
  function dragEnd(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const g = ghost;
    const { track, start, copy } = drag;
    const b = blockAt(arr, track, start);
    drag = null;
    if (!g) return;
    cutBar = null;
    if (copy && b) store.arrPlace({ ...b, start: g.start });
    else store.arrSet(track, start, g.start, g.bars);
    sel = { track, start: g.start };
  }
  function cellClick(track: number, bar: number) {
    if (erase) return;
    if (dragged) { dragged = false; return; }
    tapCell(track, bar);
  }

  // --- ready-made tracks: whole forms from the clips there already are, open while the timeline is empty ---
  let showIdeas = $state(untrack(() => !project.arr.length));
  let ideaSeed = $state(0);
  const ideas = $derived(showIdeas ? trackIdeas(project, ideaSeed) : []);
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
  function useIdea(idea: TrackIdea) {
    // the section names are written in the interface language
    if (!store.arrIdea(idea.arr, idea.marks.map((m) => ({ ...m, label: tl(m.label) })))) return;
    sel = null;
    erase = false;
    note = '';
    notifyUndo(tl('{name}: the timeline is laid out', { name: tl(idea.name) }), store);
    onSongFrom(null);
    onPlayFrom(0);
  }

  // --- arranging by subtraction: start full (or from a form) and take things away ---
  let size = $state(32);
  let form = $state<FormId>('dance');
  let erase = $state(false);
  let wipe = $state<{ track: number; from: number; to: number; id: number } | null>(null);
  const inWipe = (track: number, bar: number) => !!wipe && wipe.track === track && bar >= Math.min(wipe.from, wipe.to) && bar <= Math.max(wipe.from, wipe.to);
  function wipeDown(e: PointerEvent, track: number, bar: number) {
    if (e.button > 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    wipe = { track, from: bar, to: bar, id: e.pointerId };
  }
  function wipeMove(e: PointerEvent) {
    if (!wipe || e.pointerId !== wipe.id) return;
    const b = barAt(e);
    if (b !== null && b !== wipe.to) wipe = { ...wipe, to: b };
  }
  function wipeUp(e: PointerEvent) {
    if (!wipe || e.pointerId !== wipe.id) return;
    const { track, from, to } = wipe;
    wipe = null;
    const before = store.undoStamp;
    store.arrErase(track, Math.min(from, to), Math.max(from, to) + 1);
    if (store.undoStamp !== before) sel = null;
  }
  function fill() {
    store.arrFillAll(brush, size);
    sel = null;
    erase = true;
    note = tl('Everything plays at once. Now drag across a lane to take things away.');
  }
  function layer() {
    store.arrLayer(brush, size);
    sel = null;
    note = '';
  }
  function sections() {
    // the section names are written in the interface language
    store.arrSetMarks(skeleton(form, total || size).map((m) => ({ ...m, label: tl(m.label) })));
    note = '';
  }

  // --- finishing: an ending after the last bar, something that happens only once ---
  let endKind = $state<'loop' | 'strip' | 'stop'>('loop');
  let onceKind = $state<'vary' | 'drums' | 'silence'>('vary');
  let onceBar = $state(1);
  function addEnding() {
    const r = store.arrEnding(endKind, 4, tl('Ending'));
    if (r === 'empty') note = tl('Arrange something first: the ending is made from the last bar.');
    else if (r === 'full') note = tl('No room: the timeline or the scenes are full.');
    else { note = ''; sel = null; notifyUndo(tl('Ending added at bar {bar}', { bar: r + 1 }), store); }
  }
  function addOnce() {
    const bar = Math.max(1, Math.min(total, Math.round(onceBar))) - 1;
    const ok = store.arrOneOff(bar, onceKind, Date.now() % 1e6, tl('Once'));
    if (!ok) note = onceKind === 'vary' ? tl('Nothing plays in bar {bar}, or no scene is empty.', { bar: bar + 1 }) : tl('Nothing to take out in bar {bar}.', { bar: bar + 1 });
    else { note = ''; sel = null; notifyUndo(tl('Bar {bar} happens only once now', { bar: bar + 1 }), store); }
  }

  // --- section markers: a row above the lanes; tap a bar to name it ---
  const marks = $derived(project.marks ?? []);
  const markAt = (bar: number) => marks.find((m) => m.bar === bar);
  let markBar = $state<number | null>(null);
  let markText = $state('');
  function tapMark(bar: number) {
    sel = null;
    markBar = bar;
    markText = markAt(bar)?.label ?? '';
  }
  function setMark(at: number, label: string) {
    const rest = marks.filter((m) => m.bar !== at);
    store.arrSetMarks(label.trim() ? [...rest, { bar: at, label: label.trim() }] : rest);
  }
  function saveMark() {
    if (markBar === null) return;
    setMark(markBar, markText);
    markBar = null;
  }
  const sectionOf = (bar: number) => [...marks].reverse().find((m) => m.bar <= bar);

  // --- bar numbers: a tap chooses where Play starts (and goes there when the song plays), a double tap plays from there; a drag sets the loop ---
  const isDouble = doublePress();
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
    if (e.button > 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    loopFrom = bar;
    loopTo = bar;
  }
  function loopMove(e: PointerEvent) {
    if (loopFrom === null) return;
    const b = barAt(e);
    if (b !== null) loopTo = b;
  }
  function loopUp(e: PointerEvent) {
    if (loopFrom === null) return;
    const from = loopFrom;
    loopFrom = null;
    if (from === loopTo) {
      note = '';
      if (isDouble(from, e.timeStamp, e.clientX, e.clientY)) onPlayFrom(from);
      else {
        const bar = from === songFrom && !playing ? null : from;
        cutBar = bar;
        onSongFrom(bar);
      }
      return;
    }
    store.arrSetLoop(loopBetween(from, loopTo));
    // a loop is there to be heard from its start
    onSongFrom(null);
    note = '';
  }

  function toggleMode() {
    if (project.mode === 'arrangement') { store.setMode('session'); return; }
    store.setMode('arrangement');
    if (!playing) void engine.play('current');
  }
</script>

<svelte:window onkeydown={key} />

<section class="arr" class:tight={editing} bind:this={section}>
  <!-- one line, wrapping where the room runs out: how it plays, what gets placed, how it is shaped -->
  <div class="head">
    <button class="mode" class:sel={project.mode === 'arrangement'} aria-pressed={project.mode === 'arrangement'} disabled={!arr.length} onclick={toggleMode}>
      {project.mode === 'arrangement' ? tl('Arrangement: on') : tl('Arrangement: off')}
    </button>
    <button disabled={!arr.length} onclick={() => onPlayFrom(songFrom ?? loop?.start ?? 0)}><Icon name="play" /> {tl('From bar {bar}', { bar: (songFrom ?? loop?.start ?? 0) + 1 })}</button>
    {#if loop}<button onclick={() => store.arrSetLoop(null)} title={tl('Remove the loop')} aria-label={tl('Remove the loop')}>{tl('Loop {a}–{b}', { a: loop.start + 1, b: loop.start + loop.bars })} <Icon name="close" /></button>{/if}
    <span class="dim">{total ? tl('{n} bars', { n: total }) : tl('empty')}</span>

    <div class="brush" role="group" aria-label={tl('Scene to place')}>
      <button aria-label={tl('Previous scene')} disabled={brush <= 0} onclick={() => (brush = Math.max(0, brush - 1))}><Icon name="left" /></button>
      <span class="scene">{scene(brush)}</span>
      <button aria-label={tl('Next scene')} disabled={brush >= project.patterns.length - 1} onclick={() => (brush = Math.min(project.patterns.length - 1, brush + 1))}><Icon name="right" /></button>
      <button class="add" onclick={append}>{tl('+ Add to end')}</button>
    </div>

    <div class="end">
      <Popover label={tl('Shape the song')} kind="dialog" width={380} tour="arr-shape">
        {#snippet face()}<Icon name="spark" /> {tl('Shape the song')} <Icon name="caret-down" />{/snippet}
        {#snippet children()}
          <div class="shape">
            <select aria-label={tl('Length')} bind:value={size}>
              {#each [16, 32, 64, 128] as n (n)}<option value={n}>{tl('{n} bars', { n })}</option>{/each}
            </select>
            <button onclick={fill} title={tl('Every clip plays through the whole length: then take things away')}>{tl('Fill everything')}</button>
            <button onclick={layer} title={tl('Tracks come in one by one, then leave in reverse')}>{tl('Layering')}</button>
          </div>
          <div class="shape">
            <select aria-label={tl('Form')} bind:value={form}>
              <option value="dance">{tl('Build and drop')}</option>
              <option value="song">{tl('Verse and chorus')}</option>
              <option value="arc">{tl('Rise, peak, resolve')}</option>
            </select>
            <button onclick={sections}>{tl('Sections')}</button>
          </div>
          <div class="shape" role="group" aria-label={tl('Finish')}>
            <select aria-label={tl('Ending')} bind:value={endKind}>
              <option value="loop">{tl('Loop the last bar ×4')}</option>
              <option value="strip">{tl('Strip down, one by one')}</option>
              <option value="stop">{tl('Stop on one hit')}</option>
            </select>
            <button disabled={!total} onclick={addEnding}>{tl('Add ending')}</button>
          </div>
          <div class="shape">
            <select aria-label={tl('One-off event')} bind:value={onceKind}>
              <option value="vary">{tl('A bar that changes once')}</option>
              <option value="drums">{tl('Drums out for a bar')}</option>
              <option value="silence">{tl('A bar of silence')}</option>
            </select>
            <label class="at">{tl('bar')} <input type="number" min="1" max={Math.max(1, total)} bind:value={onceBar} /></label>
            <button disabled={!total} onclick={addOnce}>{tl('Once')}</button>
          </div>
        {/snippet}
      </Popover>
      <button class:on={erase} aria-pressed={erase} onclick={() => { erase = !erase; sel = null; }}>{tl('Erase')}</button>
      <button class="recarr" class:on={recArr} aria-pressed={recArr} onclick={onRecArr}><Icon name="record" /> {tl('Record launches')}</button>
      <button class="danger" disabled={!arr.length} onclick={() => { store.arrClear(); sel = null; notifyUndo(tl('Arrangement cleared'), store); }}>{tl('Clear')}</button>
    </div>
  </div>
  {#if recArr}<p class="hint rec-hint">{playing ? tl('Recording: clips you launch in Clips are written here bar by bar, from bar 1.') : tl('Press Play and launch clips in Clips: they are written here bar by bar, from bar 1.')}</p>{/if}

  <!-- with the notes open the room is for the timeline -->
  {#if !editing || !arr.length}
  <div class="ideas">
    <div class="ideas-head">
      <button class="ideas-toggle" aria-expanded={showIdeas} onclick={() => (showIdeas = !showIdeas)}>{tl('Ready-made tracks')}</button>
      {#if ideas.length}<button onclick={() => ideaSeed++}>{tl('Other variants')}</button>{/if}
    </div>
    {#if showIdeas}
      {#if ideas.length}
        <ul class="cards">
          {#each ideas as idea (idea.id)}
            <li>
              <button class="card" onclick={() => useIdea(idea)} aria-label={tl('Use {name} and play it', { name: tl(idea.name) })}>
                <span class="card-name"><Icon name="play" /> {tl(idea.name)}</span>
                <span class="dim">{clock(idea.seconds)} · {tl('{n} bars', { n: idea.bars })}</span>
                <svg viewBox="0 0 {idea.bars} {project.tracks.length}" preserveAspectRatio="none" aria-hidden="true">
                  {#each idea.arr as b (`${b.track}:${b.start}`)}
                    <rect x={b.start} y={b.track + 0.1} width={b.bars - 0.25} height="0.8" style:fill="var(--clip-{project.tracks[b.track].color % CLIP_COLORS})" />
                  {/each}
                </svg>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">{tl('Put notes in a clip first: the tracks are made from your clips.')}</p>
      {/if}
    {/if}
  </div>

  {/if}

  {#if erase}<p class="hint">{tl('Erase: drag across a lane to cut those bars out of it. Arrange by taking away.')}</p>{/if}

  <div class="scroller" role="grid" aria-label={tl('Arrangement timeline')} bind:clientWidth={scrollW}>
    <div class="grid" style:grid-template-columns="{NAME_W}px repeat({cols}, minmax(var(--cell), 1fr))">
      <i class="probe" aria-hidden="true" bind:clientWidth={cellW}></i>
      <span class="corner"></span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        <span class="num" class:now={bar === nowBar} class:loop={inLoop(bar)} class:from={bar === songFrom} data-bar={bar}
          role="button" tabindex="-1" aria-label={tl('Bar {bar}: tap to start here, drag to set the loop', { bar: bar + 1 })}
          onpointerdown={(e) => loopDown(e, bar)} onpointermove={loopMove} onpointerup={loopUp} onpointercancel={() => (loopFrom = null)} oncontextmenu={(e) => { if (isDesktop()) barMenu(e, bar); }}>{bar + 1}</span>
      {/each}
      <span class="name mk-name">{tl('Sections')}</span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        {@const m = markAt(bar)}
        <button class="mk" class:start={!!m} class:in={!m && !!sectionOf(bar)} class:cur={markBar === bar}
          aria-label={m ? tl('Section {label} at bar {bar}', { label: m.label, bar: bar + 1 }) : tl('Name a section at bar {bar}', { bar: bar + 1 })}
          oncontextmenu={(e) => { if (isDesktop()) barMenu(e, bar); }}
          onclick={() => tapMark(bar)}>{#if m}<span>{m.label}</span>{/if}</button>
      {/each}
      <!-- the blocks lie under the cells, which keep the clicks and the marks -->
      {#each arr as b (`${b.track}:${b.start}`)}
        {@const picked = !!sel && sel.track === b.track && sel.start === b.start}
        {@const clip = pictures(b)}
        <div class="block" class:picked class:faint={!!drag && !drag.copy && drag.track === b.track && drag.start === b.start} aria-hidden="true"
          style:grid-row="{b.track + 3} / {b.track + 4}" style:grid-column="{b.start + 2} / span {b.bars}" style:--c="var(--clip-{(project.tracks[b.track]?.color ?? 0) % CLIP_COLORS})">
          <span class="bname">{b.scene + 1}{#if b.bars > 1}&ensp;{project.patterns[b.scene]?.name}{/if}</span>
          <div class="notes">
            {#each { length: clip.times } as _, i (i)}
              <span style:left="{(i * clip.len - clip.skip) / clip.steps * 100}%" style:width="{clip.len / clip.steps * 100}%"><ClipPicture notes={clip.notes} tall={isDrum(project.tracks[b.track]?.kind)} /></span>
            {/each}
          </div>
        </div>
      {/each}
      {#each project.tracks as tr, track (track)}
        <button class="name tr" class:cur={isDesktop() && track === selTrack} style:--c="var(--clip-{tr.color % CLIP_COLORS})" title={tr.name} onclick={() => onTrack(track)} oncontextmenu={(e) => { if (isDesktop()) trackMenu(e, store, track); }}>{tr.name}</button>
        {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
          {@const b = blockAt(arr, track, bar)}
          <button
            class="cell"
            class:blk={!!b}
            class:first={b && b.start === bar}
            class:last={b && blockEnd(b) - 1 === bar}
            class:ghost={inGhost(track, bar)}
            class:grab={b && sel && sel.track === track && sel.start === b.start}
            class:cut={cut?.track === track && cut.at === bar}
            class:now={bar === nowBar}
            class:wipe={inWipe(track, bar)}
            class:erasing={erase}
            data-bar={bar}
            style:--c="var(--clip-{tr.color % CLIP_COLORS})"
            aria-label={b ? tl('{name}, scene {n}, bar {bar}', { name: tr.name, n: b.scene + 1, bar: bar + 1 }) : tl('{name}, bar {bar}: empty', { name: tr.name, bar: bar + 1 })}
            onclick={() => cellClick(track, bar)}
            oncontextmenu={(e) => { if (isDesktop() && !erase) cellMenu(e, track, bar); }}
            ondblclick={() => { if (erase) return; if (b) open(b); else if (live) tapCell(track, bar, true); }}
            onpointerdown={(e) => (erase ? wipeDown(e, track, bar) : dragStart(e, track, bar))}
            onpointermove={(e) => (erase ? wipeMove(e) : dragMove(e))}
            onpointerup={(e) => (erase ? wipeUp(e) : dragEnd(e))}
            onpointercancel={() => { drag = null; wipe = null; }}
          ></button>
        {/each}
      {/each}
    </div>
  </div>

  <div class="panel">
    {#if markBar !== null}
      <form class="markf" onsubmit={(e) => { e.preventDefault(); saveMark(); }}>
        <label for="mk">{tl('Section at bar {bar}', { bar: markBar + 1 })}</label>
        <input id="mk" maxlength="40" placeholder={tl('Intro, Drop, Break…')} bind:value={markText} />
        <button type="submit">{tl('Save')}</button>
        {#if markAt(markBar)}<button type="button" class="danger" onclick={() => { markText = ''; saveMark(); }}>{tl('Delete')}</button>{/if}
        <button type="button" onclick={() => (markBar = null)}>{tl('Cancel')}</button>
      </form>
    {:else if selBlock}
      <output class="what">{project.tracks[selBlock.track].name} · {scene(selBlock.scene)} · {tl('bars {a}–{b}', { a: selBlock.start + 1, b: blockEnd(selBlock) })}{#if selBlock.from}{' · '}{tl('from bar {n} of the clip', { n: (clipBar(selBlock, selBlock.start) % clipBars(project.patterns[selBlock.scene], selBlock.track)) + 1 })}{/if}</output>
      <div class="btns">
        {#if onOpen && !editing}<button onclick={() => open(selBlock)}><Icon name="pencil" /> {tl('Edit notes')}</button>{/if}
        <button aria-label={tl('Earlier scene')} onclick={() => setScene(selBlock, selBlock.scene - 1)} disabled={selBlock.scene <= 0}>{tl('Scene')} −</button>
        <button aria-label={tl('Later scene')} onclick={() => setScene(selBlock, selBlock.scene + 1)} disabled={selBlock.scene >= project.patterns.length - 1}>{tl('Scene')} +</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars - 1); }} disabled={selBlock.bars <= 1}>{tl('Length')} −</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars + 1); }} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Length')} +</button>
        <button aria-label={tl('Move earlier')} onclick={() => move(-1)} disabled={selBlock.start <= 0}><Icon name="left" /></button>
        <button aria-label={tl('Move later')} onclick={() => move(1)} disabled={blockEnd(selBlock) >= MAX_BARS}><Icon name="right" /></button>
        <button onclick={duplicate} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Duplicate')}</button>
        <button onclick={split} disabled={!cut} title={tl('Click the bar of a block where it should be cut: any but its first.')}>{tl('Split')}</button>
        <button class="danger" onclick={remove}>{tl('Delete')}</button>
      </div>
    {:else if !editing || note}
      {#if live && !note}<p class="hint">{tl('Click an empty bar: Play starts there. Double-click it: the chosen scene’s clip goes there.')}</p>{/if}
      {#if note}<p class="hint">{note}</p>{/if}
      {@const how = tl('Tap an empty bar to place the chosen scene’s clip there. Tap a block to edit it, then drag it to move or drag its right edge to stretch it. Tap a bar number to start from there, tap it twice to play at once, drag across the numbers to loop.')}
      {#if isDesktop() && !live && !note}<div class="how"><p class="hint">{how}</p><Help article="arrangement" /></div>{:else}<Help article="arrangement" text={how} />{/if}
    {/if}
  </div>
</section>

<style>
  .arr { --cell: var(--ctl); display: flex; flex-direction: column; gap: 6px; }
  .head, .brush, .end { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .head button, .btns button { padding: 0 10px; white-space: nowrap; }
  .ideas { display: flex; flex-direction: column; gap: 6px; }
  .ideas-head { display: flex; gap: 6px; flex-wrap: wrap; }
  .ideas-head button { padding: 0 10px; }
  .ideas-toggle { margin-right: auto; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
  .card { display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; height: auto; padding: 8px; text-align: left; }
  .card-name { font-size: var(--fs-body); }
  .card svg { width: 100%; height: 56px; }
  .dim { color: var(--text-2); font-size: var(--fs-label); }
  .brush { flex-wrap: nowrap; margin-left: 12px; min-width: 0; }
  .scene { min-width: 7em; max-width: 14em; text-align: center; font-size: var(--fs-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .end { margin-left: auto; }
  .scroller { overflow-x: auto; overscroll-behavior-x: contain; border-radius: var(--r-panel); background: var(--surface-1); }
  /* with the notes open under it the timeline scrolls by itself: its ruler, the keys above and the chosen block's below stay */
  .tight { height: 100%; min-height: 0; }
  .tight .scroller { flex: 0 1 auto; min-height: 0; overflow-y: auto; scroll-padding-top: 52px; }
  .tight .num, .tight .mk, .tight .corner, .tight .mk-name { position: sticky; top: 0; z-index: 2; }
  .tight .mk, .tight .mk-name { top: 29px; }
  .tight .mk.start { z-index: 3; }
  .tight .corner, .tight .mk-name { z-index: 4; }
  /* the lines between them too, or the rows would show through while they pass under */
  .tight :is(.num, .mk, .corner, .mk-name):not(:focus-visible, .cur) { outline: 1px solid var(--divider); outline-offset: 0; }
  .tight .panel { flex: none; flex-flow: row wrap; align-items: center; gap: 6px 12px; }
  .grid { position: relative; display: grid; width: max-content; min-width: 100%; gap: 1px; background: var(--divider); }
  /* one bar plus its grid line, measured to fill the panel with bars */
  .probe { position: absolute; visibility: hidden; width: calc(var(--cell) + 1px); height: 0; }
  .grid > * { background: var(--surface-1); }
  .corner, .name { position: sticky; left: 0; z-index: 1; }
  .name { display: flex; align-items: center; padding: 0 4px; height: var(--lane, var(--cell)); font-size: var(--fs-label); border-left: 4px solid var(--c); overflow: hidden; white-space: nowrap; }
  button.tr { min-height: 0; border-width: 0 0 0 4px; border-radius: 0; background: var(--surface-1); color: inherit; font-weight: 400; justify-content: flex-start; }
  button.tr.cur { background: var(--surface-3); font-weight: 700; }
  .num { display: grid; place-items: center; height: 28px; color: var(--text-2); }
  .num { touch-action: none; cursor: col-resize; user-select: none; -webkit-user-select: none; }
  .num.loop { background: color-mix(in srgb, var(--on) 26%, var(--surface-1)); color: var(--text-1); }
  .num.from { box-shadow: inset 4px 0 0 var(--on); color: var(--text-1); font-weight: 700; }
  .num.now { background: var(--on); color: var(--on-text); }
  .cell.grab { touch-action: none; cursor: grab; }
  .cell.grab.last { box-shadow: inset -5px 0 0 rgba(0, 0, 0, 0.35); cursor: ew-resize; }
  .cell.ghost { outline: 2px dashed var(--on); outline-offset: -2px; }
  .shape { display: flex; gap: 6px; align-items: center; padding: 4px; }
  .shape select { flex: 1; min-width: 0; }
  .shape button { padding: 0 10px; white-space: nowrap; }
  .at { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .at input { width: 4.5em; }
  .mk { height: 22px; padding: 0; border: 0; border-radius: 0; background: var(--surface-1); font-size: var(--fs-label); color: var(--text-1); position: relative; overflow: visible; text-align: left; }
  .mk.in { background: color-mix(in srgb, var(--on) 8%, var(--surface-1)); }
  .mk.start { background: color-mix(in srgb, var(--on) 22%, var(--surface-1)); box-shadow: inset 2px 0 0 var(--on); }
  .mk span { position: absolute; left: 4px; top: 50%; transform: translateY(-50%); white-space: nowrap; z-index: 1; pointer-events: none; font-weight: 600; }
  .mk.cur { outline: 2px solid var(--on); outline-offset: -2px; }
  .mk-name { height: 22px; color: var(--text-2); border-left-color: transparent; }
  .cell.erasing { touch-action: none; cursor: crosshair; }
  .cell.wipe { background: repeating-linear-gradient(45deg, var(--danger) 0 4px, transparent 4px 8px); }
  .markf { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .markf input { flex: 1; min-width: 8em; }
  .markf button { padding: 0 10px; }
  .recarr.on { background: var(--record); color: var(--on-record); }
  .rec-hint { color: var(--danger); }
  .cell { height: var(--lane, var(--cell)); width: 100%; min-width: var(--cell); padding: 0; border: 0; border-radius: 0; background: var(--surface-1); font-size: var(--fs-label); color: var(--on-track); font-weight: 600; }
  /* a block is one piece: its cells are clear and lie over it */
  .cell.blk { background: transparent; z-index: 0; }
  .grid > .block { position: absolute; inset: 1px; z-index: 0; overflow: hidden; border-radius: var(--r-cell); background: color-mix(in srgb, var(--c) 34%, var(--surface-1)); color: var(--c); pointer-events: none; }
  .block.picked { box-shadow: 0 0 0 2px var(--text-1); }
  .block.faint { opacity: .45; }
  .bname { position: absolute; inset: 0 0 auto; height: 15px; padding: 0 5px; background: var(--c); color: var(--on-track); font-size: var(--fs-caption); line-height: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .notes { position: absolute; inset: 18px 0 3px; overflow: hidden; }
  .notes span { position: absolute; top: 0; bottom: 0; }
  .cell.now:not(.blk) { background: var(--surface-2); }
  .cell.now.blk { background-color: color-mix(in srgb, var(--text-1) 22%, transparent); }
  /* where Ctrl+E cuts */
  .cell.cut { background-image: repeating-linear-gradient(var(--text-1) 0 5px, transparent 5px 8px); background-size: 3px 100%; background-position: 4px 0; background-repeat: no-repeat; }
  .panel:empty { display: none; }
  .panel { min-height: 140px; display: flex; flex-direction: column; gap: 6px; }
  .how { display: flex; align-items: flex-start; gap: 6px; }
  .what { font-size: var(--fs-body); }
  .btns { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  button:disabled { opacity: 0.4; }
</style>
