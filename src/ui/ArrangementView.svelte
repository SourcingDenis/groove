<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { untrack } from 'svelte';
  import { trackIdeas, type TrackIdea } from '../trackideas';
  import { autoRisers, riserAt, RISER_LENGTHS, riserStart } from '../risers';
  import { doublePress } from './range';
  import { isDesktop } from './layout.svelte';
  import { densityFor } from './layout';
  import { barsText, tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { arrBars, blockAt, blockEnd, clipBars, loopBetween, MAX_BARS, skeleton, validLoop, type FormId } from '../arrangement';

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
  }
  let { project, store, engine, pos, playing, songFrom, onSongFrom, onPlayFrom }: Props = $props();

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
    notifyUndo(tl('Block deleted'), store);
    sel = null;
  }

  function append() {
    note = '';
    const at = store.arrAppendScene(brush);
    if (at < 0) note = tl('Nothing to add: the scene is empty or the timeline is full.');
  }

  // --- dragging the selected block: the body moves it, the last bar's right edge stretches it ---
  const CELL = $derived((densityFor(isDesktop()) === 'pointer' ? 24 : 44) + 1); // --ctl cell + 1 px gap
  const EDGE = 14;
  let drag = $state<{ track: number; start: number; bars: number; x0: number; resize: boolean; d: number; id: number } | null>(null);
  let dragged = false;
  const ghost = $derived.by(() => {
    if (!drag || !drag.d) return null;
    if (drag.resize) return { track: drag.track, start: drag.start, bars: Math.max(1, Math.min(MAX_BARS - drag.start, drag.bars + drag.d)) };
    return { track: drag.track, start: Math.max(0, Math.min(MAX_BARS - drag.bars, drag.start + drag.d)), bars: drag.bars };
  });
  const inGhost = (track: number, bar: number) => !!ghost && ghost.track === track && bar >= ghost.start && bar < ghost.start + ghost.bars;

  function dragStart(e: PointerEvent, track: number, bar: number) {
    const b = blockAt(arr, track, bar);
    if (!b || !sel || sel.track !== track || sel.start !== b.start) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const resize = bar === blockEnd(b) - 1 && e.clientX > r.right - EDGE;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { track, start: b.start, bars: b.bars, x0: e.clientX, resize, d: 0, id: e.pointerId };
    dragged = false;
  }
  function dragMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = Math.round((e.clientX - drag.x0) / CELL);
    if (d !== drag.d) { drag = { ...drag, d }; dragged = true; }
  }
  function dragEnd(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const g = ghost;
    const { track, start } = drag;
    drag = null;
    if (!g) return;
    store.arrSet(track, start, g.start, g.bars);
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
    if (!store.arrIdea(idea.arr, idea.marks.map((m) => ({ ...m, label: tl(m.label) })), idea.risers)) return;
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
  function saveMark() {
    if (markBar === null) return;
    const at = markBar;
    const rest = marks.filter((m) => m.bar !== at);
    store.arrSetMarks(markText.trim() ? [...rest, { bar: at, label: markText.trim() }] : rest);
    markBar = null;
  }
  const sectionOf = (bar: number) => [...marks].reverse().find((m) => m.bar <= bar);

  // --- risers: a row above the lanes; a tap on a bar puts one that ends with it, another tap takes it away ---
  let riserBars = $state(2);
  const risers = $derived(project.risers ?? []);
  function tapRiser(bar: number) {
    note = '';
    sel = null;
    markBar = null;
    const r = riserAt(risers, bar);
    store.arrSetRisers(r ? risers.filter((x) => x.bar !== r.bar) : [...risers, { bar, bars: riserBars }]);
  }
  function fillRisers() {
    const found = autoRisers(project);
    note = found.length ? '' : tl('No breaks and no sections to lead into: tap the Risers row to place one.');
    if (!found.length) return;
    store.arrSetRisers(found);
    sel = null;
    notifyUndo(tl('Risers placed: {n}', { n: found.length }), store);
  }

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
      else onSongFrom(from === songFrom && !playing ? null : from);
      return;
    }
    store.arrSetLoop(loopBetween(from, loopTo));
    // a loop is there to be heard from its start
    onSongFrom(null);
    note = '';
  }

  // --- recording Session launches onto the timeline ---
  let recArr = $state(false);
  $effect(() => { recArr = engine.recordingArrangement; });
  function toggleRecArr() {
    recArr = !recArr;
    engine.setArrangementRecord(recArr);
    if (recArr && project.mode === 'arrangement') store.setMode('session');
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
    <button class="fromb" disabled={!arr.length} onclick={() => onPlayFrom(songFrom ?? loop?.start ?? 0)}><Icon name="play" /> {tl('From bar {bar}', { bar: (songFrom ?? loop?.start ?? 0) + 1 })}</button>
    {#if loop}<button class="fromb" onclick={() => store.arrSetLoop(null)} title={tl('Remove the loop')} aria-label={tl('Remove the loop')}>{tl('Loop {a}–{b}', { a: loop.start + 1, b: loop.start + loop.bars })} <Icon name="close" /></button>{/if}
    <span class="dim">{total ? tl('{n} bars', { n: total }) : tl('empty')}</span>
    <button class="recarr" class:on={recArr} aria-pressed={recArr} onclick={toggleRecArr}><Icon name="record" /> {tl('Record launches')}</button>
    <button class="clear danger" disabled={!arr.length} onclick={() => { store.arrClear(); sel = null; notifyUndo(tl('Arrangement cleared'), store); }}>{tl('Clear')}</button>
  </div>
  {#if recArr}<p class="hint rec-hint">{playing ? tl('Recording: clips you launch in Clips are written here bar by bar, from bar 1.') : tl('Press Play and launch clips in Clips: they are written here bar by bar, from bar 1.')}</p>{/if}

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
                    <rect x={b.start} y={b.track + 0.1} width={b.bars - 0.25} height="0.8" style:fill="var(--clip-{project.tracks[b.track].color})" />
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

  <div class="brush" role="group" aria-label={tl('Scene to place')}>
    <button aria-label={tl('Previous scene')} disabled={brush <= 0} onclick={() => (brush = Math.max(0, brush - 1))}><Icon name="left" /></button>
    <span class="scene">{scene(brush)}</span>
    <button aria-label={tl('Next scene')} disabled={brush >= project.patterns.length - 1} onclick={() => (brush = Math.min(project.patterns.length - 1, brush + 1))}><Icon name="right" /></button>
    <button class="add" onclick={append}>{tl('+ Add to end')}</button>
  </div>

  <div class="shape" role="group" aria-label={tl('Shape the song')} data-tour="arr-shape">
    <select aria-label={tl('Length')} bind:value={size}>
      {#each [16, 32, 64, 128] as n (n)}<option value={n}>{tl('{n} bars', { n })}</option>{/each}
    </select>
    <button onclick={fill} title={tl('Every clip plays through the whole length: then take things away')}>{tl('Fill everything')}</button>
    <button onclick={layer} title={tl('Tracks come in one by one, then leave in reverse')}>{tl('Layering')}</button>
    <select aria-label={tl('Form')} bind:value={form}>
      <option value="dance">{tl('Build and drop')}</option>
      <option value="song">{tl('Verse and chorus')}</option>
      <option value="arc">{tl('Rise, peak, resolve')}</option>
    </select>
    <button onclick={sections}>{tl('Sections')}</button>
    <button class="erase" class:on={erase} aria-pressed={erase} onclick={() => { erase = !erase; sel = null; }}>{tl('Erase')}</button>
  </div>
  <div class="shape" role="group" aria-label={tl('Risers')}>
    <select aria-label={tl('Riser length')} bind:value={riserBars}>
      {#each RISER_LENGTHS as n (n)}<option value={n}>{barsText(n)}</option>{/each}
    </select>
    <button disabled={!total} onclick={fillRisers} title={tl('A riser at the end of every break and before every big entry')}>{tl('Risers into breaks')}</button>
  </div>
  <div class="shape" role="group" aria-label={tl('Finish')}>
    <select aria-label={tl('Ending')} bind:value={endKind}>
      <option value="loop">{tl('Loop the last bar ×4')}</option>
      <option value="strip">{tl('Strip down, one by one')}</option>
      <option value="stop">{tl('Stop on one hit')}</option>
    </select>
    <button disabled={!total} onclick={addEnding}>{tl('Add ending')}</button>
    <select aria-label={tl('One-off event')} bind:value={onceKind}>
      <option value="vary">{tl('A bar that changes once')}</option>
      <option value="drums">{tl('Drums out for a bar')}</option>
      <option value="silence">{tl('A bar of silence')}</option>
    </select>
    <label class="at">{tl('bar')} <input type="number" min="1" max={Math.max(1, total)} bind:value={onceBar} /></label>
    <button disabled={!total} onclick={addOnce}>{tl('Once')}</button>
  </div>
  {#if erase}<p class="hint">{tl('Erase: drag across a lane to cut those bars out of it. Arrange by taking away.')}</p>{/if}

  <div class="scroller" role="grid" aria-label={tl('Arrangement timeline')} bind:clientWidth={scrollW}>
    <div class="grid" style:grid-template-columns="{NAME_W}px repeat({cols}, minmax(var(--cell), 1fr))">
      <i class="probe" aria-hidden="true" bind:clientWidth={cellW}></i>
      <span class="corner"></span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        <span class="num" class:now={bar === nowBar} class:loop={inLoop(bar)} class:from={bar === songFrom} data-bar={bar}
          role="button" tabindex="-1" aria-label={tl('Bar {bar}: tap to start here, drag to set the loop', { bar: bar + 1 })}
          onpointerdown={(e) => loopDown(e, bar)} onpointermove={loopMove} onpointerup={loopUp} onpointercancel={() => (loopFrom = null)}>{bar + 1}</span>
      {/each}
      <span class="name mk-name">{tl('Sections')}</span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        {@const m = markAt(bar)}
        <button class="mk" class:start={!!m} class:in={!m && !!sectionOf(bar)} class:cur={markBar === bar}
          aria-label={m ? tl('Section {label} at bar {bar}', { label: m.label, bar: bar + 1 }) : tl('Name a section at bar {bar}', { bar: bar + 1 })}
          onclick={() => tapMark(bar)}>{#if m}<span>{m.label}</span>{/if}</button>
      {/each}
      <span class="name mk-name">{tl('Risers')}</span>
      {#each Array.from({ length: cols }, (_, i) => i) as bar (bar)}
        {@const r = riserAt(risers, bar)}
        <button class="riser" class:on={!!r}
          style:--from={r ? (bar - riserStart(r)) / r.bars : 0} style:--to={r ? (bar - riserStart(r) + 1) / r.bars : 0}
          aria-label={r ? tl('Remove the riser that ends at bar {bar}', { bar: r.bar + 1 }) : tl('Add a riser that ends at bar {bar}', { bar: bar + 1 })}
          onclick={() => tapRiser(bar)}></button>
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
            class:cur={b && sel && sel.track === track && sel.start === b.start}
            class:ghost={inGhost(track, bar)}
            class:dragging={!!drag && b && drag.track === track && drag.start === b.start}
            class:grab={b && sel && sel.track === track && sel.start === b.start}
            class:now={bar === nowBar}
            class:wipe={inWipe(track, bar)}
            class:erasing={erase}
            data-bar={bar}
            style:--c="var(--clip-{tr.color})"
            aria-label={b ? tl('{name}, scene {n}, bar {bar}', { name: tr.name, n: b.scene + 1, bar: bar + 1 }) : tl('{name}, bar {bar}: empty', { name: tr.name, bar: bar + 1 })}
            onclick={() => cellClick(track, bar)}
            onpointerdown={(e) => (erase ? wipeDown(e, track, bar) : dragStart(e, track, bar))}
            onpointermove={(e) => (erase ? wipeMove(e) : dragMove(e))}
            onpointerup={(e) => (erase ? wipeUp(e) : dragEnd(e))}
            onpointercancel={() => { drag = null; wipe = null; }}
          >{#if b && b.start === bar}{b.scene + 1}{/if}</button>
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
      <output class="what">{project.tracks[selBlock.track].name} · {scene(selBlock.scene)} · {tl('bars {a}–{b}', { a: selBlock.start + 1, b: blockEnd(selBlock) })}</output>
      <div class="btns">
        <button aria-label={tl('Earlier scene')} onclick={() => store.arrSetScene(selBlock.track, selBlock.start, selBlock.scene - 1)} disabled={selBlock.scene <= 0}>{tl('Scene')} −</button>
        <button aria-label={tl('Later scene')} onclick={() => store.arrSetScene(selBlock.track, selBlock.start, selBlock.scene + 1)} disabled={selBlock.scene >= project.patterns.length - 1}>{tl('Scene')} +</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars - 1); }} disabled={selBlock.bars <= 1}>{tl('Length')} −</button>
        <button onclick={() => { store.arrResize(selBlock.track, selBlock.start, selBlock.bars + 1); }} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Length')} +</button>
        <button aria-label={tl('Move earlier')} onclick={() => move(-1)} disabled={selBlock.start <= 0}><Icon name="left" /></button>
        <button aria-label={tl('Move later')} onclick={() => move(1)} disabled={blockEnd(selBlock) >= MAX_BARS}><Icon name="right" /></button>
        <button onclick={duplicate} disabled={blockEnd(selBlock) >= MAX_BARS}>{tl('Duplicate')}</button>
        <button class="danger" onclick={remove}>{tl('Delete')}</button>
      </div>
    {:else}
      {#if note}<p class="hint">{note}</p>{/if}<Help article="arrangement" text={tl('Tap an empty bar to place the chosen scene’s clip there. Tap a block to edit it, then drag it to move or drag its right edge to stretch it. Tap a bar number to start from there, tap it twice to play at once, drag across the numbers to loop.')} />
    {/if}
  </div>
</section>

<style>
  .arr { --cell: var(--ctl); display: flex; flex-direction: column; gap: 6px; }
  .bar { flex-wrap: wrap; }
  .bar, .brush { display: flex; gap: 6px; align-items: center; }
  .bar button, .brush button, .btns button { padding: 0 10px; }
  .mode { flex: 1; }
  .ideas { display: flex; flex-direction: column; gap: 6px; }
  .ideas-head { display: flex; gap: 6px; flex-wrap: wrap; }
  .ideas-head button { padding: 0 10px; }
  .ideas-toggle { margin-right: auto; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
  .card { display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; height: auto; padding: 8px; text-align: left; }
  .card-name { font-size: var(--fs-body); }
  .card svg { width: 100%; height: 56px; }
  .dim { color: var(--text-2); font-size: var(--fs-label); }
  .scene { flex: 1 1 auto; max-width: 16em; min-width: 0; text-align: center; font-size: var(--fs-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .add { white-space: nowrap; margin-left: auto; }
  .scroller { overflow-x: auto; overscroll-behavior-x: contain; border-radius: var(--r-panel); background: var(--surface-1); }
  .grid { position: relative; display: grid; width: max-content; min-width: 100%; gap: 1px; background: var(--divider); }
  /* one bar plus its grid line, measured to fill the panel with bars */
  .probe { position: absolute; visibility: hidden; width: calc(var(--cell) + 1px); height: 0; }
  .grid > * { background: var(--surface-1); }
  .corner, .name { position: sticky; left: 0; z-index: 1; }
  .name { display: flex; align-items: center; padding: 0 4px; height: var(--cell); font-size: var(--fs-label); border-left: 4px solid var(--c); overflow: hidden; white-space: nowrap; }
  .num { display: grid; place-items: center; height: 28px; color: var(--text-2); }
  .num { touch-action: none; cursor: col-resize; user-select: none; -webkit-user-select: none; }
  .num.loop { background: color-mix(in srgb, var(--on) 26%, var(--surface-1)); color: var(--text-1); }
  .num.from { box-shadow: inset 4px 0 0 var(--on); color: var(--text-1); font-weight: 700; }
  .fromb { white-space: nowrap; }
  .num.now { background: var(--on); color: var(--on-text); }
  .cell.grab { touch-action: none; cursor: grab; }
  .cell.grab.last { box-shadow: inset -5px 0 0 rgba(0, 0, 0, 0.35); cursor: ew-resize; }
  .cell.dragging { opacity: 0.45; }
  .cell.ghost { outline: 2px dashed var(--on); outline-offset: -2px; }
  .recarr { white-space: nowrap; }
  .shape { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .shape button { padding: 0 10px; }
  .at { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .at input { width: 4.5em; }
  .mk { height: 22px; padding: 0; border: 0; border-radius: 0; background: var(--surface-1); font-size: var(--fs-label); color: var(--text-1); position: relative; overflow: visible; text-align: left; }
  .mk.in { background: color-mix(in srgb, var(--on) 8%, var(--surface-1)); }
  .mk.start { background: color-mix(in srgb, var(--on) 22%, var(--surface-1)); box-shadow: inset 2px 0 0 var(--on); }
  .mk span { position: absolute; left: 4px; top: 50%; transform: translateY(-50%); white-space: nowrap; z-index: 1; pointer-events: none; font-weight: 600; }
  .mk.cur { outline: 2px solid var(--on); outline-offset: -2px; }
  /* a wedge that grows from the riser's first bar to its last */
  .riser { height: 22px; min-width: 0; padding: 0; border: 0; border-radius: 0; background: var(--surface-1); }
  .riser.on { background: var(--on); margin-right: -1px; clip-path: polygon(0 calc(100% - 15% - 85% * var(--from)), 100% calc(100% - 15% - 85% * var(--to)), 100% 100%, 0 100%); }
  .mk-name { height: 22px; color: var(--text-2); border-left-color: transparent; }
  .cell.erasing { touch-action: none; cursor: crosshair; }
  .cell.wipe { background: repeating-linear-gradient(45deg, var(--danger) 0 4px, transparent 4px 8px); }
  .markf { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .markf input { flex: 1; min-width: 8em; }
  .markf button { padding: 0 10px; }
  .recarr.on { background: var(--record); color: var(--on-record); }
  .rec-hint { color: var(--danger); }
  .cell { height: var(--cell); width: 100%; min-width: var(--cell); padding: 0; border: 0; border-radius: 0; background: var(--surface-1); font-size: var(--fs-label); color: var(--on-track); font-weight: 600; }
  .cell.blk { background: var(--c); }
  .cell.blk:not(.last) { margin-right: -1px; }
  .cell.now:not(.blk) { background: var(--surface-2); }
  .cell.now.blk { filter: brightness(1.25); }
  .cell.cur { outline: 3px solid var(--on); outline-offset: -3px; z-index: 0; }
  .panel { min-height: 140px; display: flex; flex-direction: column; gap: 6px; }
  .what { font-size: var(--fs-body); }
  .btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  button:disabled { opacity: 0.4; }
</style>
