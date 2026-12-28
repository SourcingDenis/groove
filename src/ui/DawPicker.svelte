<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { AnyDaw } from '../export/daw';

  /** One tap, one package for the chosen DAW. Names only: the makers' logos are theirs. */
  interface Props { disabled: boolean; onPick: (daw: AnyDaw | 'live') => void }
  let p: Props = $props();
  const DAWS = [
    { id: 'live', name: 'Ableton Live', gets: '.als', color: 'var(--track-0)' },
    { id: 'fl', name: 'FL Studio', gets: 'MIDI + WAV', color: 'var(--track-1)' },
    { id: 'cubase', name: 'Cubase', gets: 'MIDI + WAV', color: 'var(--track-2)' },
    { id: 'logic', name: 'Logic Pro', gets: 'MIDI + WAV', color: 'var(--track-3)' },
    { id: 'protools', name: 'Pro Tools', gets: 'MIDI + WAV', color: 'var(--track-4)' },
    { id: 'dawproject', name: 'DAWproject', gets: 'Bitwig, Studio Pro', color: 'var(--track-5)' },
  ] as const;
</script>

<div class="daws" role="group" aria-label={tl('Take it into your DAW')}>
  <b>{tl('Take it into your DAW')}</b>
  <div class="grid">
    {#each DAWS as d (d.id)}
      <button role="menuitem" style:--c={d.color} disabled={p.disabled} onclick={() => p.onPick(d.id)}>
        <span>{d.name}</span><small>{d.gets}</small>
      </button>
    {/each}
  </div>
  <small>{tl('A ZIP to unpack and open there. Live gets a ready set; the others get the notes as MIDI and the sound as a WAV per track.')}</small>
  <small>{tl('.dawproject is an open format: one file with tracks, clips, notes and mix, no unpacking. Cubase 14 and later opens it too.')}</small>
</div>

<style>
  .daws { display: flex; flex-direction: column; gap: 6px; padding: 6px 10px; text-align: left; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 6px; }
  .grid button { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; min-height: 52px; padding: 6px 10px; border-left: 4px solid var(--c); text-align: left; }
  small { font-size: var(--fs-label); color: var(--text-2); }
</style>
