<script lang="ts">
  import { tl, i18n } from '../i18n.svelte';
  import type { Key, ScaleId } from '../model';
  import { pitchClassName, SCALES } from '../notes';

  interface Props {
    projectName: string;
    playing: boolean;
    /** steps since Play, -1 when stopped */
    g: number;
    bpm: number;
    swing: number;
    musicKey: Key;
    loopOn: boolean;
    metro: boolean;
    canUndo: boolean;
    canRedo: boolean;
    /** notes being recorded into the pattern */
    recNotes: boolean;
    /** a live set being recorded to a file */
    recSet: boolean;
    /** seconds since the first of the recordings started */
    recElapsed: number;
    busy: boolean;
    renderHint: string;
    onProject: () => void;
    onToggle: () => void;
    onLoop: () => void;
    onMetro: () => void;
    onBpm: (bpm: number) => void;
    onSwing: (v: number) => void;
    onKey: (k: Key) => void;
    onRecNotes: () => void;
    onRecSet: () => void;
    onRender: () => void;
    onUndo: () => void;
    onRedo: () => void;
    onSettings: () => void;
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

  // the Record menu: a popover that closes on Escape or a tap outside
  let menu = $state(false);
  let menuEl: HTMLElement | undefined = $state();
  function outside(e: PointerEvent) {
    if (menu && menuEl && !menuEl.contains(e.target as Node)) menu = false;
  }
  function menuKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && menu) { menu = false; e.stopPropagation(); }
  }
  const pick = (fn: () => void) => () => { menu = false; fn(); };

  // on a phone the bar is one row; the rest of the controls fold out under ⋯
  let more = $state(false);
</script>

<svelte:window onpointerdown={outside} onkeydown={menuKey} />

<header class="bar" class:open={more} data-tour="transport">
  <div class="left">
    <span class="brand">Groove</span>
    <button class="proj x" data-tour="project" onclick={p.onProject} aria-haspopup="dialog" aria-label={tl('Project menu: {name}', { name: p.projectName })}>
      <span class="pn">{p.projectName}</span><span aria-hidden="true">▾</span>
    </button>
  </div>

  <div class="mid">
    <button class="play" class:on={p.playing} onclick={p.onToggle} aria-label={p.playing ? tl('Stop') : tl('Play')}>{p.playing ? '■' : '▶'}</button>
    <span class="count" role="timer" aria-label={tl('Bar and beat')}>{counter}</span>
    <button class="tg x" class:on={p.loopOn} aria-pressed={p.loopOn} onclick={p.onLoop} aria-label={tl('Loop')} title={tl('Loop')}>⟲</button>
    <button class="tg x" class:on={p.metro} aria-pressed={p.metro} onclick={p.onMetro} aria-label={tl('Metronome')} title={tl('Metronome')}>♩</button>
    <div class="bpm">
      <button class="x" onclick={() => p.onBpm(p.bpm - 1)} aria-label={tl('Slower')}>−</button>
      {#if editing}
        <input bind:this={input} bind:value={draft} class="bpm-in" type="number" inputmode="decimal" min="30" max="300" aria-label="BPM" onblur={commit} onkeydown={keydown} />
      {:else}
        <button class="bpm-num" onclick={startEdit} aria-label={tl('BPM {bpm}, tap to type', { bpm: p.bpm })}>{p.bpm}<small class="u" aria-hidden="true">BPM</small></button>
      {/if}
      <button class="x" onclick={() => p.onBpm(p.bpm + 1)} aria-label={tl('Faster')}>+</button>
    </div>
    <button class="x" onclick={tap}>{tl('Tap')}</button>
    <label class="swing x"><span>{tl('Swing')}</span>
      <input type="range" min="0" max="0.6" step="0.01" value={p.swing} oninput={(e) => p.onSwing(+e.currentTarget.value)} aria-valuetext={`${Math.round(p.swing * 100)}%`} />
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
    <div class="menu" bind:this={menuEl} data-tour="record" data-lang={i18n.lang}>
      <button class="rec" class:on={recording} aria-haspopup="menu" aria-expanded={menu} aria-label={tl('Record')} onclick={() => (menu = !menu)}>●<span class="rl">&nbsp;{tl('Record')}</span> ▾</button>
      {#if menu}
        <div class="pop" role="menu" aria-label={tl('Record')}>
          <button role="menuitemcheckbox" aria-checked={p.recNotes} onclick={pick(p.onRecNotes)}>
            <b>{p.recNotes ? tl('Stop recording notes') : tl('Record notes')}</b>
            <small>{tl('Writes what you play and every knob you move into the pattern.')}</small>
          </button>
          <button role="menuitemcheckbox" aria-checked={p.recSet} disabled={p.busy && !p.recSet} onclick={pick(p.onRecSet)}>
            <b>{p.recSet ? tl('■ Stop and save') : tl('Record set')}</b>
            <small>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</small>
          </button>
          <button role="menuitem" disabled={p.busy || p.recSet} onclick={pick(p.onRender)}>
            <b>{tl('Render song to WAV')}</b>
            <small>{p.renderHint}</small>
          </button>
        </div>
      {/if}
    </div>
    <button onclick={p.onUndo} disabled={!p.canUndo} aria-label={tl('Undo')}>↶</button>
    <button class="x" onclick={p.onRedo} disabled={!p.canRedo} aria-label={tl('Redo')}>↷</button>
    <button class="x" data-tour="settings" onclick={p.onSettings} aria-haspopup="dialog" aria-label={tl('Settings')}>⚙</button>
    <button class="more" class:on={more} data-tour-alt="project settings" aria-expanded={more} aria-label={tl('More controls')} onclick={() => (more = !more)}>⋯</button>
  </div>
</header>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; position: sticky; top: 0; z-index: 8; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 6px; }
  .left, .mid, .right { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .left { flex: 0 1 auto; }
  .mid { flex: 1 1 auto; flex-wrap: wrap; justify-content: center; }
  .right { flex: 0 0 auto; margin-left: auto; }
  .brand { font-weight: 800; font-size: var(--fs-value); letter-spacing: .04em; color: var(--accent); padding: 0 4px; }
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
  .rec { color: var(--rec); white-space: nowrap; }
  .rec.on { background: var(--record); color: var(--on-record); border-color: var(--record); }
  .live { display: inline-flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; color: var(--rec); font-weight: 600; }
  .live i { width: 10px; height: 10px; border-radius: 50%; background: var(--rec); animation: blink 1s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .live i { animation: none; } }
  @keyframes blink { 50% { opacity: .25; } }
  .menu { position: relative; }
  .pop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 20; width: min(300px, calc(100vw - 16px)); display: flex; flex-direction: column; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: 0 6px 24px rgba(0, 0, 0, .5); padding: 4px; gap: 2px; }
  .pop button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 6px 10px; background: transparent; border-color: transparent; }
  .pop button:hover:not(:disabled) { background: var(--surface-2); }
  .pop button[aria-checked='true'] { box-shadow: inset 3px 0 0 var(--rec); }
  .pop small { font-size: var(--fs-label); color: var(--text-2); white-space: normal; }
  .u { display: none; }
  .more { display: none; font-size: var(--fs-value); }
  .more.on { background: var(--surface-3); }
  @media (max-width: 599px) {
    .pop { position: fixed; right: 8px; left: 8px; width: auto; top: auto; }
    /* one row: play, counter, tempo, record, undo, ⋯; the rest folds out below it */
    .bar { gap: 4px; padding: 4px; }
    .left, .mid, .right, .bpm { display: contents; }
    .brand { display: none; }
    .bar > * > *, .bpm > * { order: 0; }
    .play { width: 52px; }
    .count { min-width: 2.8em; }
    .bpm-num { min-width: 2.6em; padding: 0 4px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; }
    .u { display: block; font-size: 10px; color: var(--text-2); letter-spacing: .04em; }
    .right > :first-child, .live { margin-left: auto; }
    .rl { display: none; }
    .more { display: inline-block; }
    .bar:not(.open) .x { display: none; }
    .open .x { order: 2; }
    .open button.x { flex: 1 1 0; padding: 0; }
    .open .proj.x { flex: 1 1 100%; max-width: none; justify-content: space-between; order: 1; padding: 0 var(--ctl-pad); }
    .open .swing { flex: 1 1 96px; order: 3; }
    .open .swing input { flex: 1; width: auto; min-width: 0; }
    .open .key { order: 3; }
    .open .key select { max-width: none; }
  }
</style>
