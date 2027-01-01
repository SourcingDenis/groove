<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { mapView } from './map/map.svelte';

  /** Says that the sound shown belongs to the scene on screen, or to the place you stand at, and gives it back to the track. */
  let { project, store, track }: { project: Project; store: Store; track: number } = $props();

  const scene = $derived(mapView.here ? mapView.here[track] : project.current);
  const own = $derived(scene != null && !!project.patterns[scene]?.timbre?.[track] && !project.patterns[scene].between);
</script>

{#if own}
  <p class="voice">
    <span>{tl('Sound of this place: {name}', { name: project.patterns[scene!].name })}</span>
    <button onclick={() => store.ownSoundAgain(track)}>{tl('As on the track')}</button>
  </p>
{/if}

<style>
  .voice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin: 0; font-size: var(--fs-label); color: var(--text-2); }
</style>
