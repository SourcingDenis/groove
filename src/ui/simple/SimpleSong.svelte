<script lang="ts">
  import { openHelp } from '../help/state.svelte';
  import { tick } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { arrBars, layering, validLoop } from '../../arrangement';
  import type { PlayPosition } from '../../engine/engine';
  import type { Project } from '../../model';
  import { cellScene, duplicatePart, insertScene, movePart, partEnd, parts, removePart, renamePart, resizePart, setCell, stepBars, type Part, type PartError, type SongEdit } from '../../parts';
  import { hasClip, thumb, usedScenes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import Sheet from '../Sheet.svelte';
  import { notify, notifyUndo } from '../toast.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';

  interface Props {
    project: Project;
    store: Store;
    pos: PlayPosition;
    playing: boolean;
    cols: Column[];
    /** the song's own menu, opened from the header */
    menu: boolean;
    /** the bar ▶ starts from, null = the beginning */
    songFrom: number | null;
    onSongFrom: (bar: number | null) => void;
    onPlayFrom: (bar: number) => void;
    /** lay the filled rows of the clip grid out */
    onFromRows: () => void;
    onClips: () => void;
    onTimeline: () => void;
  }
  let { project, store, pos, playing, cols, menu = $bindable(), songFrom, onSongFrom, onPlayFrom, onFromRows, onClips, onTimeline }: Props = $props();

  const list = $derived(parts(project));
  const total = $derived(arrBars(project.arr));
  const scenes = $derived(usedScenes(project));
  const loop = $derived(validLoop(project.arrLoop));
  const nowBar = $derived(playing && project.mode === 'arrangement' ? pos.bar : -1);

  const sceneName = (s: number) => project.patterns[s]?.name ?? '';
  const nameOf = (x: Part) => x.label ?? (x.scene < 0 ? tl('Silence') : sceneName(x.scene));
  const color = (c: Column) => `var(--clip-${c.color % 14})`;
  /** the scene a column plays in a part, null = silent */
  const cellOf = (x: Part, c: Column) => c.tracks.map((t) => x.clips[t]).find((s) => s !== null) ?? null;
  const anyClip = (c: Column) => scenes.some((s) => hasClip(project, c, s));
  const isNow = (x: Part) => nowBar >= x.start && nowBar < partEnd(x);
  const looped = (x: Part) => !!loop && x.start < loop.start + loop.bars && partEnd(x) > loop.start;
  const startsHere = (x: Part) => songFrom !== null && songFrom >= x.start && songFrom < partEnd(x);

  /** the chosen part: its row opens the tools, and a scene is added after it */
  let picked = $state<number | null>(null);
  const sel = $derived(picked !== null && picked < list.length ? picked : null);
  let more = $state<number | null>(null);
  let choose = $state<{ i: number; col: string } | null>(null);
  const chooseCol = $derived(cols.find((c) => c.id === choose?.col));

  // --- edits: one undo step each ---
  function why(e: PartError): string {
    if (e === 'full') return tl('No room: a song is at most 64 bars.');
    if (e === 'last') return tl('A song cannot end in silence. Remove the whole part instead.');
    if (e === 'empty') return tl('There is no clip here yet.');
    return '';
  }
  /** Writes an edit; `bars` = the parts moved, so a starting place chosen before means nothing now. */
  function apply(r: SongEdit | PartError, opts: { bars?: boolean; removes?: boolean } = {}): boolean {
    if (typeof r === 'string') {
      if (r !== 'same') notify(why(r));
      return false;
    }
    if (!store.arrSetSong(r, opts.removes)) return false;
    if (opts.bars && songFrom !== null) onSongFrom(null);
    return true;
  }
  async function show(i: number) {
    picked = i;
    await tick();
    scroller?.querySelector(`[data-part="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function add(scene: number) {
    const i = sel === null ? list.length : sel + 1;
    if (apply(insertScene(store.get(), scene, sel === null ? total : partEnd(list[sel])), { bars: true })) void show(i);
  }
  function remove(i: number) {
    const name = nameOf(list[i]);
    if (!apply(removePart(store.get(), i), { bars: true, removes: true })) return;
    picked = null;
    notifyUndo(tl('“{name}” removed', { name }), store);
  }
  function duplicate(i: number) {
    if (apply(duplicatePart(store.get(), i, tl('Silence')), { bars: true })) void show(i + 1);
  }
  function resize(i: number, dir: 1 | -1) {
    apply(resizePart(store.get(), i, stepBars(list[i].bars, dir)), { bars: true });
  }
  function place(i: number, to: number) {
    if (apply(movePart(store.get(), i, to, tl('Silence')), { bars: true })) picked = to;
  }
  function toggle(i: number, c: Column) {
    const p = store.get();
    const x = parts(p)[i];
    const on = cellOf(x, c) !== null;
    const scene = on ? null : cellScene(p, x, c.tracks);
    if (scene === -1) { notify(tl('{name} has no clips yet: make one in Clips.', { name: colLabel(c) })); return; }
    apply(setCell(p, i, c.tracks, scene, nameOf), { removes: on });
  }
  function pick(scene: number | null) {
    if (!choose || !chooseCol) return;
    apply(setCell(store.get(), choose.i, chooseCol.tracks, scene, nameOf), { removes: scene === null });
    choose = null;
  }

  // --- the part's and the song's menus ---
  function once(i: number, kind: 'vary' | 'drums') {
    more = null;
    const bar = partEnd(list[i]) - 1;
    if (store.arrOneOff(bar, kind, Date.now() % 1e6, tl('Once'))) notifyUndo(tl('Bar {bar} happens only once now', { bar: bar + 1 }), store);
    else notify(kind === 'vary' ? tl('Nothing plays in bar {bar}, or no scene is empty.', { bar: bar + 1 }) : tl('Nothing to take out in bar {bar}.', { bar: bar + 1 }));
  }
  function ending(kind: 'loop' | 'strip' | 'stop') {
    menu = false;
    const r = store.arrEnding(kind, 4, tl('Ending'));
    if (r === 'full' || r === 'empty') notify(tl('No room: the timeline or the scenes are full.'));
    else notifyUndo(tl('Ending added at bar {bar}', { bar: r + 1 }), store);
  }
  function layer() {
    menu = false;
    const p = store.get();
    // the drums are one instrument here: they come in and leave together, with the first and last of them
    const laid = layering(p, Math.max(0, scenes[0] ?? 0), Math.max(16, total));
    const drums = cols.find((c) => c.kind === 'beat')?.tracks ?? [];
    const widest = laid.filter((b) => drums.includes(b.track)).reduce((m, b) => (b.bars > m.bars ? b : m), { start: 0, bars: 0 });
    const arr = laid.map((b) => (drums.includes(b.track) ? { ...b, start: widest.start, bars: widest.bars } : b));
    if (!arr.length || !apply({ arr, marks: [], arrLoop: null }, { bars: true })) return;
    picked = null;
    notifyUndo(tl('Instruments come in one by one'), store);
  }
  function clear() {
    menu = false;
    if (!apply({ arr: [], marks: [], arrLoop: null }, { bars: true, removes: true })) return;
    picked = null;
    notifyUndo(tl('Song cleared'), store);
  }

  // --- the table: it fits the screen while cells stay wide enough for a thumb, else it scrolls sideways ---
  const RAIL = 88;
  const MIN_CELL = 48;
  let scroller = $state<HTMLElement>();
  let w = $state(0);
  const fits = $derived(RAIL + cols.length * MIN_CELL <= w);
  const cellW = $derived(fits ? (w - RAIL) / Math.max(1, cols.length) : MIN_CELL + 4);

  // --- gestures: tap = click; hold a cell = choose its clip, hold a name = carry the part; pull a row left = remove it ---
  const HOLD_MS = 420;
  const PULL = 96;
  let press: { i: number; col: string | null; x: number; y: number; id: number; timer: ReturnType<typeof setTimeout> } | null = null;
  let pull = $state<{ i: number; dx: number } | null>(null);
  let carry = $state<{ i: number; dy: number; h: number } | null>(null);
  let from = { y: 0, top: 0, now: 0 };
  /** the finger did something else: the click that follows is not a tap */
  let swallow = false;
  const to = $derived(carry ? Math.max(0, Math.min(list.length - 1, carry.i + Math.round(carry.dy / carry.h))) : -1);
  /** how far a row steps aside for the carried one */
  function shift(i: number): number {
    if (!carry) return 0;
    if (i === carry.i) return carry.dy;
    if (i > carry.i && i <= to) return -carry.h;
    if (i < carry.i && i >= to) return carry.h;
    return 0;
  }

  function down(e: PointerEvent, i: number) {
    if (press || !e.isPrimary || e.button !== 0) return;
    swallow = false;
    const el = e.target as HTMLElement;
    const row = e.currentTarget as HTMLElement;
    const col = el.closest<HTMLElement>('[data-col]')?.dataset.col ?? null;
    const id = e.pointerId;
    press = { i, col, x: e.clientX, y: e.clientY, id, timer: setTimeout(() => {
      if (!press) return;
      swallow = true;
      navigator.vibrate?.(12);
      if (col !== null) {
        press = null;
        const c = cols.find((x) => x.id === col);
        if (c && !anyClip(c)) { notify(tl('{name} has no clips yet: make one in Clips.', { name: colLabel(c) })); return; }
        choose = { i, col };
      } else void lift(i, row, id);
    }, HOLD_MS) };
  }
  async function lift(i: number, row: HTMLElement, id: number) {
    if (list.length < 2 || !scroller || !press) return;
    // the tools of an open row fold away: keep the carried row under the finger
    const y0 = row.getBoundingClientRect().top;
    const y = press.y;
    picked = null;
    await tick();
    if (!press || !scroller) return;
    scroller.scrollTop += row.getBoundingClientRect().top - y0;
    row.setPointerCapture(id);
    from = { y, top: scroller.scrollTop, now: y };
    carry = { i, dy: 0, h: row.offsetHeight };
    requestAnimationFrame(follow);
  }
  /** near an edge the list scrolls under the carried part */
  function follow() {
    if (!carry || !scroller) return;
    const r = scroller.getBoundingClientRect();
    const near = 56;
    if (from.now > r.bottom - near) scroller.scrollTop += 7;
    else if (from.now < r.top + 48 + near) scroller.scrollTop -= 7;
    carry.dy = from.now - from.y + scroller.scrollTop - from.top;
    requestAnimationFrame(follow);
  }
  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    if (carry) { from.now = e.clientY; return; }
    const dx = e.clientX - press.x;
    if (pull) { pull.dx = Math.min(0, dx); return; }
    if (Math.hypot(dx, e.clientY - press.y) < 10) return;
    clearTimeout(press.timer);
    swallow = true;
    if (fits && dx < 0 && -dx > Math.abs(e.clientY - press.y)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      pull = { i: press.i, dx };
    }
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    clearTimeout(press.timer);
    press = null;
    const { i } = pull ?? carry ?? { i: -1 };
    const pulled = !!pull && pull.dx < -PULL;
    const target = carry ? to : -1;
    pull = carry = null;
    if (e.type === 'pointercancel') return;
    if (pulled) remove(i);
    else if (target >= 0) place(i, target);
  }
  // a carried part must not scroll the list as well; the listener cannot be passive, so it is added by hand
  $effect(() => {
    const el = scroller;
    if (!el) return;
    const stop = (e: TouchEvent) => { if (carry) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => { el.removeEventListener('touchmove', stop); if (press) clearTimeout(press.timer); };
  });
  const tapped = (run: () => void) => { if (swallow) swallow = false; else run(); };
</script>

{#snippet picture(c: Column, s: number)}
  <svg class="thumb" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {#each thumb(project, c, s) as b}<rect x={b.x * 100} y={b.y * 100 - 5} width={Math.max(1.6, b.w * 100 - 0.8)} height="10" />{/each}
  </svg>
{/snippet}

<div class="song" data-tour="simple-song">
  {#if !list.length}
    <div class="none">
      {#if scenes.length}
        <b>{tl('Build the song from your scenes')}</b>
        <p>{tl('Tap a scene below to add it as a part, or lay out all the rows at once.')}</p>
        <button class="big" onclick={onFromRows}>{tl('Make a song from the rows')}</button>
      {:else}
        <b>{tl('No clips yet')}</b>
        <p>{tl('A song is made of the rows of the clip grid. Make a clip first.')}</p>
        <button class="big" onclick={onClips}>{tl('Go to Clips')}</button>
      {/if}
    </div>
  {:else}
    <div class="scroll" bind:this={scroller} bind:clientWidth={w}>
      <div class="table" style:--cell="{cellW}px" style:--rail="{RAIL}px" style:width="{RAIL + cols.length * cellW}px">
        <div class="heads">
          <span class="corner">{tl('{n} bars', { n: total })}</span>
          {#each cols as c (c.id)}
            <span class="head" style:color={color(c)}><KindIcon kind={c.kind} size={20} /><span class="nm">{colLabel(c)}</span></span>
          {/each}
        </div>
        {#each list as x, i (i)}
          {@const name = nameOf(x)}
          <div class="part" class:sel={sel === i} class:carried={carry?.i === i} class:aside={!!carry && carry.i !== i} data-part={i}
            style:transform={shift(i) ? `translateY(${shift(i)}px)` : undefined}>
            {#if pull?.i === i}<span class="gone" class:ready={pull.dx < -PULL} aria-hidden="true"><Icon name="close" /> {tl('Remove')}</span>{/if}
            <!-- the gestures are shortcuts: the row's tools and the menus do the same for the keyboard -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="row" class:free={!fits} style:transform={pull?.i === i ? `translateX(${pull.dx}px)` : undefined}
              onpointerdown={(e) => down(e, i)} onpointermove={move} onpointerup={up} onpointercancel={up} oncontextmenu={(e) => e.preventDefault()}>
              <button class="rail" class:now={isNow(x)} aria-expanded={sel === i} aria-label={tl('Part {n}: {name}, {bars} bars', { n: i + 1, name, bars: x.bars })}
                onclick={() => tapped(() => (picked = sel === i ? null : i))}>
                <span class="name">{name}</span>
                <span class="len">{tl('{n} bars', { n: x.bars })}{#if looped(x)} <Icon name="loop" size={13} />{/if}{#if startsHere(x) && !playing} <Icon name="play" size={12} />{/if}</span>
                {#if isNow(x)}<i class="prog" style:width="{((nowBar - x.start + Math.max(0, pos.step + 1) / 16) / x.bars) * 100}%"></i>{/if}
              </button>
              {#each cols as c (c.id)}
                {@const s = cellOf(x, c)}
                <button class="cell" class:on={s !== null} class:void={!anyClip(c)} style:--c={color(c)} data-col={c.id} aria-pressed={s !== null}
                  aria-label={tl('{name} in part {n}', { name: colLabel(c), n: i + 1 })} onclick={() => tapped(() => toggle(i, c))}>
                  {#if s !== null}<!-- only the drums that play here -->{@render picture({ ...c, tracks: c.tracks.filter((t) => x.clips[t] !== null) }, s)}{#if s !== x.scene}<span class="other">{s + 1}</span>{/if}{:else}<i class="off" aria-hidden="true"></i>{/if}
                </button>
              {/each}
            </div>
            {#if sel === i}
              <div class="tools" style:width="{w}px">
                <button class="go" onclick={() => onPlayFrom(x.start)} aria-label={tl('Play from here')}><Icon name="play" size={18} /></button>
                <span class="size" role="group" aria-label={tl('Length')}>
                  <button disabled={x.bars <= 1} onclick={() => resize(i, -1)} aria-label={tl('Shorter')}>−</button>
                  <output>{x.bars}</output>
                  <button onclick={() => resize(i, 1)} aria-label={tl('Longer')}>+</button>
                </span>
                <button class="wide" onclick={() => duplicate(i)}>{tl('Copy')}</button>
                <button class="wide danger" onclick={() => remove(i)}>{tl('Remove')}</button>
                <button class="dots" onclick={() => (more = i)} aria-haspopup="dialog" aria-label={tl('More about the part')}>⋯</button>
              </div>
            {/if}
          </div>
        {/each}
        <p class="tip" style:width="{w}px">{tl('Tap a cell to switch an instrument on or off, hold it to choose the clip. Hold a name to move the part.')}</p>
      </div>
    </div>
  {/if}

  {#if scenes.length}
    <div class="tray" role="group" aria-label={tl('Add a scene')}>
      <span class="where">{sel === null ? tl('Add to the end') : tl('Add after “{name}”', { name: nameOf(list[sel]) })}</span>
      <div class="chips">
        {#each scenes as s (s)}
          <button class="chip" onclick={() => add(s)} aria-label={tl('Add scene {n}: {name}', { n: s + 1, name: sceneName(s) })}>
            <span class="cn"><b>+ {s + 1}</b> {sceneName(s)}</span>
            <span class="has" aria-hidden="true">{#each cols as c (c.id)}<i class:on={hasClip(project, c, s)} style:--c={color(c)}></i>{/each}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>

{#if choose && chooseCol && list[choose.i]}
  {@const c = chooseCol}
  {@const cur = cellOf(list[choose.i], c)}
  <Sheet title={`${colLabel(c)} · ${nameOf(list[choose.i])}`} onClose={() => (choose = null)}>
    <div class="clips">
      {#each scenes.filter((s) => hasClip(project, c, s)) as s (s)}
        <button class="clip" class:cur={cur === s} aria-pressed={cur === s} style:--c={color(c)} onclick={() => pick(s)}>
          <span class="pic">{@render picture(c, s)}</span><span class="cn">{s + 1} · {sceneName(s)}</span>
        </button>
      {/each}
    </div>
    <button class="mi" disabled={cur === null} onclick={() => pick(null)}>{tl('Silent in this part')}</button>
  </Sheet>
{/if}

{#if more !== null && list[more]}
  {@const i = more}
  {@const x = list[i]}
  {@const own = !!loop && loop.start === x.start && loop.bars === x.bars}
  <Sheet title={nameOf(x)} onClose={() => (more = null)}>
    <label class="field">{tl('Name')}
      <input maxlength="40" value={nameOf(x)} placeholder={tl('Intro, Drop, Break…')} onchange={(e) => apply(renamePart(store.get(), i, e.currentTarget.value))} />
    </label>
    <button class="mi" disabled={i === 0} onclick={() => { more = null; place(i, i - 1); }}><Icon name="arrow-up" /> {tl('Move up')}</button>
    <button class="mi" disabled={i === list.length - 1} onclick={() => { more = null; place(i, i + 1); }}><Icon name="arrow-down" /> {tl('Move down')}</button>
    <button class="mi" onclick={() => { more = null; store.arrSetLoop(own ? null : { start: x.start, bars: x.bars }); }}><Icon name="loop" /> {own ? tl('Remove the loop') : tl('Loop this part')}</button>
    <button class="mi" onclick={() => once(i, 'vary')}><Icon name="spark" /> {tl('Change its last bar once')}</button>
    <button class="mi" onclick={() => once(i, 'drums')}><Icon name="scissors" /> {tl('Drums out in its last bar')}</button>
  </Sheet>
{/if}

{#if menu}
  <Sheet title={tl('Song')} onClose={() => (menu = false)}>
    {#if scenes.length}
      <button class="mi two" onclick={() => { menu = false; picked = null; onFromRows(); }}><b>{list.length ? tl('Rebuild the song from the rows') : tl('Make a song from the rows')}</b><small>{tl('Each filled row becomes one part of the song, in order.')}</small></button>
      <button class="mi two" onclick={layer}><b>{tl('Bring instruments in one by one')}</b><small>{tl('Replaces the song: they come in, play together and leave in reverse')}</small></button>
    {/if}
    {#if list.length}
      <span class="lbl">{tl('Add ending')}</span>
      <button class="mi" onclick={() => ending('loop')}>{tl('Loop the last bar ×4')}</button>
      <button class="mi" onclick={() => ending('strip')}>{tl('Strip down, one by one')}</button>
      <button class="mi" onclick={() => ending('stop')}>{tl('Stop on one hit')}</button>
    {/if}
    <span class="lbl">{tl('More')}</span>
    <button class="mi two" onclick={() => { menu = false; onTimeline(); }}><b>{tl('Detailed timeline')}</b><small>{tl('Every bar and block, loops, recording launches')}</small></button>
    {#if list.length}<button class="mi danger" onclick={clear}>{tl('Clear the song')}</button>{/if}
    <button class="mi two" onclick={() => { menu = false; openHelp('arrangement'); }}><b>{tl('Read more')}</b><small>{tl('How a song is put together')}</small></button>
  </Sheet>
{/if}

<style>
  .song { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; --row: 60px; }
  .scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .table { min-width: 100%; }
  .heads { position: sticky; top: 0; z-index: 4; display: flex; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .corner { position: sticky; left: 0; z-index: 1; flex: 0 0 var(--rail); display: grid; place-items: center; background: var(--surface-1); color: var(--text-2); font-size: var(--fs-label); }
  .head { flex: 0 0 var(--cell); min-width: 0; height: 48px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
  .nm { max-width: 100%; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-caption); color: var(--text-2); }

  .part { position: relative; border-bottom: 2px solid var(--surface-0); background: var(--surface-0); }
  .part.aside { transition: transform .15s ease-out; }
  .part.carried { z-index: 3; box-shadow: 0 6px 20px rgba(0, 0, 0, .5); }
  .part.sel::after { content: ''; position: absolute; inset: 0; z-index: 2; border: 2px solid var(--text-1); pointer-events: none; }
  .row { position: relative; display: flex; height: var(--row); touch-action: pan-y; }
  .row.free { touch-action: pan-x pan-y; }
  .row button { -webkit-touch-callout: none; border: 0; border-radius: 0; padding: 0; }
  .gone { position: absolute; top: 0; right: 0; height: var(--row); width: 100%; display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding-right: 16px; color: var(--danger); }
  .gone.ready { background: var(--danger); color: var(--surface-0); font-weight: 600; }
  .row .rail {
    position: sticky; left: 0; z-index: 1; flex: 0 0 var(--rail); width: var(--rail); padding: 0 6px 0 10px; overflow: hidden; background: var(--surface-2);
    display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px;
  }
  .part.sel .rail { background: var(--surface-3); }
  .row .rail.now { background: var(--on); color: var(--on-text); }
  .name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: var(--fs-body); }
  .len { display: flex; align-items: center; gap: 4px; font-size: var(--fs-caption); color: var(--text-2); white-space: nowrap; }
  .now .len { color: inherit; }
  .prog { position: absolute; left: 0; bottom: 0; height: 4px; background: var(--accent); }
  .cell { position: relative; flex: 0 0 var(--cell); width: var(--cell); min-width: 0; height: 100%; background: var(--surface-1); overflow: hidden; }
  .row .cell { border-left: 1px solid var(--surface-0); }
  .cell.on { background: color-mix(in srgb, var(--c) 72%, var(--surface-1)); }
  .off { display: inline-block; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--border); }
  .cell.void .off { border: 0; background: var(--divider); width: 8px; height: 2px; border-radius: 0; }
  .thumb { position: absolute; inset: 16% 8%; width: 84%; height: 68%; }
  .thumb rect { fill: rgba(0, 0, 0, .55); }
  .other { position: absolute; top: 3px; right: 3px; min-width: 18px; padding: 0 4px; border-radius: 9px; background: rgba(0, 0, 0, .72); color: #fff; font-size: var(--fs-caption); line-height: 18px; }

  .tools { position: sticky; left: 0; display: flex; gap: 6px; padding: 6px 8px 8px; }
  .tools button { min-width: 44px; min-height: 44px; padding: 0; }
  .tools .wide { flex: 1 0 auto; padding: 0 6px; }
  .go { background: var(--on); color: var(--on-text); display: grid; place-items: center; }
  .size { display: flex; align-items: center; border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .size button { border: 0; background: transparent; font-size: var(--fs-display); min-width: 36px; }
  .size output { min-width: 22px; text-align: center; font-weight: 600; }
  .tools .dots { background: transparent; border-color: transparent; font-size: var(--fs-display); min-width: 36px; }
  .tip { position: sticky; left: 0; margin: 0; padding: 12px 16px; font-size: var(--fs-label); color: var(--text-2); text-align: center; }

  .none { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; }
  .none b { font-size: var(--fs-value); }
  .none p { margin: 0; max-width: 30ch; color: var(--text-2); }
  .big { min-height: 52px; padding: 0 20px; font-size: var(--fs-title); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--surface-1)); }

  .tray { flex: 0 0 auto; padding: 8px 0; background: var(--surface-1); border-top: 1px solid var(--divider); }
  :global(body:has(.song .tray)) { --tray: 92px; }
  .where { display: block; padding: 0 12px 6px; font-size: var(--fs-label); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chips { display: flex; gap: 6px; overflow-x: auto; padding: 0 12px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chip { flex: 0 0 auto; width: 104px; min-height: 52px; padding: 6px 10px; display: flex; flex-direction: column; justify-content: center; align-items: stretch; gap: 6px; text-align: left; }
  .cn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .has { display: flex; gap: 3px; }
  .has i { flex: 1 1 0; height: 5px; border-radius: 2px; background: var(--divider); }
  .has i.on { background: var(--c); }

  .clips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .clip { min-width: 0; padding: 0; overflow: hidden; font-size: var(--fs-label); }
  .clip.cur { outline: 3px solid var(--text-1); outline-offset: -1px; }
  .clip .pic { position: relative; display: block; height: 56px; background: color-mix(in srgb, var(--c) 72%, var(--surface-1)); }
  .clip .cn { display: block; padding: 6px; }
  .mi { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; min-height: 52px; font-size: var(--fs-title); text-align: left; }
  .mi.two { flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 14px; }
  .mi small, .lbl { color: var(--text-2); font-size: var(--fs-label); }
  .danger { color: var(--danger); }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .field input { min-height: 48px; padding: 0 12px; font: inherit; font-size: var(--fs-title); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); user-select: text; -webkit-user-select: text; }

  @media (orientation: landscape) and (max-height: 500px) {
    .song { --row: 48px; }
    .head { height: 36px; flex-direction: row; gap: 4px; }
    .tray { display: flex; align-items: center; padding: 4px 0; }
    :global(body:has(.song .tray)) { --tray: 52px; }
    .where { flex: 0 0 auto; max-width: 150px; padding: 0 0 0 12px; }
    .chip { min-height: 44px; padding: 4px 10px; gap: 4px; }
    .none { padding: 8px; gap: 6px; }
  }
  @media (prefers-reduced-motion: reduce) { .part.aside { transition: none; } }
</style>
