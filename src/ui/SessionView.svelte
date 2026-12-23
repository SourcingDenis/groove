<script lang="ts">
  import Help from './Help.svelte';
  import { notifyUndo } from './toast.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import { GEN_KINDS } from './GenerateSheet.svelte';
  import { holdsNotes } from '../engine/sequencer';
  import { tl } from '../i18n.svelte';
  import { onMount } from 'svelte';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { CLIP_COLORS, FOLLOW_ACTIONS, FOLLOW_BARS, QUANTS, type Follow, type FollowAction, type Project } from '../model';
  import Slider from './Slider.svelte';
  import { canFold, clipLen, columns, hasClip, type Column } from '../simple';
  import { kitView, setFolded } from './kitView.svelte';
  import type { Store } from '../store/store';
  import { STOP } from '../engine/sequencer';
  import { MANY_TRACKS, MAX_TRACKS, NEW_TRACKS, type NewTrack } from '../tracks';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    /** open the clip in the step editor */
    onEdit: (track: number, scene: number) => void;
    /** wide screens: a clip you touch is also the one the editor shows */
    onSelect?: (track: number, scene: number) => void;
    selTrack?: number;
    /** open the generator on a track; the scene to write to is already selected */
    onGenerate?: (track: number) => void;
    /** the clip menu on a clip that has notes offers this instead of Generate */
    onDevelop?: (track: number) => void;
  }
  let { project, store, engine, pos, playing, onEdit, onSelect, selTrack = -1, onGenerate, onDevelop }: Props = $props();

  let addKind = $state<NewTrack>('lead');
  const LONG_PRESS_MS = 400;
  const QUANT_LABEL: Record<number, string> = { 1: 'None', 4: '1/4', 8: '1/2', 16: '1 bar', 32: '2 bars', 64: '4 bars' };

  // phones show 4 tracks per page; wide screens show them all
  let narrow = $state(false);
  let page = $state(0);
  onMount(() => {
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  const PER_PAGE = 4;
  /** a track each, or the drums folded into one */
  const all = $derived(columns(project, kitView.folded));
  const pages = $derived(narrow ? Math.ceil(all.length / PER_PAGE) : 1);
  const shown = $derived(Math.min(page, pages - 1));
  const cols = $derived(narrow ? all.slice(shown * PER_PAGE, shown * PER_PAGE + PER_PAGE) : all);
  const nameOf = (c: Column) => (c.kind === 'beat' ? tl(c.name) : c.name);
  /** the track an editor opens on: the first of the column with a clip here */
  const lead = (c: Column, s: number) => c.tracks.find((t) => project.patterns[s].has[t]) ?? c.tracks[0];

  const ts = (t: number) => (playing ? pos.tracks[t] : undefined);
  const isPlaying = (c: Column, s: number) => c.tracks.some((t) => ts(t)?.clip === s);
  const isQueued = (c: Column, s: number) => c.tracks.some((t) => ts(t)?.queued === s);
  const isStopping = (c: Column) => c.tracks.some((t) => ts(t)?.clip != null && ts(t)?.queued === STOP);
  const sceneQueued = (s: number) => playing && pos.tracks.some((x) => x.queued === s);
  const sceneLive = (s: number) => playing && pos.tracks.some((x) => x.clip === s);
  const progress = (c: Column, s: number) => {
    const st = c.tracks.map(ts).find((x) => x?.clip === s);
    if (!st || st.pos < 0) return 0;
    const len = clipLen(project, c, s);
    return ((st.pos % len) + 1) / len;
  };
  const color = (c: { color: number }) => `var(--clip-${c.color % CLIP_COLORS})`;

  // --- clip gestures: tap launches on release, hold opens the menu ---
  let menu = $state<{ col: string; scene: number } | null>(null);
  const menuCol = $derived(all.find((c) => c.id === menu?.col) ?? null);
  function fold() {
    menu = null;
    setFolded(!kitView.folded);
  }
  interface Press { c: Column; s: number; x: number; y: number; timer: ReturnType<typeof setTimeout>; long: boolean }
  let press: Press | null = null;

  function down(e: PointerEvent, c: Column, s: number) {
    const timer = setTimeout(() => {
      if (!press) return;
      press.long = true;
      navigator.vibrate?.(15);
      menu = { col: c.id, scene: s };
    }, LONG_PRESS_MS);
    press = { c, s, x: e.clientX, y: e.clientY, timer, long: false };
  }
  function move(e: PointerEvent) {
    // a finger that wandered off is scrolling, not tapping
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel();
  }
  function up() {
    if (!press) return;
    clearTimeout(press.timer);
    const p = press;
    press = null;
    if (!p.long) tap(p.c, p.s);
  }
  function cancel() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  function tap(c: Column, s: number) {
    if (hasClip(project, c, s)) {
      for (const t of c.tracks) engine.launchClip(t, s);
      onSelect?.(lead(c, s), s);
    } else {
      store.createClips(c.tracks, s);
      onEdit(c.tracks[0], s);
    }
  }
  // keyboard / assistive tech: a click with no pointer launches (Shift opens the menu)
  function click(e: MouseEvent, c: Column, s: number) {
    if (e.detail !== 0) return;
    if (e.shiftKey) menu = { col: c.id, scene: s };
    else tap(c, s);
  }

  // follow actions: what a clip does by itself after it has played a while
  const FOLLOW_LABEL: Record<FollowAction, string> = { next: 'Next', prev: 'Previous', first: 'First', random: 'Random', other: 'Other', stop: 'Stop' };
  const FOLLOW_ICON: Record<FollowAction, IconName> = { next: 'arrow-down', prev: 'arrow-up', first: 'to-top', random: 'dice', other: 'not-equal', stop: 'stop' };
  const followOf = (t: number, s: number): Follow | null => project.patterns[s]?.follow?.[t] ?? null;
  function setFollow(t: number, s: number, patch: Partial<Follow> | null) {
    const cur = followOf(t, s);
    store.setFollow(t, s, patch === null ? null : { action: 'next', bars: 4, chance: 1, ...cur, ...patch });
  }

  function menuDuplicate() {
    if (!menu || !menuCol) return;
    store.duplicateClips(menuCol.tracks, menu.scene);
    menu = null;
  }
  function menuDelete() {
    if (!menu || !menuCol) return;
    store.deleteClips(menuCol.tracks, menu.scene);
    notifyUndo(tl('Clip deleted'), store);
    menu = null;
  }
  function menuEdit() {
    if (!menu || !menuCol) return;
    const s = menu.scene;
    const t = lead(menuCol, s);
    menu = null;
    onEdit(t, s);
  }
</script>

<section class="page" data-tour="clips">
  <div class="bar">
    <label class="quant">
      <span>{tl('Launch')}</span>
      <select value={project.quant} onchange={(e) => store.setQuant(Number((e.currentTarget as HTMLSelectElement).value))}>
        {#each QUANTS as q}<option value={q}>{tl(QUANT_LABEL[q])}</option>{/each}
      </select>
    </label>
    {#if onGenerate}
      <button class="gen" data-tour="gen-clips" onclick={() => onGenerate(selTrack >= 0 ? selTrack : 0)}><Icon name="spark" /> {tl('Generate')}</button>
    {/if}
    {#if canFold(project)}
      <button class="fold" onclick={fold}>{kitView.folded ? tl('Unfold drums') : tl('Fold drums')}</button>
    {/if}
    <button class="stopall" disabled={!playing} onclick={() => engine.stopAll()} aria-label={tl('Stop all clips')}><Icon name="stop" />&nbsp;{tl('All')}</button>
    <Help article="clips" />
  </div>

  <details class="mgr" data-tour="tracks">
    <summary>{tl('Tracks')} · {project.tracks.length}</summary>
    <ul>
      {#each project.tracks as tr, i (i)}
        <li style:--c={color(tr)}>
          <input
            class="nm"
            aria-label={tl('Track name {n}', { n: i + 1 })}
            maxlength="24"
            value={tr.name}
            onchange={(e) => { store.renameTrack(i, e.currentTarget.value); e.currentTarget.value = project.tracks[i]?.name ?? tr.name; }}
          />
          <button aria-label={tl('Move {name} up', { name: tr.name })} disabled={i === 0} onclick={() => store.moveTrack(i, i - 1)}><Icon name="left" /></button>
          <button aria-label={tl('Move {name} down', { name: tr.name })} disabled={i === project.tracks.length - 1} onclick={() => store.moveTrack(i, i + 1)}><Icon name="right" /></button>
          <button aria-label={tl('Remove {name}', { name: tr.name })} class="danger" disabled={project.tracks.length <= 1} onclick={() => { const name = tr.name; store.removeTrack(i); notifyUndo(tl('Track “{name}” removed', { name }), store); }}><Icon name="close" /></button>
        </li>
      {/each}
    </ul>
    <div class="add">
      <select aria-label={tl('New track type')} bind:value={addKind}>
        {#each NEW_TRACKS as k}<option value={k.id}>{tl(k.label)}</option>{/each}
      </select>
      <button disabled={project.tracks.length >= MAX_TRACKS} onclick={() => store.addTrack(addKind)}>{tl('Add track')}</button>
      {#if project.tracks.length >= MAX_TRACKS}<span class="dim">{tl('Up to {n} tracks.', { n: MAX_TRACKS })}</span>
      {:else if project.tracks.length > MANY_TRACKS}<span class="dim">{tl('Many tracks: if the sound starts to crackle, Freeze the clips that are ready (Develop) or remove tracks you do not use.')}</span>{/if}
    </div>
  </details>

  {#if pages > 1}
    <div class="pager" role="tablist" aria-label={tl('Tracks')}>
      {#each Array.from({ length: pages }) as _, i}
        <button role="tab" class:sel={i === shown} aria-selected={i === shown} onclick={() => (page = i)}>
          {i * PER_PAGE + 1}–{Math.min(all.length, i * PER_PAGE + PER_PAGE)}
        </button>
      {/each}
    </div>
  {/if}

  <div class="grid" style:--n={cols.length}>
    <div class="corner"></div>
    {#each cols as c (c.id)}
      <div class="head" style:--c={color(c)}>
        <span class="name" title={nameOf(c)}>{nameOf(c)}</span>
        <button
          class="stop"
          class:stopping={isStopping(c)}
          disabled={!playing || c.tracks.every((t) => ts(t)?.clip == null)}
          aria-label={tl('Stop {name}', { name: nameOf(c) })}
          onclick={() => { for (const t of c.tracks) engine.stopTrack(t); }}
        ><Icon name="stop" /></button>
      </div>
    {/each}

    {#each project.patterns as pt, s}
      <button
        class="scene"
        class:live={sceneLive(s)}
        class:queued={sceneQueued(s)}
        aria-label={tl('Launch scene {n}: {name}', { n: s + 1, name: pt.name })}
        onclick={() => engine.launchScene(s, true)}
      >
        <span class="tri"><Icon name="play" size={12} /></span><span class="num">{s + 1}</span>
      </button>
      {#each cols as c (c.id)}
        {@const has = hasClip(project, c, s)}
        {@const f = c.tracks.length === 1 ? followOf(c.tracks[0], s) : null}
        <button
          class="slot"
          class:has
          class:playing={isPlaying(c, s)}
          class:queued={isQueued(c, s)}
          class:sel={c.tracks.includes(selTrack) && project.current === s}
          style:--c={color(c)}
          aria-label={`${nameOf(c)}, ${pt.name}: ${has ? tl('clip') : tl('empty')}`}
          onpointerdown={(e) => down(e, c, s)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={cancel}
          onpointerleave={cancel}
          oncontextmenu={(e) => { e.preventDefault(); if (onSelect) menu = { col: c.id, scene: s }; }}
          onclick={(e) => click(e, c, s)}
        >
          {#if has}
            <span class="glyph"><Icon name="play" size={14} /></span>
            {#if f}<i class="fol" aria-hidden="true"><Icon name={FOLLOW_ICON[f.action]} size={12} /></i>{/if}
            {#if isPlaying(c, s)}<i class="prog" style:width={`${progress(c, s) * 100}%`}></i>{/if}
          {:else}
            <span class="plus">+</span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>
  <p class="hint dim">{tl('Tap a clip to launch it on the beat. Hold for the menu. “+” creates a clip.')}</p>
</section>

{#if menu && menuCol}
  {@const c = menuCol}
  {@const has = hasClip(project, c, menu.scene)}
  {@const m = { track: lead(c, menu.scene), scene: menu.scene }}
  <div class="scrim" role="presentation" onclick={() => (menu = null)}></div>
  <div class="sheet" role="dialog" aria-label={tl('Clip')}>
    <header>
      <b>{nameOf(c)}</b>
      <span class="dim">· {project.patterns[m.scene].name}</span>
      <button class="close" aria-label={tl('Close')} onclick={() => (menu = null)}><Icon name="close" /></button>
    </header>
    <div class="actions">
      {#if has}
        <button onclick={menuEdit}>{tl('Edit')}</button>
        <button onclick={menuDuplicate}>{tl('Duplicate down')}</button>
        <button class="danger" onclick={menuDelete}>{tl('Delete')}</button>
      {:else}
        <button onclick={() => { store.createClips(c.tracks, m.scene); menuEdit(); }}>{tl('Create')}</button>
      {/if}
      {#if onGenerate && GEN_KINDS.includes(project.tracks[m.track].kind)}
        <button class="gen" onclick={() => { menu = null; store.selectPattern(m.scene); (onDevelop && c.tracks.some((t) => holdsNotes(project.patterns[m.scene], t)) ? onDevelop : onGenerate)(m.track); }}><Icon name="spark" /> {onDevelop && holdsNotes(project.patterns[m.scene], m.track) ? tl('Develop') : tl('Generate')}</button>
      {/if}
    </div>
    {#if has && c.tracks.length === 1}
      {@const f = followOf(m.track, m.scene)}
      <div class="follow" role="group" aria-label={tl('Follow action')}>
        <span class="lbl">{tl('Follow action: then the clip by itself plays…')}</span>
        <div class="opts">
          <button class:sel={!f} aria-pressed={!f} onclick={() => setFollow(m.track, m.scene, null)}>{tl('Loop')}</button>
          {#each FOLLOW_ACTIONS as a}
            <button class:sel={f?.action === a} aria-pressed={f?.action === a} onclick={() => setFollow(m.track, m.scene, { action: a })}><Icon name={FOLLOW_ICON[a]} /> {tl(FOLLOW_LABEL[a])}</button>
          {/each}
        </div>
        {#if f}
          <div class="opts" role="group" aria-label={tl('After')}>
            <span class="lbl2">{tl('After')}</span>
            {#each FOLLOW_BARS as b}
              <button class:sel={f.bars === b} aria-pressed={f.bars === b} onclick={() => setFollow(m.track, m.scene, { bars: b })}>{b}</button>
            {/each}
            <span class="lbl2">{tl('bars')}</span>
          </div>
          <Slider label={tl('Chance')} value={f.chance} reset={1} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setFollow(m.track, m.scene, { chance: v })} />
        {/if}
      </div>
    {/if}
    <div class="colors" role="group" aria-label={tl('Track colour')}>
      {#each Array.from({ length: CLIP_COLORS }) as _, n}
        <button
          class="swatch"
          class:sel={c.color === n}
          style:background={`var(--clip-${n})`}
          aria-label={tl('Colour {n}', { n: n + 1 })}
          aria-pressed={c.color === n}
          onclick={() => store.setTrackColors(c.tracks, n)}
        ></button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .page { display: flex; flex-direction: column; gap: 6px; }
  .bar { display: flex; gap: 6px; align-items: center; }
  .quant { display: flex; align-items: center; gap: 8px; flex: 1; font-size: var(--fs-body); color: var(--text-2); }
  .quant select { flex: 1; min-height: var(--ctl); font-size: var(--fs-body); }
  .stopall { min-height: var(--ctl); min-width: 76px; }
  .fold { min-height: var(--ctl); white-space: nowrap; }
  .gen { color: var(--accent); border-color: var(--accent); white-space: nowrap; font-weight: 600; }
  .pager { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2px; }
  .pager button { min-height: var(--ctl); }
  .pager .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }

  .grid {
    display: grid;
    grid-template-columns: max(calc(var(--ctl) + 4px), 40px) repeat(var(--n), minmax(0, 1fr));
    gap: 2px;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    padding: 2px;
  }
  .head { display: flex; flex-direction: column; gap: 2px; min-width: 0; border-top: 4px solid var(--c); background: var(--surface-2); }
  .head:has(+ .scene) { border-top-right-radius: max(0px, calc(var(--r-panel) - 3px)); }
  .name { font-size: var(--fs-label); line-height: 20px; height: 20px; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
  .stop { min-height: var(--ctl); padding: 0; font-size: var(--fs-body); }
  .stop.stopping { outline: 2px solid var(--accent); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  .stop:disabled { opacity: .35; }

  .scene { min-height: 52px; padding: 0; display: flex; align-items: center; justify-content: center; gap: 3px; min-width: 0; }
  .scene .tri { font-size: var(--fs-label); color: var(--text-2); }
  .scene .num { font-size: var(--fs-body); font-weight: 600; }
  .scene.live { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .scene.live .tri { color: var(--on-selected); }
  .scene.queued { outline: 2px solid var(--accent); outline-offset: -2px; animation: blink .5s steps(2) infinite; }

  .slot {
    position: relative; min-width: 0; min-height: 52px; padding: 0; overflow: hidden;
    background: var(--surface-2); border-radius: var(--r-cell);
    touch-action: manipulation; -webkit-touch-callout: none; user-select: none;
  }
  .slot.has { background: color-mix(in srgb, var(--c) 45%, var(--surface-2)); border-color: transparent; color: var(--text-1); }
  .slot.playing { background: var(--c); color: var(--on-track); }
  .slot.sel { box-shadow: inset 0 0 0 2px var(--text-1); }
  .slot.queued { outline: 2px solid var(--accent); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  .glyph { font-size: var(--fs-body); }
  .fol { position: absolute; right: 4px; top: 2px; font-style: normal; font-size: var(--fs-label); font-weight: 700; opacity: .8; pointer-events: none; }
  .follow { display: flex; flex-direction: column; gap: 6px; }
  .follow .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .follow .opts { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .follow .opts button { min-height: var(--ctl); padding: 0 8px; font-size: var(--fs-body); }
  .follow .opts button.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .follow .lbl2 { font-size: var(--fs-body); color: var(--text-2); }
  .plus { font-size: var(--fs-display); color: var(--text-2); }
  .prog { position: absolute; left: 0; bottom: 0; height: 5px; background: var(--text-1); opacity: .55; pointer-events: none; }
  .hint { margin: 2px 4px 0; font-size: var(--fs-label); }
  .dim { color: var(--text-2); }
  @keyframes blink { 50% { outline-color: transparent; } }
  @media (prefers-reduced-motion: reduce) { .slot.queued, .scene.queued, .stop.stopping { animation: none; } }

  .scrim { position: fixed; inset: 0; background: var(--scrim); z-index: 30; }
  .sheet {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 31; max-width: 480px; margin: 0 auto;
    background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel) var(--r-panel) 0 0;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 8px;
  }
  header { display: flex; align-items: center; gap: 6px; font-size: var(--fs-body); }
  header .close { margin-left: auto; min-width: var(--ctl); min-height: var(--ctl); }
  .actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
  .actions button { min-height: var(--ctl); }
  .colors { display: flex; flex-wrap: wrap; gap: 4px; }
  .swatch { width: var(--ctl); height: var(--ctl); min-width: var(--ctl); padding: 0; border-radius: var(--r-ctl); border: 2px solid var(--border); }
  .swatch.sel { border-color: var(--text-1); box-shadow: inset 0 0 0 2px var(--surface-0); }
  .mgr { margin: 4px 0 8px; font-size: var(--fs-label); }
  .mgr summary { cursor: pointer; padding: 6px 2px; }
  .mgr ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .mgr li { display: flex; gap: 6px; align-items: center; border-left: 4px solid var(--c); padding-left: 6px; }
  .mgr .nm { flex: 1; min-width: 0; min-height: var(--ctl, 36px); }
  .mgr button { min-width: 36px; min-height: var(--ctl, 36px); }
  .mgr .add { display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
</style>
