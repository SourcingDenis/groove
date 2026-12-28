<script lang="ts">
  import Icon from './Icon.svelte';
  import Logo from './Logo.svelte';
  import { tl } from '../i18n.svelte';
  import RecordMenu from './RecordMenu.svelte';
  import type { Key, ScaleId } from '../model';
  import { pitchClassName, SCALES } from '../notes';
  import type { Snippet } from 'svelte';
  import { longhold } from './longhold';

  interface Props {
    /** extra controls at the start of the right-hand group (the sketch timer) */
    extra?: Snippet;
    projectName: string;
    playing: boolean;
    /** steps since Play, -1 when stopped */
    g: number;
    bpm: number;
    swing: number;
    musicKey: Key;
    loopOn: boolean;
    metro: boolean;
    /** letters of the computer keyboard play notes; left out where there is no keyboard to speak of */
    noteKeys?: boolean;
    onNoteKeys?: () => void;
    onKeys?: () => void;
    canUndo: boolean;
    canRedo: boolean;
    /** notes being recorded into the pattern */
    recNotes: boolean;
    /** the count-in's beat, null when not counting */
    count: number | null;
    /** a live set being recorded to a file */
    recSet: boolean;
    /** seconds since the first of the recordings started */
    recElapsed: number;
    busy: boolean;
    renderHint: string;
    stemsHint: string;
    onProject: () => void;
    onToggle: () => void;
    onLoop: () => void;
    onMetro: () => void;
    onBpm: (bpm: number) => void;
    onSwing: (v: number) => void;
    onKey: (k: Key) => void;
    onRecNotes: () => void;
    canCapture: boolean;
    onCapture: () => void;
    onRecSet: () => void;
    onRender: () => void;
    onStems: () => void;
    onLive: () => void;
    onUndo: () => void;
    onRedo: () => void;
    /** Undo is held, and let go */
    onHold: () => void;
    onLetGo: () => void;
    onHistory: () => void;
    onSettings: () => void;
    /** phone: play, tempo and record live in the bottom dock, so the bar keeps the project, counter and a fold-out */
    docked?: boolean;
  }
  let p: Props = $props();

  // bar.beat: 16 steps to a bar, 4 to a beat
  const counter = $derived(p.g < 0 ? '1.1' : `${Math.floor(p.g / 16) + 1}.${Math.floor((p.g % 16) / 4) + 1}`);
  const recording = $derived(p.recNotes || p.recSet);
  const clock = $derived(`${Math.floor(p.recElapsed / 60)}:${String(Math.floor(p.recElapsed % 60)).padStart(2, '0')}`);

  let editing = $state(false);
  // a type=number input binds as a number once it holds a valid value, so accept both
  let draft = $state<string | number>('');
  let input: HTMLInputElement | undefined = $state();
  function startEdit() {
    draft = String(p.bpm);
    editing = true;
    queueMicrotask(() => { input?.focus(); input?.select(); });
  }
  function commit() {
    if (!editing) return;
    editing = false;
    const n = parseFloat(String(draft).replace(',', '.'));
    if (Number.isFinite(n)) p.onBpm(n);
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') editing = false;
  }
  // tap tempo: average of the last few taps, reset after a 2 s pause
  let taps: number[] = [];
  function tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    taps = taps.slice(-5);
    if (taps.length >= 2) p.onBpm(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
  }

  // on a phone the bar is one row; the rest of the controls fold out under ⋯
  let more = $state(false);
</script>

<header class="bar" class:open={more} class:docked={p.docked} data-tour={p.docked ? undefined : 'transport'}>
  <div class="left">
    <a class="brand" href="#/" aria-label={tl('Groove: what it is and how it works')} title={tl('What it is and how it works')}><Logo size={26} at={p.playing ? p.g : -1} /><span class="bt">Groove</span></a>
    <button class="proj" data-tour="project" onclick={p.onProject} aria-haspopup="dialog" aria-label={tl('Project menu: {name}', { name: p.projectName })}>
      <span class="pn">{p.projectName}</span><Icon name="caret-down" />
    </button>
    <i class="brk" aria-hidden="true"></i>
  </div>

  <div class="mid">
    {#if !p.docked}
    <button class="play" class:on={p.playing} onclick={p.onToggle} aria-label={p.playing ? tl('Stop') : tl('Play')}>{#if p.playing}<Icon name="stop" size={20} />{:else}<Icon name="play" size={20} />{/if}</button>
    {/if}
    {#if p.count !== null}<span class="count in" role="timer" aria-label={tl('Count-in {n}', { n: p.count })}>{p.count}</span>{:else}<span class="count" role="timer" aria-label={tl('Bar and beat')}>{counter}</span>{/if}
    <button class="tg x" class:on={p.loopOn} aria-pressed={p.loopOn} onclick={p.onLoop} aria-label={tl('Loop')} title={tl('Loop')}><Icon name="loop" size={18} /></button>
    <button class="tg x" class:on={p.metro} aria-pressed={p.metro} onclick={p.onMetro} aria-label={tl('Metronome')} title={tl('Metronome')}><Icon name="metronome" size={18} /></button>
    {#if p.onNoteKeys}<button class="tg x" class:on={p.noteKeys} aria-pressed={p.noteKeys} onclick={p.onNoteKeys} aria-label={tl('Letters play notes')} title={tl('Letters play notes (M). Off, they are commands: S solo, O metronome.')}><Icon name="keys" size={18} /></button>{/if}
    {#if !p.docked}
    <div class="bpm">
      <button class="x" onclick={() => p.onBpm(p.bpm - 1)} aria-label={tl('Slower')}>−</button>
      {#if editing}
        <input bind:this={input} bind:value={draft} class="bpm-in" type="number" inputmode="decimal" min="30" max="300" aria-label="BPM" onblur={commit} onkeydown={keydown} />
      {:else}
        <button class="bpm-num" onclick={startEdit} aria-label={tl('BPM {bpm}, tap to type', { bpm: p.bpm })}>{p.bpm}</button>
      {/if}
      <button class="x" onclick={() => p.onBpm(p.bpm + 1)} aria-label={tl('Faster')}>+</button>
    </div>
    {/if}
    <button class="x" onclick={tap}>{tl('Tap')}</button>
    <label class="swing x"><span>{tl('Swing')}</span>
      <input type="range" min="0" max="0.6" step="0.01" value={p.swing} data-reset="0" oninput={(e) => p.onSwing(+e.currentTarget.value)} aria-valuetext={`${Math.round(p.swing * 100)}%`} />
    </label>
    <div class="key x" role="group" aria-label={tl('Key')}>
      <select aria-label={tl('Root')} value={p.musicKey.root} onchange={(e) => p.onKey({ ...p.musicKey, root: +e.currentTarget.value })}>
        {#each Array.from({ length: 12 }, (_, i) => i) as pc}<option value={pc}>{pitchClassName(pc)}</option>{/each}
      </select>
      <select aria-label={tl('Scale')} value={p.musicKey.scale} onchange={(e) => p.onKey({ ...p.musicKey, scale: e.currentTarget.value as ScaleId })}>
        {#each Object.entries(SCALES) as [id, sc]}<option value={id}>{tl(sc.label)}</option>{/each}
      </select>
    </div>
  </div>

  <div class="right">
    {#if recording}
      <span class="live" role="status" aria-label={tl('Recording {time}', { time: clock })}><i aria-hidden="true"></i>{clock}</span>
    {/if}
    {#if p.extra && !p.docked}{@render p.extra()}{/if}
    {#if !p.docked}
      <RecordMenu recNotes={p.recNotes} recSet={p.recSet} busy={p.busy} renderHint={p.renderHint} onRecNotes={p.onRecNotes} canCapture={p.canCapture} onCapture={p.onCapture} onRecSet={p.onRecSet} onRender={p.onRender} stemsHint={p.stemsHint} onStems={p.onStems} onLive={p.onLive} />
    {/if}
    <button onclick={p.onUndo} use:longhold={{ start: p.onHold, end: p.onLetGo }} disabled={!p.canUndo} aria-label={tl('Undo')} title={tl('Undo. Hold to hear the beat without the last change')}><Icon name="undo" size={18} /></button>
    <button class="x" onclick={p.onRedo} disabled={!p.canRedo} aria-label={tl('Redo')}><Icon name="redo" size={18} /></button>
    <button class="x" onclick={p.onHistory} aria-haspopup="dialog" aria-label={tl('History')} title={tl('History')}><Icon name="history" size={18} /></button>
    {#if p.onKeys}<button class="x" onclick={p.onKeys} aria-haspopup="dialog" aria-label={tl('Keyboard shortcuts')} title={tl('Keyboard shortcuts (Shift + ?)')}><Icon name="help" size={18} /></button>{/if}
    <button class="x" data-tour="settings" onclick={p.onSettings} aria-haspopup="dialog" aria-label={tl('Settings')}><Icon name="settings" size={18} /></button>
    <button class="more" class:on={more} data-tour-alt="settings" aria-expanded={more} aria-label={tl('More controls')} onclick={() => (more = !more)}>⋯</button>
  </div>
</header>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; position: sticky; top: 0; z-index: 8; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 6px; }
  .left, .mid, .right { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .left { flex: 0 1 auto; }
  .mid { flex: 1 1 auto; flex-wrap: wrap; justify-content: center; }
  .right { flex: 0 0 auto; margin-left: auto; }
  .brand { text-decoration: none; cursor: pointer; border-radius: 8px; display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: var(--fs-value); letter-spacing: .04em; color: var(--accent); padding: 0 4px; }
  .brand :global(.logo) { border-radius: 6px; }
  .brand:hover { filter: brightness(1.15); }
  .brand:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .proj { max-width: 180px; display: inline-flex; gap: 6px; align-items: center; }
  .pn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .play { width: 56px; font-size: var(--fs-display); }
  .play.on { background: var(--on); color: var(--on-text); }
  .count { min-width: 3.4em; text-align: center; font-size: var(--fs-value); font-variant-numeric: tabular-nums; }
  .tg.on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .bpm { display: flex; align-items: center; gap: 2px; }
  .bpm-num { min-width: 3.2em; font-size: var(--fs-value); font-variant-numeric: tabular-nums; background: transparent; border-color: transparent; }
  .bpm-in { width: 4.6em; min-height: var(--ctl); font: inherit; font-size: var(--fs-value); text-align: center; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--accent); border-radius: var(--r-ctl); user-select: text; -webkit-user-select: text; }
  .swing { display: flex; align-items: center; gap: 6px; font-size: var(--fs-label); color: var(--text-2); }
  .swing input { width: 84px; min-height: var(--ctl); margin: 0; accent-color: var(--accent); }
  .key { display: flex; gap: 2px; }
  .key select { min-height: var(--ctl); max-width: 120px; }
  .count.in { color: var(--record); font-weight: 700; }
  .live { display: inline-flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; color: var(--record); font-weight: 600; }
  .live i { width: 10px; height: 10px; border-radius: 50%; background: var(--record); animation: blink 1s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .live i { animation: none; } }
  @keyframes blink { 50% { opacity: .25; } }
  .more { display: none; font-size: var(--fs-value); }
  .brk { display: none; }
  .more.on { background: var(--surface-3); }
  /* phone: transport lives in the dock; one row of project, counter, undo and ⋯, the rest folds out below */
  @media (max-width: 599px) {
    .bar { gap: 6px; padding: 6px; position: static; border: 0; background: transparent; }
    .left, .mid, .right { display: contents; }
    .brand { font-size: var(--fs-title); padding: 0 2px; order: 0; }
    .bt { display: none; }
    /* a 26 px mark is too small a target for a thumb */
    .brand { min-width: 44px; min-height: 44px; justify-content: center; }
    .proj { order: 0; flex: 1 1 0; max-width: none; justify-content: space-between; border-radius: 999px; padding: 0 14px; background: var(--surface-1); }
    .count { order: 0; min-width: 2.6em; font-family: var(--mono); font-size: var(--fs-body); color: var(--text-2); }
    .right > button:not(.x) { order: 0; border-radius: 50%; background: var(--surface-1); }
    .live { order: 0; font-family: var(--mono); }
    .more { display: inline-block; }
    .bar:not(.open) .x { display: none; }
    .open .brk { display: block; order: 1; flex: 0 0 100%; height: 0; }
    .open .x { order: 2; }
    .open button.x { flex: 1 1 0; padding: 0; }
    .open .swing { flex: 1 1 96px; order: 3; }
    .open .swing input { flex: 1; width: auto; min-width: 0; }
    .open .key { order: 3; }
    .open .key select { max-width: none; }
  }
</style>
