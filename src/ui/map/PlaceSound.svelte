<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { dbToFader, faderToDb, formatDb, snapDb } from '../../mixer';
  import { isSampled, MACROS, type Project, type State } from '../../model';
  import { seenAt } from '../../place';
  import { macroDefaults, PRESETS } from '../../presets';
  import type { Store } from '../../store/store';
  import { trackColor } from '../color';
  import PlaceVoice from '../PlaceVoice.svelte';
  import Slider from '../Slider.svelte';

  /** The knobs of one track as they stand at the place where you are: turned here, they belong to this place alone. */
  interface Props {
    project: Project;
    store: Store;
    /** the clips of the place, null between places */
    here: State | null;
    track: number;
    /** shows which track, where the panel beside has no picker of its own */
    onTrack?: (t: number) => void;
    /** the instrument's own knobs as well */
    macros?: boolean;
  }
  let { project, store, here, track, onTrack, macros = false }: Props = $props();

  const t = $derived(here && here[track] !== null ? seenAt(project, here).tracks[track] : null);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const pan = (v: number) => (Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`);
</script>

<div class="place-sound" style:--c={trackColor(project.tracks[track])}>
  {#if onTrack}
    <div class="chips" role="group" aria-label={tl('Track')}>
      {#each project.tracks as x, i (i)}
        <button class:sel={i === track} aria-pressed={i === track} class:silent={!!here && here[i] === null} onclick={() => onTrack(i)}>{tl(x.name)}</button>
      {/each}
    </div>
  {/if}
  {#if !here}
    <p class="hint">{tl('Between places the knobs rest. Press Place here to turn them for this point alone.')}</p>
  {:else if !t}
    <p class="hint">{tl('This track is silent at this place.')}</p>
  {:else}
    <p class="hint">{tl('Turned here, a knob belongs to this place, not to the whole track.')}</p>
    {#if macros}
      <PlaceVoice {project} {store} {track} />
      <label class="preset">{tl('Sound')}
        <select value={t.patch || isSampled(t) ? '' : t.preset} onchange={(e) => store.setPreset(track, e.currentTarget.value)}>
          {#if t.patch || isSampled(t)}<option value="" disabled>{tl('Own sound')}</option>{/if}
          {#each PRESETS[t.kind] as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
        </select>
      </label>
    {/if}
    <Slider label={tl('Volume')} value={dbToFader(t.vol)} min={0} max={1} step={0.005} reset={dbToFader(0)} format={(f) => formatDb(faderToDb(f))} onChange={(f) => store.setMix(track, 'vol', snapDb(faderToDb(f)))} />
    <Slider label={tl('Pan')} value={t.pan} min={-1} max={1} step={0.02} reset={0} format={pan} onChange={(v) => store.setMix(track, 'pan', v)} />
    <Slider label={tl('Delay')} value={t.sendA} min={0} max={1} reset={0} format={pct} onChange={(v) => store.setMix(track, 'sendA', v)} />
    <Slider label={tl('Reverb')} value={t.sendB} min={0} max={1} reset={0} format={pct} onChange={(v) => store.setMix(track, 'sendB', v)} />
    {#if macros}
      {#each MACROS[t.kind] as m (m.key)}
        <Slider label={tl(m.label)} value={t.params[m.key]} min={m.min} max={m.max} step={m.step} reset={macroDefaults(t)[m.key]}
          format={(v) => (m.key === 'tune' ? `${v > 0 ? '+' : ''}${Math.round(v)} st` : pct(v))} onChange={(v) => store.setParam(track, m.key, v)} />
      {/each}
    {/if}
  {/if}
</div>

<style>
  .place-sound { display: flex; flex-direction: column; gap: 6px; }
  .chips { gap: 4px; }
  .silent { opacity: .55; }
  .hint { margin: 0; }
  .preset { display: flex; align-items: center; gap: 8px; }
  .preset select { flex: 1; min-width: 0; min-height: 44px; }
</style>
