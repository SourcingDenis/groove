<script lang="ts">
  import { barsText, tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { LENGTHS, type Project } from '../../model';
  import type { Store } from '../../store/store';
  import AutomationLane from '../AutomationLane.svelte';
  import DevelopTools from '../DevelopTools.svelte';
  import Icon from '../Icon.svelte';
  import PianoRoll from '../PianoRoll.svelte';
  import QuantizeSlider from '../QuantizeSlider.svelte';
  import StepGrid from '../StepGrid.svelte';
  import { notifyUndo } from '../toast.svelte';

  /** The notes of one track in the open scene on a computer: steps or piano roll, Develop and automation. */
  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    track: number;
    view: 'grid' | 'roll';
    melodic: (track: number) => boolean;
    activeSlice: number;
    /** Develop is unfolded */
    developing: boolean;
    /** the part has notes: they are developed, not generated */
    written: boolean;
    onPick: (track: number) => void;
    onEditStep: (track: number, step: number) => void;
    onDevelop: (track: number) => void;
    onGenerate: (track: number) => void;
  }
  let { project, store, engine, pos, playing, track = $bindable(), view = $bindable(), melodic, activeSlice, developing = $bindable(), written, onPick, onEditStep, onDevelop, onGenerate }: Props = $props();
  const rollOn = $derived(view === 'roll' && melodic(track));
</script>

<!-- one row, shared by the steps and the roll -->
{#snippet clipLead()}
    <select class="ce-track" aria-label={tl('Track')} value={track} onchange={(e) => onPick(+e.currentTarget.value)}>
      {#each project.tracks as t, i}<option value={i}>{t.name}</option>{/each}
    </select>
    <div class="ce-seg" role="group" aria-label={tl('View')}>
      <button class:sel={!rollOn} aria-pressed={!rollOn} onclick={() => (view = 'grid')}>{tl('Step')}</button>
      <button class:sel={rollOn} aria-pressed={rollOn} disabled={!melodic(track)} onclick={() => (view = 'roll')}>{tl('Roll')}</button>
    </div>
    <select aria-label={tl('Clip length')} title={tl('Clip length')} value={project.patterns[project.current].length} onchange={(e) => store.setLength(+e.currentTarget.value)}>
      {#each LENGTHS as n}<option value={n}>{barsText(n / 16)}</option>{/each}
    </select>
{/snippet}
{#snippet clipTail()}
    <div class="ce-quant"><QuantizeSlider {project} {store} scene={project.current} tracks={[track]} /></div>
    <button class="ce-gen" data-tour="gen-steps" onclick={() => (written ? onDevelop(track) : onGenerate(track))}><Icon name="spark" /> {written ? tl('Develop') : tl('Generate')}</button>
{/snippet}

{#if rollOn}
  <PianoRoll
    {project}
    {store}
    {engine}
    {track}
    pos={playing && pos.tracks[track]?.clip === project.current ? pos.tracks[track].pos : -1}
    onSel={(t) => { track = t; if (!melodic(t)) view = 'grid'; }}
    onGrid={() => (view = 'grid')}
    lead={clipLead}
    tail={clipTail}
  />
{:else}
<StepGrid
  {store}
  scene={project.current}
  tracks={project.tracks}
  steps={project.patterns[project.current].steps}
  length={project.patterns[project.current].length}
  trackLen={project.patterns[project.current].trackLen}
  pos={project.tracks.map((_, t) => (playing && pos.tracks[t]?.clip === project.current ? pos.tracks[t].pos : -1))}
  sel={track}
  onSel={onPick}
  onLength={(n) => store.setLength(n)}
  onCleared={() => notifyUndo(tl('Page cleared'), store)}
  onTrackLen={(t, n) => store.setTrackLen(t, n)}
  onToggle={(t, s) => store.toggleStep(t, s, activeSlice)}
  onEdit={(t, s) => onEditStep(t, s)}
  onMute={(t) => store.toggleMute(t)}
  onSolo={(t) => store.toggleSolo(t)}
  onRoll={(t) => { if (melodic(t)) { onPick(t); view = 'roll'; } }}
  onRow={(t, op) => store.editRow(t, op)}
  lead={clipLead}
  tail={clipTail}
/>
{/if}
<DevelopTools {project} {store} {track} bind:open={developing} />
<AutomationLane
  {project}
  {store}
  {track}
  pos={playing && pos.tracks[track]?.clip === project.current ? pos.tracks[track].pos : -1}
/>

<style>
  .ce-track { font-weight: 600; max-width: 12em; }
  .ce-seg { display: flex; gap: 2px; }
  .ce-seg button { padding: 0 10px; }
  /* nothing recorded in this clip: no slider, and no room kept for it */
  .ce-quant { flex: 0 1 260px; min-width: 0; margin-left: auto; }
  .ce-quant:empty { display: none; }
  .ce-quant:empty + .ce-gen { margin-left: auto; }
  .ce-gen { padding: 0 10px; font-weight: 600; white-space: nowrap; }
</style>
