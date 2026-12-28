<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { micSays } from '../engine/mic';
  import type { Link } from '../live/link';
  import type { Project } from '../model';
  import { placeIn, sectionsOf } from '../visual/board/data';
  import { buildUp, changePart, changeScene, denserRow, sparserRow, type Change, type No } from '../live/change';
  import { mulberry32 } from '../lab/generate';
  import type { Store } from '../store/store';
  import Toast from './Toast.svelte';
  import { notify, notifyUndo } from './toast.svelte';
  import { sessionOr, TapClock } from '../visual/clock';
  import { BANDS, canShare, inputs, openComputer, openInput, SHARE_SAYS, ShareError, type Listening } from '../visual/input';
  import { PALETTES } from '../visual/shaders';
  import { ALL_SCENES, grooveSound, loadLook, LOOK_KEY, outsideSound, type GrooveStage, type Look } from '../visual/sources';
  import BoardControls, { type Command } from './BoardControls.svelte';
  import Slider from './Slider.svelte';
  import VisualCanvas from './VisualCanvas.svelte';

  interface Props {
    engine: Engine;
    store: Store;
    stage: GrooveStage;
    link: Link;
    /** changes when Link does */
    linkState: number;
    project: Project;
    pos: PlayPosition;
    playing: boolean;
    onPlayFrom: (bar: number) => void;
    onToggle: () => void;
    /** sound from outside is being listened to: the screen should stay on */
    onListening: (on: boolean) => void;
    /** a computer can put the picture in a window of its own */
    secondScreen?: boolean;
  }
  let { engine, store, stage, link, linkState, project, pos, playing, onPlayFrom, onToggle, onListening, secondScreen = false }: Props = $props();

  let look = $state<Look>(loadLook());
  const save = () => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch { /* ignore */ } };

  let stageEl: HTMLElement | undefined = $state();
  let mode = $state<'webgl' | '2d'>('2d');
  let full = $state(false);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scale = $state(1);
  const board = $derived(look.scene === 'board');

  // --- where the sound comes from ---
  let outside = $state.raw<Listening | null>(null);
  let problem = $state('');
  let opening = $state(false);
  let devices = $state<{ id: string; label: string }[]>([]);
  let gone = false;
  const tapped = new TapClock(performance.now());
  let taps = $state(0);
  const words = () => ({ bar: tl('Bar').toUpperCase(), next: '→', silence: tl('Silence') });
  const groove = $derived(grooveSound(stage, words));
  const sound = $derived.by(() => {
    const src = outside;
    if (!src) return groove;
    return outsideSound(src, {
      beats: sessionOr(link, tapped),
      title: () => (src.kind === 'computer' ? tl(src.label) : src.label),
      words: () => ({ bar: tl('Bar').toUpperCase(), from: link.bpm !== null ? 'Ableton Link' : tl('Tap'), names: BANDS.map((b) => tl(b.name)) }),
    });
  });
  const linked = $derived.by(() => { void linkState; void project.bpm; return link.bpm !== null; });
  const tempo = $derived.by(() => { void linkState; void project.bpm; void taps; return Math.round(link.bpm ?? tapped.bpm); });

  async function listenTo(open: () => Promise<Listening>) {
    if (opening) return;
    opening = true;
    problem = '';
    try {
      const next = await open();
      if (gone) { next.close(); return; }
      outside?.close();
      outside = next;
      next.onEnded = () => { if (outside === next) useGroove(); };
      onListening(true);
      if (next.kind === 'input') devices = await inputs();
    } catch (e) {
      problem = tl(e instanceof ShareError ? SHARE_SAYS[e.problem] : micSays(e));
    } finally {
      opening = false;
    }
  }
  function useGroove() {
    problem = '';
    if (!outside) return;
    outside.close();
    outside = null;
    onListening(false);
  }
  const tap = () => { tapped.tap(performance.now()); taps++; };
  onDestroy(() => {
    gone = true;
    if (outside) { outside.close(); onListening(false); }
  });
  /** a window with the picture alone, which keeps following this one */
  const openShow = () => void window.open(`${location.pathname}${location.search}#/show`, 'groove-show', 'popup,width=1280,height=720');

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
  $effect(() => { if (!board || outside) letGo(); });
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
    if (pressing || stageEl?.querySelector(':focus-visible')) { timer = setTimeout(sleep, 2000); return; }
    awake = false;
  }
  onDestroy(() => clearTimeout(timer));
  const shown = $derived(awake || (!playing && !outside));
  let stageW = $state(0);
  let stageH = $state(0);

  onMount(() => {
    wake();
    const fs = () => (full = document.fullscreenElement === stageEl);
    document.addEventListener('fullscreenchange', fs);
    return () => document.removeEventListener('fullscreenchange', fs);
  });

  /** An iPhone gives no element the whole screen: there the picture is laid over the page. */
  async function toggleFull() {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    if (full) { full = false; return; }
    try {
      if (!stageEl?.requestFullscreen) throw new Error('none');
      await stageEl.requestFullscreen();
    } catch { full = true; }
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && full && !document.fullscreenElement) full = false; }} />

<section class="visuals" data-tour="visuals">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" class:full class:board class:asleep={!shown} bind:this={stageEl} bind:clientWidth={stageW} bind:clientHeight={stageH}
    onpointermove={wake} onpointerdowncapture={touched} onclickcapture={unseen} onkeydown={wake} onfocusin={wake}>
    <VisualCanvas {sound} {look} onMode={(m) => (mode = m)} onScale={(x) => (scale = x)} />
    {#if !playing && !board && !outside}<p class="idle">{tl('Press play: the picture follows the sound.')}</p>{/if}
    {#if board && !outside && stageW}
      <BoardControls {engine} {sections} now={at} {playing} width={stageW} height={stageH} {shown} {held}
        onHeld={(any) => (pressing = any)} onGo={go} onHoldPart={holdPart} {onToggle} onCommand={command} />
      <button class="fs dice" class:gone={!shown} onclick={another} aria-label={tl('Another layout')}><Icon name="dice" size={18} /></button>
    {/if}
    {#if full}<Toast />{/if}
    {#if outside && !linked}<button class="tap over" class:gone={!shown} onpointerdown={tap} onclick={(e) => { if (e.detail === 0) tap(); }}>{tl('Tap')}</button>{/if}
    <button class="fs" class:gone={!shown} onclick={() => void toggleFull()} aria-label={full ? tl('Exit full screen') : tl('Full screen')}><Icon name={full ? 'close' : 'fullscreen'} size={18} /></button>
  </div>

  <div class="panel">
    <div class="chips" role="group" aria-label={tl('Sound source')}>
      <button class:sel={!outside} aria-pressed={!outside} onclick={useGroove}>Groove</button>
      {#if canShare()}<button class:sel={outside?.kind === 'computer'} aria-pressed={outside?.kind === 'computer'} disabled={opening} onclick={() => void listenTo(openComputer)}>{tl('Computer sound')}</button>{/if}
      <button class:sel={outside?.kind === 'input'} aria-pressed={outside?.kind === 'input'} disabled={opening} onclick={() => { if (outside?.kind !== 'input') void listenTo(() => openInput()); }}>{tl('Audio input')}</button>
    </div>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#if outside}
      <div class="from">
        {#if outside.kind === 'input' && devices.length > 1}
          <select aria-label={tl('Input')} value={outside.deviceId} onchange={(e) => { const id = e.currentTarget.value; void listenTo(() => openInput(id)); }}>
            {#each devices as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
          </select>
        {/if}
        {#if linked}
          <span class="hint">{tl('Tempo and bars from Ableton Link: {bpm} BPM.', { bpm: tempo })}</span>
        {:else}
          <button class="tap" onpointerdown={tap} onclick={(e) => { if (e.detail === 0) tap(); }}>{tl('Tap')}</button>
          <span class="hint">{tl('{bpm} BPM. Tap the beat, the first tap on the 1 of a bar.', { bpm: tempo })}</span>
        {/if}
      </div>
      <p class="hint">{tl('The sound stays in this browser: it is only drawn, never sent or recorded.')}</p>
    {/if}
    <div class="chips" role="group" aria-label={tl('Scene')}>
      {#each ALL_SCENES as s}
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
    <p class="hint">{board && outside ? tl('A ring for each part of the sound, lows inside; the strip below is how loud the last 32 bars were.') : board ? tl('It draws your track: a note lights up in its track’s colour. Press a part to go to it on the next bar.') : mode === 'webgl' ? tl('Rendering with WebGL') : tl('Simple mode (no WebGL on this device)')}{scale < 1 ? ` · ${tl('resolution lowered to keep it smooth')}` : ''}</p>
    {#if secondScreen}<button class="second" onclick={openShow}><Icon name="fullscreen" size={16} /> {tl('Second screen')}</button>{/if}
    <Help text={tl('Flashes are kept slow and soft on purpose. Pausing the tab pauses the picture.')} />
  </div>
</section>

<style>
  /* not .page: the desktop lays that one out as the grid of Perform */
  .visuals { display: flex; flex-direction: column; gap: 6px; min-height: 0; flex: 1; }
  .stage { position: relative; height: clamp(260px, 56vh, 640px); flex: 1 1 auto; min-height: 240px; background: #040408; border-radius: var(--r-panel); overflow: hidden; }
  /* upright on a phone the picture comes first: the rest is under it, a swipe away */
  @media (max-width: 700px) and (orientation: portrait) { .stage { flex-shrink: 0; height: clamp(320px, 58dvh, 520px); } }
  /* laid over the page on an iPhone: clear of the notch and the home bar, black behind them */
  .stage.full { position: fixed; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); z-index: 70; border: 0; border-radius: 0; height: auto; box-shadow: 0 0 0 120px #050505; }
  .stage.board { background: #060607; }
  .stage.asleep.full { cursor: none; }
  .idle { position: absolute; left: 0; right: 0; bottom: 12px; margin: 0; text-align: center; font-size: var(--fs-body); color: #fff; opacity: .7; pointer-events: none; }
  .gone { opacity: 0; pointer-events: none; }
  .fs { transition: opacity .3s; position: absolute; top: 8px; right: 8px; background: rgba(0, 0, 0, .45); color: #fff; }
  .dice { right: 56px; }
  /* the page's own message is behind the full screen */
  .stage.full :global(.toasts) { position: absolute; top: 60px; bottom: auto; }
  @media (max-height: 500px) { .stage.full :global(.toasts) { top: 8px; justify-content: flex-start; } }
  .panel { background: var(--surface-1); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { flex-wrap: wrap; gap: 6px; }
  .chips button { flex: 1; }
  /* on a narrow phone a long word takes the width it needs */
  @media (max-width: 379px) { .chips button { flex: 1 1 auto; } }
  .from { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); }
  .from select { flex: 1; min-width: 160px; }
  .from .hint { flex: 1; min-width: 180px; margin: 0; }
  .tap { min-width: 96px; touch-action: manipulation; }
  .tap.over { position: absolute; right: 8px; bottom: 8px; min-height: 56px; background: rgba(0, 0, 0, .55); color: #fff; transition: opacity .3s; }
  .problem { margin: 0; padding: var(--s-2) var(--s-3); border-left: 3px solid var(--danger); font-size: var(--fs-body); }
  .second { align-self: start; }
</style>
