<script lang="ts">
  import Icon from './Icon.svelte';
  import Sign from './Sign.svelte';
  import Logo from './Logo.svelte';
  import ExportMenu from './ExportMenu.svelte';
  import RecordMenu from './RecordMenu.svelte';
  import TempoMenu from './TempoMenu.svelte';
  import { tl } from '../i18n.svelte';
  import type { Key } from '../model';
  import { keyLabel } from './shortcut';
  import { longhold } from './longhold';
  import { sketch, sketchClock } from './sketch.svelte';

  /** The computer's top bar, in three groups: the project, then play, record and tempo, then what goes out. */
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
    /** letters of the computer keyboard play notes; left out where there is no keyboard to speak of */
    noteKeys?: boolean;
    onNoteKeys?: () => void;
    onKeys?: () => void;
    /** opens the command palette */
    onFind?: () => void;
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
    canCapture: boolean;
    /** the visuals are on the screen */
    visuals: boolean;
    onProject: () => void;
    onToggle: () => void;
    onLoop: () => void;
    onMetro: () => void;
    onBpm: (bpm: number) => void;
    onSwing: (v: number) => void;
    onKey: (k: Key) => void;
    onRecNotes: () => void;
    onCapture: () => void;
    onRecSet: () => void;
    onShareLink: () => void;
    /** given when the beat has recordings, which a plain link leaves behind */
    onSendFile?: () => void;
    onRender: () => void;
    onStems: () => void;
    onRelease: () => void;
    onLive: () => void;
    onDaw: (daw: import('../export/daw').AnyDaw) => void;
    onVisuals: () => void;
    onUndo: () => void;
    onRedo: () => void;
    /** Undo is held, and let go */
    onHold: () => void;
    onLetGo: () => void;
    onHistory: () => void;
    onEndSketch: () => void;
    onSettings: () => void;
    /** the bar with a suggestion is open */
    nextOpen: boolean;
    onNext: () => void;
  }
  let p: Props = $props();

  // bar.beat: 16 steps to a bar, 4 to a beat
  const counter = $derived(p.g < 0 ? '1.1' : `${Math.floor(p.g / 16) + 1}.${Math.floor((p.g % 16) / 4) + 1}`);
  const recording = $derived(p.recNotes || p.recSet);
  const clock = $derived(`${Math.floor(p.recElapsed / 60)}:${String(Math.floor(p.recElapsed % 60)).padStart(2, '0')}`);
</script>

<header class="bar" data-tour="transport">
  <div class="group left">
    <a class="brand" href="#/" aria-label={tl('Groove: what it is and how it works')} title={tl('What it is and how it works')}><Logo size={26} at={p.playing ? p.g : -1} /><span class="bt">Groove</span></a>
    <button class="proj" data-tour="project" onclick={p.onProject} aria-haspopup="dialog" aria-label={tl('Project menu: {name}', { name: p.projectName })}>
      <span class="pn">{p.projectName}</span><Icon name="caret-down" />
    </button>
    <button onclick={p.onUndo} use:longhold={{ start: p.onHold, end: p.onLetGo }} disabled={!p.canUndo} aria-label={tl('Undo')} title={tl('Undo. Hold to hear the beat without the last change')}><Icon name="undo" size={18} /></button>
    <button onclick={p.onRedo} disabled={!p.canRedo} aria-label={tl('Redo')} title={tl('Redo')}><Icon name="redo" size={18} /></button>
    <button onclick={p.onHistory} aria-haspopup="dialog" aria-label={tl('History')} title={tl('History')}><Icon name="history" size={18} /></button>
  </div>

  <div class="group mid">
    <button class="play" class:primary={!p.playing} class:going={p.playing} onclick={p.onToggle} aria-label={p.playing ? tl('Stop') : tl('Play')}>{#if p.playing}<Icon name="stop" size={20} />{:else}<Icon name="play" size={20} />{/if}</button>
    {#if p.count !== null}<span class="count in" role="timer" aria-label={tl('Count-in {n}', { n: p.count })}><Sign name="metronome" at={p.count} beat={60 / p.bpm} size={20} />{p.count}</span>{:else}<span class="count" role="timer" aria-label={tl('Bar and beat')}>{counter}</span>{/if}
    <button class="tgl" class:on={p.loopOn} aria-pressed={p.loopOn} onclick={p.onLoop} aria-label={tl('Loop')} title={tl('Loop')}><Icon name="loop" size={18} /></button>
    {#if p.onNoteKeys}<button class="tgl" class:on={p.noteKeys} aria-pressed={p.noteKeys} onclick={p.onNoteKeys} aria-label={tl('Letters play notes')} title={tl('Letters play notes (M). Off, they are commands: S solo, O metronome.')}><Icon name="keys" size={18} /></button>{/if}
    <RecordMenu recNotes={p.recNotes} recSet={p.recSet} busy={p.busy} onRecNotes={p.onRecNotes} canCapture={p.canCapture} onCapture={p.onCapture} onRecSet={p.onRecSet} />
    {#if recording}
      <span class="live" role="status" aria-label={tl('Recording {time}', { time: clock })}><i aria-hidden="true"></i>{clock}</span>
    {/if}
    <TempoMenu bpm={p.bpm} swing={p.swing} musicKey={p.musicKey} metro={p.metro} onBpm={p.onBpm} onSwing={p.onSwing} onKey={p.onKey} onMetro={p.onMetro} />
  </div>

  <div class="group right">
    {#if sketch.until !== null}
      <button class="sketch" onclick={p.onEndSketch} aria-label={tl('Sketching: {time} left. End now', { time: sketchClock() })} title={tl('End the sketch now')}>✎ {sketchClock()}</button>
    {/if}
    {#if p.onFind}<button data-tour="find" onclick={p.onFind} aria-haspopup="dialog" aria-label={tl('Find a command')} title={`${tl('Find a command, a track, a sound')} (${keyLabel('Mod + K')})`}><Icon name="search" size={18} /><span class="word">&nbsp;{keyLabel('Mod + K')}</span></button>{/if}
    <button class="tgl" class:on={p.nextOpen} aria-pressed={p.nextOpen} onclick={p.onNext} title={tl('What next?')} aria-label={tl('What next?')}><Icon name="arrow-right" size={18} /></button>
    <ExportMenu busy={p.busy} recSet={p.recSet} renderHint={p.renderHint} stemsHint={p.stemsHint} onShareLink={p.onShareLink} onSendFile={p.onSendFile} onRender={p.onRender} onStems={p.onStems} onRelease={p.onRelease} onLive={p.onLive} onDaw={p.onDaw} />
    <button class="tgl" class:on={p.visuals} aria-pressed={p.visuals} onclick={p.onVisuals} title={tl('Visuals')}><Icon name="spark" size={18} /><span class="word">&nbsp;{tl('Visuals')}</span></button>
    {#if p.onKeys}<button onclick={p.onKeys} aria-haspopup="dialog" aria-label={tl('Keyboard shortcuts')} title={tl('Keyboard shortcuts (Shift + ?)')}><Icon name="help" size={18} /></button>{/if}
    <button data-tour="settings" onclick={p.onSettings} aria-haspopup="dialog" aria-label={tl('Settings')} title={tl('Settings')}><Icon name="settings" size={18} /></button>
  </div>
</header>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; position: sticky; top: 0; z-index: 8; background: var(--surface-1); border-radius: var(--r-panel); padding: 4px 6px; }
  .group { display: flex; align-items: center; gap: 4px; min-width: 0; }
  /* the middle stays in the middle while the sides have room */
  .left, .right { flex: 1 1 0; }
  .right { justify-content: flex-end; }
  .mid { flex: 0 0 auto; }
  .bar :global(button) { white-space: nowrap; }
  .brand { text-decoration: none; cursor: pointer; border-radius: 8px; display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: var(--fs-value); color: var(--text-1); padding: 0 4px; }
  .brand :global(.logo) { border-radius: 6px; }
  .brand:hover { filter: var(--hover); }
  .proj { max-width: 200px; min-width: 0; display: inline-flex; gap: 6px; align-items: center; margin-right: 8px; }
  .pn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .play { width: 64px; }
  /* what sounds now is amber, here as everywhere */
  .play.going { background: var(--now); color: var(--on-now); }
  .count, .live, .sketch { font-family: var(--mono); font-weight: 500; letter-spacing: -.02em; }
  .count { min-width: 3.6em; text-align: center; font-size: var(--fs-title); }
  .count.in { display: inline-flex; align-items: center; justify-content: center; gap: 2px; color: var(--danger); font-weight: 700; }
  .live { display: inline-flex; align-items: center; gap: 6px; color: var(--danger); }
  .live i { width: 10px; height: 10px; border-radius: 50%; background: var(--record); animation: blink 1s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .live i { animation: none; } }
  @keyframes blink { 50% { opacity: .25; } }
  .sketch { background: var(--on); color: var(--on-text); }
  /* a narrow window keeps the icons and drops the words */
  @media (max-width: 1199px) {
    .bt, .bar :global(.word) { display: none; }
    .left, .right { flex: 1 0 auto; }
  }
</style>
