<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { clipsOf, trackLength } from '../engine/sequencer';
  import type { Project } from '../model';
  import { strengthOf } from '../quantize';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';

  /** Pulls the notes of a clip to the grid, 0-100 %, at any time and both ways. Shown only when some of them are off it. */
  interface Props { project: Project; store: Store; scene: number; tracks: number[] }
  let { project, store, scene, tracks }: Props = $props();

  const strength = $derived.by(() => {
    const pt = project.patterns[scene];
    const has = clipsOf(pt);
    return strengthOf(tracks.flatMap((t) => (has[t] && pt.steps[t] ? pt.steps[t].slice(0, trackLength(pt, t)) : [])));
  });
</script>

{#if strength !== null}
  <Slider label={tl('Quantize')} value={Math.round(strength * 100)} reset={100} min={0} max={100} step={1} format={(v) => `${v}%`}
    onChange={(v) => store.quantize(tracks.map((track) => ({ pattern: scene, track })), v / 100)} />
{/if}
