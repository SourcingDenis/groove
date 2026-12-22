<script lang="ts" module>
  import type { TrackKind } from '../model';
  /** tracks the generator writes: drums (kick, snare, hat), bass, melody (lead, bell) and chords */
  export const GEN_KINDS: TrackKind[] = ['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell'];
</script>

<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import GeneratePanel from './GeneratePanel.svelte';
  import Sheet from './Sheet.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    /** the track to start on; one the generator cannot write falls back to the first it can */
    track: number;
    onTrack?: (t: number) => void;
    /** the slot on screen holds notes: close and develop them */
    onDevelop: (t: number) => void;
    /** go on in the step-by-step guide */
    onGuide?: () => void;
    onClose: () => void;
  }
  let { project, store, engine, track, onTrack, onDevelop, onGuide, onClose }: Props = $props();

  const can = (t: number) => GEN_KINDS.includes(project.tracks[t]?.kind);
  const first = () => project.tracks.findIndex((t) => GEN_KINDS.includes(t.kind));
  // svelte-ignore state_referenced_locally
  let sel = $state(can(track) ? track : first());
  function pick(t: number) {
    sel = t;
    onTrack?.(t);
  }
  const n = $derived(project.patterns.length);
  const scene = (d: number) => store.selectPattern((project.current + d + n) % n);
</script>

<Sheet title={tl('Generate')} {onClose}>
  <div class="where">
    <div class="scene" role="group" aria-label={tl('Scene')}>
      <button onclick={() => scene(-1)} aria-label={tl('Previous scene')}>‹</button>
      <span><b>{tl('Scene')} {project.current + 1}</b> «{project.patterns[project.current].name}»</span>
      <button onclick={() => scene(1)} aria-label={tl('Next scene')}>›</button>
    </div>
    <div class="tracks" role="group" aria-label={tl('Track')}>
      {#each project.tracks as t, i}
        {#if can(i)}
          <button class:sel={i === sel} aria-pressed={i === sel} style:--c={`var(--clip-${t.color})`} onclick={() => pick(i)}>{t.name}</button>
        {/if}
      {/each}
    </div>
  </div>
  {#if sel >= 0}
    <GeneratePanel {project} {store} {engine} selected={sel} {onDevelop} onTrack={pick} {onGuide} />
  {:else}
    <p class="none">{tl('This project has no bass, lead or chord track.')}</p>
  {/if}
</Sheet>

<style>
  .where { display: flex; flex-direction: column; gap: 6px; }
  .scene { display: flex; align-items: center; gap: 6px; background: var(--surface-1); border: 1px solid var(--divider); border-radius: 999px; padding: 2px; }
  .scene span { flex: 1; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .scene button { border-radius: 50%; border: 0; background: transparent; font-size: var(--fs-value); }
  .tracks { display: flex; flex-wrap: wrap; gap: 4px; }
  .tracks button { flex: 1 1 72px; box-shadow: inset 0 -3px 0 var(--c); }
  .tracks .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .none { margin: 0; color: var(--text-2); }
</style>
