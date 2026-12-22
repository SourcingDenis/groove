<script lang="ts">
  import Icon from './Icon.svelte';
  import Help from './Help.svelte';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Engine, PerfMode } from '../engine/engine';
  import type { Store } from '../store/store';
  import PatternPads from './PatternPads.svelte';
  import Visualizer from './Visualizer.svelte';
  import XYPad from './XYPad.svelte';
  import Slider from './Slider.svelte';
  import PlaySurface from './PlaySurface.svelte';
  import MotionPanel from './MotionPanel.svelte';
  import type { Performer } from '../live/perform';
  import { noteTarget } from '../live/input';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    playingPattern: number;
    queued: number | null;
    onPick: (i: number) => void;
    /** playback position; changes every step, so queued scene state stays fresh */
    pos: number;
    performer: Performer;
    rec: boolean;
    playTarget: number;
    onPlayTarget: (t: number) => void;
    playOctave: number;
    onPlayOctave: (o: number) => void;
    onRec: () => void;
    canCapture: boolean;
    /** unset on a phone, which has the button in its bottom bar */
    onCapture?: () => void;
    /** how strongly playing is pulled to the grid, 0..1 */
    quant: number;
    onQuant: (v: number) => void;
  }
  let { project, store, engine, playingPattern, queued, onPick, pos, performer, rec, onRec, canCapture, onCapture, playTarget, onPlayTarget, playOctave, onPlayOctave, quant, onQuant }: Props = $props();

  let fill = $state(false);
  function setFill(on: boolean) {
    fill = on;
    engine.fill = on;
  }

  // scenes: tap an empty slot to save, tap a full one to switch (on the next bar), hold to clear
  const queuedScene = $derived(pos >= -1 ? engine.queuedScene : null);
  const sceneOn = (i: number) => {
    const sc = project.muteScenes[i];
    return !!sc && project.tracks.every((t, k) => t.muted === !!sc.muted[k] && t.solo === !!sc.solo[k]);
  };
  let press: { i: number; timer: ReturnType<typeof setTimeout>; long: boolean } | null = null;
  function sceneDown(i: number) {
    const timer = setTimeout(() => {
      if (!press || !project.muteScenes[i]) return;
      press.long = true;
      navigator.vibrate?.(15);
      store.clearMuteScene(i);
    }, 500);
    press = { i, timer, long: false };
  }
  function sceneUp(i: number) {
    if (!press || press.i !== i) return;
    clearTimeout(press.timer);
    const long = press.long;
    press = null;
    if (long) return;
    if (project.muteScenes[i]) engine.queueMuteScene(i);
    else store.saveMuteScene(i);
  }
  function sceneCancel() {
    if (press) clearTimeout(press.timer);
    press = null;
  }

  const MODES: { id: PerfMode; label: string; hint: string }[] = [
    { id: 'filter', label: 'Filter', hint: '← close · open →, up = resonance' },
    { id: 'delay', label: 'Delay', hint: 'up = how much goes to the delay, right = more repeats' },
    { id: 'reverb', label: 'Reverb', hint: 'right = more reverb, up = brighter' },
  ];
  let mode = $state<PerfMode>('filter');
  let repeat = $state<number | null>(null);

  async function perf(x: number, y: number, active: boolean) {
    if (active) {
      await engine.ensureBuilt(); // first touch may come before Play
      engine.setPerf(mode, x, y);
    } else engine.setPerf(null, 0, 0);
  }

  function hold(steps: number | null) {
    repeat = steps;
    engine.setRepeat(steps);
  }
</script>

<section class="page">
  <Visualizer bins={() => engine.bins()} height={110} />

  <PatternPads
    patterns={project.patterns}
    current={project.current}
    {playingPattern}
    {queued}
    {onPick}
    tools={false}
  />

  <div class="panel" data-tour="play-surface">
    <div class="playhead">
      <span class="lbl">{tl('Play')}</span>
      <button class="recbtn" class:on={rec} aria-pressed={rec} onclick={onRec}><Icon name="record" /> {rec ? tl('Stop recording notes') : tl('Record notes')}</button>
      {#if onCapture}<button class="timing" disabled={!canCapture} onclick={onCapture} title={tl('Makes a clip of what you just played, though nothing was recording.')}>{tl('Capture')}</button>{/if}
    </div>
    <Slider label={tl('Quantize')} value={Math.round(quant * 100)} reset={100} min={0} max={100} step={1} format={(v) => `${v}%`} onChange={(v) => onQuant(v / 100)} />
    <PlaySurface {project} {performer} target={playTarget} onTarget={onPlayTarget} octave={playOctave} onOctave={onPlayOctave} />
    <Help text={tl('● REC writes what you play into the pattern, each note as long as you hold it. If nothing is playing, one bar is counted in first. Quantize pulls the notes to the grid: 100% puts them on it, 0% leaves them as you played. Your own timing is kept, so you can change it after recording too, here or in the clip.')} />
  </div>

  <div class="panel" data-tour="xy">
    <div class="modes">
      {#each MODES as m}
        <button class:sel={mode === m.id} onclick={() => (mode = m.id)} aria-pressed={mode === m.id}>{tl(m.label)}</button>
      {/each}
    </div>
    <XYPad onChange={perf} />
    <Help text={tl(MODES.find((m) => m.id === mode)?.hint ?? '')} />
  </div>

  <MotionPanel {project} {store} {performer} target={noteTarget(project, playTarget)} {perf} />

  <div class="panel">
    <span class="lbl">{tl('Hold: FILL and repeat')}</span>
    <div class="reps">
      <button
        class="fill"
        class:sel={fill}
        aria-pressed={fill}
        onpointerdown={() => setFill(true)}
        onpointerup={() => setFill(false)}
        onpointercancel={() => setFill(false)}
        onpointerleave={() => fill && setFill(false)}
        oncontextmenu={(e) => e.preventDefault()}
      >FILL</button>
      {#each [[4, '1/4'], [2, '1/8'], [1, '1/16']] as [n, label]}
        <button
          class:sel={repeat === n}
          onpointerdown={() => hold(n as number)}
          onpointerup={() => hold(null)}
          onpointercancel={() => hold(null)}
          onpointerleave={() => repeat === n && hold(null)}
          oncontextmenu={(e) => e.preventDefault()}
        >{label}</button>
      {/each}
    </div>
  </div>

  <div class="panel">
    <span class="lbl">{tl('Mute scenes')}</span>
    <div class="scenes">
      {#each project.muteScenes as sc, i}
        <button
          class:full={!!sc}
          class:on={sceneOn(i)}
          class:queued={queuedScene === i}
          onpointerdown={() => sceneDown(i)}
          onpointerup={() => sceneUp(i)}
          onpointercancel={sceneCancel}
          onpointerleave={sceneCancel}
          onclick={(e) => { if (e.detail === 0) { if (sc) engine.queueMuteScene(i); else store.saveMuteScene(i); } }}
          oncontextmenu={(e) => e.preventDefault()}
          aria-label={sc ? tl('Scene {n}: apply', { n: i + 1 }) : tl('Save mutes to scene {n}', { n: i + 1 })}
        >{sc ? i + 1 : '+'}</button>
      {/each}
    </div>
    <Help text={tl('Empty — save the current mutes · full — apply from the next bar · hold — erase.')} />
  </div>

  <div class="panel">
    <span class="lbl">{tl('Mute / solo')}</span>
    <div class="mutes">
      {#each project.tracks as t, i}
        <div class="mute">
          <button class="big" class:muted={t.muted} onclick={() => store.toggleMute(i)} aria-pressed={t.muted}>{t.name}</button>
          <button class="solo" class:active={t.solo} onclick={() => store.toggleSolo(i)} aria-pressed={t.solo} aria-label={tl('Solo {name}', { name: t.name })}>S</button>
        </div>
      {/each}
    </div>
  </div>
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 6px; }
  .panel { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 8px; }
  .modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .reps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .fill { font-weight: 700; }
  .scenes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .scenes button { min-height: 52px; font-size: var(--fs-title); touch-action: none; user-select: none; -webkit-touch-callout: none; }
  .scenes button:not(.full) { color: var(--text-2); border-style: dashed; }
  .scenes .on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .scenes .queued { outline: 2px solid var(--accent); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  @keyframes blink { 50% { outline-color: transparent; } }
  .reps button { min-height: 56px; touch-action: none; user-select: none; }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .playhead { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .timing, .recbtn { font-size: var(--fs-body); padding: 0 12px; }
  .recbtn { margin-left: auto; color: var(--record); display: inline-flex; align-items: center; gap: 6px; }
  .recbtn.on { border-color: var(--record); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .mutes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
  .mute { display: grid; grid-template-columns: 1fr var(--ctl); gap: 4px; }
  .big { min-height: 52px; }
  .big.muted { background: var(--mute); color: var(--on-mute); border-color: var(--mute); text-decoration: line-through; }
  .solo.active { background: var(--solo); color: var(--on-solo); border-color: var(--solo); }
</style>
