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
  import HoldRow from './HoldRow.svelte';
  import MotionPanel from './MotionPanel.svelte';
  import MuteScenes from './MuteScenes.svelte';
  import type { Performer } from '../live/perform';
  import { noteTarget } from '../live/input';
  import { PERF_MODES, perfHand } from './perf';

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
    onCapture: () => void;
    /** how strongly playing is pulled to the grid, 0..1 */
    quant: number;
    onQuant: (v: number) => void;
  }
  let { project, store, engine, playingPattern, queued, onPick, pos, performer, rec, onRec, canCapture, onCapture, playTarget, onPlayTarget, playOctave, onPlayOctave, quant, onQuant }: Props = $props();

  let mode = $state<PerfMode>('filter');
  // svelte-ignore state_referenced_locally
  const perf = perfHand(engine, () => mode);
</script>

<section class="page">
  <div class="meter"><Visualizer bins={() => engine.bins()} height={88} /></div>

  <div class="scenes">
    <PatternPads
      patterns={project.patterns}
      current={project.current}
      {playingPattern}
      {queued}
      {onPick}
      tools={false}
    />
  </div>

  <div class="col hands">
    <div class="panel" data-tour="play-surface">
      <div class="playhead">
        <span class="lbl">{tl('Play')}</span>
        <button class="recbtn" class:on={rec} aria-pressed={rec} onclick={onRec}><Icon name="record" /> {rec ? tl('Stop recording notes') : tl('Record notes')}</button>
        <button class="timing" disabled={!canCapture} onclick={onCapture} title={tl('Makes a clip of what you just played, though nothing was recording.')}>{tl('Capture')}</button>
      </div>
      <Slider label={tl('Quantize')} value={Math.round(quant * 100)} reset={100} min={0} max={100} step={1} format={(v) => `${v}%`} onChange={(v) => onQuant(v / 100)} />
      <PlaySurface {project} {performer} target={playTarget} onTarget={onPlayTarget} octave={playOctave} onOctave={onPlayOctave} />
      <Help article="perform" text={tl('● REC writes what you play into the pattern, each note as long as you hold it. If nothing is playing, one bar is counted in first. Quantize pulls the notes to the grid: 100% puts them on it, 0% leaves them as you played. Your own timing is kept, so you can change it after recording too, here or in the clip.')} />
    </div>

    <div class="panel">
      <span class="lbl">{tl('Hold: FILL and repeat')}</span>
      <HoldRow {engine} />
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
  </div>

  <div class="col feel">
    <div class="panel xy" data-tour="xy">
      <div class="modes">
        {#each PERF_MODES as m}
          <button class:sel={mode === m.id} onclick={() => (mode = m.id)} aria-pressed={mode === m.id}>{tl(m.label)}</button>
        {/each}
      </div>
      <XYPad fill onChange={(x, y, on) => void perf(x, y, on)} />
      <Help text={tl(PERF_MODES.find((m) => m.id === mode)!.hint)} />
    </div>

    <MotionPanel {store} {performer} target={noteTarget(project, playTarget)} perf={(x, y, on) => void perf(x, y, on)} />

    <div class="panel">
      <span class="lbl">{tl('Mute scenes')}</span>
      <MuteScenes {project} {store} {engine} {pos} />
      <Help article="perform" text={tl('Empty — save the current mutes · full — apply from the next bar · hold — erase.')} />
    </div>
  </div>
</section>

<style>
  /* a computer's screen: the meter and the scenes across, what the fingers play on the left, the effect pad on the right */
  .page { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); grid-template-areas: 'meter meter' 'scenes scenes' 'hands feel'; gap: 6px; }
  .meter { grid-area: meter; }
  .scenes { grid-area: scenes; }
  .hands { grid-area: hands; }
  .feel { grid-area: feel; }
  .col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .panel { background: var(--surface-1); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 8px; }
  .xy { flex: 1 1 0; min-height: 320px; }
  .modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .playhead { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .timing, .recbtn { padding: 0 12px; }
  .recbtn { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; }
  .mutes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .mute { display: grid; grid-template-columns: minmax(0, 1fr) 36px; gap: 4px; }
  .big { min-height: 40px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .big.muted { background: var(--on); color: var(--on-text); text-decoration: line-through; }
  .solo.active { background: var(--on); color: var(--on-text); }
</style>
