<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine, PlayPosition } from '../engine/engine';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { Board } from '../visual/board/board';
  import { placeIn, sectionsOf } from '../visual/board/data';
  import { buildUp, changePart, changeScene, denserRow, sparserRow, type Change, type No } from '../live/change';
  import { mulberry32 } from '../lab/generate';
  import BoardControls, { type Command } from './BoardControls.svelte';
  import Toast from './Toast.svelte';
  import { notify, notifyUndo } from './toast.svelte';
  import { Lumen } from '../visual/lumen';
  import { PALETTES, SCENES, type SceneId } from '../visual/shaders';
  import { DEFAULT_MAP, type SignalTracker } from '../visual/signal';
  import Slider from './Slider.svelte';

  interface Props {
    engine: Engine;
    store: Store;
    tracker: SignalTracker;
    project: Project;
    pos: PlayPosition;
    playing: boolean;
    /** the Board wants to know every hit while it is on screen */
    onHits: (fn: ((track: number, vel: number) => void) | null) => void;
    onPlayFrom: (bar: number) => void;
    onToggle: () => void;
  }
  let { engine, store, tracker, project, pos, playing, onHits, onPlayFrom, onToggle }: Props = $props();

  const KEY = 'groove.visual';
  type AnyScene = SceneId | 'board';
  const ALL: { id: AnyScene; label: string }[] = [{ id: 'board', label: 'Board' }, ...SCENES];
  interface Look { scene: AnyScene; palette: number; intensity: number; /** the Board's layout, 0 = the usual */ seed: number; camera: boolean }
  const FIRST: Look = { scene: 'board', palette: 0, intensity: 1, seed: 0, camera: true };
  function load(): Look {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (ALL.some((s) => s.id === v.scene) && Number.isFinite(v.palette) && Number.isFinite(v.intensity)) return { ...FIRST, ...v };
    } catch { /* storage blocked or bad JSON */ }
    return FIRST;
  }
  let look = $state<Look>(load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ } };

  let stage: HTMLElement | undefined = $state();
  let mode = $state<'webgl' | '2d'>('2d');
  let full = $state(false);
  let scale = $state(1);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastFrame = 0;
  const board = $derived(look.scene === 'board');

  function lumen(canvas: HTMLCanvasElement) {
    const l = new Lumen(canvas, {
      signal: () => {
        const now = performance.now();
        const dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
        lastFrame = now;
        const sig = tracker.update(dt, engine.bins(), engine.master().level);
        scale = l.scale;
        return sig;
      },
      map: () => DEFAULT_MAP,
      scene: () => (look.scene === 'board' ? 'kaleido' : look.scene),
      palette: () => look.palette,
      // reduced motion keeps the colours and the shape but takes the pulsing out
      intensity: () => (reduced ? 0.15 : look.intensity),
      bpm: () => project.bpm,
    });
    mode = l.mode;
    l.start();
    return { destroy: () => l.destroy() };
  }

  // --- the Board ---
  const ahead = () => ({ jump: engine.stage.jump, hold: engine.stage.hold });
  function drawBoard(canvas: HTMLCanvasElement) {
    const b = new Board(canvas, {
      view: () => ({ project: store.get(), pos, playing, ahead: ahead(), queued: playing ? engine.queuedPattern : null }),
      signal: (dt) => { scale = b.scale; return tracker.update(dt, engine.bins(), engine.master().level); },
      scope: () => engine.scope(),
      intensity: () => look.intensity,
      words: () => ({ bar: tl('Bar').toUpperCase(), next: '→', silence: tl('Silence') }),
      foot: (v) => [`${v.project.bpm} BPM`, v.playing ? `${Math.floor(v.pos.g / 16) + 1}.${Math.floor(v.pos.step / 4) + 1}` : ''],
      seed: () => look.seed,
      camera: () => look.camera,
      still: reduced,
    });
    onHits((t, v) => b.hit(t, v));
    b.start();
    return { destroy: () => { onHits(null); b.destroy(); } };
  }
  const sections = $derived(sectionsOf(project, tl('Silence')));
  const at = $derived(placeIn(sections, pos.g < 0 ? { ...pos, bar: Math.max(0, pos.bar), pattern: project.current } : pos).i);
  // the engine lets go of a part by itself (Stop, another song): looked up again on every step
  let asked = $state(0);
  const held = $derived(asked >= 0 && pos.g >= 0 && !!engine.stage.hold);
  function go(i: number) {
    const s = sections.items[i];
    if (!s) return;
    if (!sections.song) { engine.launchScene(s.scene, true); return; }
    if (!playing) { onPlayFrom(s.start); return; }
    // the same part again takes it back
    engine.stage.jump = engine.stage.jump?.start === s.start ? null : { start: s.start, bars: s.bars };
  }
  function holdPart() {
    const s = sections.items[at];
    engine.stage.hold = engine.stage.hold || !s ? null : { start: s.start, bars: s.bars };
    asked++;
  }
  /** Rewrites the part that plays, and no other. */
  function command(c: Command) {
    const s = sections.items[at];
    if (!s) return;
    const p = store.get();
    const rng = mulberry32(Math.floor(Math.random() * 2 ** 31));
    const op: Parameters<typeof changePart>[2] = c === 'denser' ? (row, n, kind) => denserRow(row, n, kind, rng) : sparserRow;
    const next: Change | No = c === 'build' ? buildUp(p, at, tl('Build-up')) : sections.song ? changePart(p, at, op, s.name) : changeScene(p, s.scene, op);
    if (next === 'scene') { notify(tl('All 16 scenes are taken: clear one, and this part can have clips of its own.')); return; }
    if (next === 'same') { notify(c === 'denser' ? tl('Nothing more fits into this part.') : c === 'sparser' ? tl('Nothing more can go from this part.') : tl('This part already builds up.')); return; }
    if (!store.applyChange(next, c !== 'denser')) return;
    notifyUndo(c === 'denser' ? tl('{name}: denser', { name: s.name }) : c === 'sparser' ? tl('{name}: sparser', { name: s.name }) : tl('{name}: builds up at the end', { name: s.name }), store);
  }
  function another() { look.seed = 1 + Math.floor(Math.random() * 999_999); save(); }

  // nobody presses any more: the song goes on by itself, as the button that would let it go is no longer on screen
  const letGo = () => engine.stage.clear();
  $effect(() => { if (!board) letGo(); });
  onDestroy(letGo);

  // the buttons and the pointer go away when nobody moves: what is left is for the audience
  let awake = $state(true);
  let pressing = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    awake = true;
    clearTimeout(timer);
    timer = setTimeout(sleep, 2000);
  }
  /** the touch that brings the buttons back presses none of them: nobody saw what was under the finger */
  let blind = false;
  function touched() { blind = !shown; wake(); }
  function unseen(e: MouseEvent) { if (blind) { blind = false; e.stopPropagation(); e.preventDefault(); } }
  function sleep() {
    if (pressing || stage?.querySelector(':focus-visible')) { timer = setTimeout(sleep, 2000); return; }
    awake = false;
  }
  onDestroy(() => clearTimeout(timer));
  const shown = $derived(awake || !playing);
  let stageW = $state(0);
  let stageH = $state(0);

  onMount(() => {
    wake();
    const fs = () => (full = document.fullscreenElement === stage);
    document.addEventListener('fullscreenchange', fs);
    return () => document.removeEventListener('fullscreenchange', fs);
  });

  /** An iPhone gives no element the whole screen: there the picture is laid over the page. */
  async function toggleFull() {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    if (full) { full = false; return; }
    try {
      if (!stage?.requestFullscreen) throw new Error('none');
      await stage.requestFullscreen();
    } catch { full = true; }
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && full && !document.fullscreenElement) full = false; }} />

<section class="visuals" data-tour="visuals">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" class:full class:board class:asleep={!shown} bind:this={stage} bind:clientWidth={stageW} bind:clientHeight={stageH}
    onpointermove={wake} onpointerdowncapture={touched} onclickcapture={unseen} onkeydown={wake} onfocusin={wake}>
    <!-- a canvas keeps the kind of drawing it began with, so the Board has one of its own -->
    {#if board}<canvas use:drawBoard data-scene="board" aria-hidden="true"></canvas>
    {:else}<canvas use:lumen data-scene={look.scene} aria-hidden="true"></canvas>{/if}
    {#if !playing && !board}<p class="idle">{tl('Press play: the picture follows the sound.')}</p>{/if}
    {#if board && stageW}
      <BoardControls {engine} {sections} now={at} {playing} width={stageW} height={stageH} {shown} {held}
        onHeld={(any) => (pressing = any)} onGo={go} onHoldPart={holdPart} {onToggle} onCommand={command} />
      <button class="fs dice" class:gone={!shown} onclick={another} aria-label={tl('Another layout')}><Icon name="dice" size={18} /></button>
    {/if}
    {#if full}<Toast />{/if}
    <button class="fs" class:gone={!shown} onclick={() => void toggleFull()} aria-label={full ? tl('Exit full screen') : tl('Full screen')}><Icon name={full ? 'close' : 'fullscreen'} size={18} /></button>
  </div>

  <div class="panel">
    <div class="chips" role="group" aria-label={tl('Scene')}>
      {#each ALL as s}
        <button class:sel={look.scene === s.id} aria-pressed={look.scene === s.id} onclick={() => { look.scene = s.id; save(); }}>{tl(s.label)}</button>
      {/each}
    </div>
    {#if !board}
    <div class="chips" role="group" aria-label={tl('Palette')}>
      {#each PALETTES as p, i}
        <button class:sel={look.palette === i} aria-pressed={look.palette === i} onclick={() => { look.palette = i; save(); }}>{tl(p)}</button>
      {/each}
    </div>
    {:else}
    <div class="chips" role="group" aria-label={tl('Layout')}>
      <button class:sel={!look.seed} aria-pressed={!look.seed} onclick={() => { look.seed = 0; save(); }}>{tl('Usual layout')}</button>
      <button class:sel={!!look.seed} onclick={another}>{tl('Another layout')}</button>
      {#if !reduced}<button class:sel={look.camera} aria-pressed={look.camera} onclick={() => { look.camera = !look.camera; save(); }}>{tl('Moving camera')}</button>{/if}
    </div>
    {/if}
    <Slider label={tl('Intensity')} value={look.intensity} reset={1} min={0} max={1.5} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => { look.intensity = v; save(); }} />
    <p class="hint">{board ? tl('It draws your track: what plays now is red. Press a part to go to it on the next bar.') : mode === 'webgl' ? tl('Rendering with WebGL') : tl('Simple mode (no WebGL on this device)')}{scale < 1 ? ` · ${tl('resolution lowered to keep it smooth')}` : ''}</p>
    <Help text={tl('Flashes are kept slow and soft on purpose. Pausing the tab pauses the picture.')} />
  </div>
</section>

<style>
  /* not .page: the desktop lays that one out as the grid of Perform */
  .visuals { display: flex; flex-direction: column; gap: 6px; min-height: 0; flex: 1; }
  .stage { position: relative; height: clamp(260px, 56vh, 640px); flex: 1 1 auto; min-height: 240px; background: #040408; border: 1px solid var(--border); border-radius: var(--r-panel); overflow: hidden; }
  /* laid over the page on an iPhone: clear of the notch and the home bar, black behind them */
  .stage.full { position: fixed; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); z-index: 70; border: 0; border-radius: 0; height: auto; box-shadow: 0 0 0 120px #050505; }
  .stage.board { background: #050505; }
  .stage.asleep.full { cursor: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .idle { position: absolute; left: 0; right: 0; bottom: 12px; margin: 0; text-align: center; font-size: var(--fs-body); color: #fff; opacity: .7; pointer-events: none; }
  .gone { opacity: 0; pointer-events: none; }
  .fs { transition: opacity .3s; position: absolute; top: 8px; right: 8px; background: rgba(0, 0, 0, .45); border-color: rgba(255, 255, 255, .25); color: #fff; }
  .dice { right: 56px; }
  /* the page's own message is behind the full screen */
  .stage.full :global(.toasts) { position: absolute; top: 60px; bottom: auto; }
  @media (max-height: 500px) { .stage.full :global(.toasts) { top: 8px; justify-content: flex-start; } }
  .panel { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { flex: 1; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
</style>
