<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { ARP_MODES, hasArp, isMelodic, MACROS, type Project, type ScaleId } from '../model';
  import { pitchClassName, SCALES } from '../notes';
  import { KITS, PRESETS, type UserPreset, type VoiceConfig } from '../presets';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';
  import SamplerPanel from './SamplerPanel.svelte';
  import DeviceView from './DeviceView.svelte';
  import EvolvePanel from './EvolvePanel.svelte';
  import VoicePanel from './VoicePanel.svelte';
  import GeneratePanel from './GeneratePanel.svelte';
  import { canEvolve } from '../lab/genome';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    selected: number;
    onSelect: (i: number) => void;
    activeSlice: number;
    sampleVersion: number;
    onSlice: (n: number) => void;
    onLoaded: () => void;
    userPresets: UserPreset[];
    playing: boolean;
    onSaveUser: (name: string, config?: VoiceConfig) => void;
    onDeleteUser: (id: string) => void;
  }
  let { project, store, engine, selected, onSelect, activeSlice, sampleVersion, onSlice, onLoaded, userPresets, playing, onSaveUser, onDeleteUser }: Props = $props();

  const track = $derived(project.tracks[selected]);
  const isDrum = $derived(['kick', 'snare', 'hat'].includes(track.kind));
  const mine = $derived(userPresets.filter((u) => u.kind === track.kind));
  const builtIn = $derived(PRESETS[track.kind]);
  // a drum kit is "active" when all three drum tracks sit on the same preset id
  const activeKit = $derived.by(() => {
    const ids = project.tracks.filter((t) => ['kick', 'snare', 'hat'].includes(t.kind)).map((t) => t.preset);
    return ids.length && ids.every((i) => i === ids[0]) ? ids[0] : '';
  });

  let naming = $state(false);
  let name = $state('');
  function startSave() {
    name = `${track.name} ${mine.length + 1}`;
    naming = true;
  }
  function save() {
    const n = name.trim();
    if (!n) return;
    onSaveUser(n);
    naming = false;
  }

  const fmt = (key: string) => (v: number) =>
    key === 'tune' ? `${v > 0 ? '+' : ''}${Math.round(v)} st` : `${Math.round(v * 100)}%`;
</script>

<section class="page">
  <div class="chips">
    {#each project.tracks as t, i}
      <button class:sel={i === selected} onclick={() => onSelect(i)} aria-pressed={i === selected}>{t.name}</button>
    {/each}
  </div>

  {#if isMelodic(track.kind)}
    <div class="group">
      <span class="lbl">{tl('Key (for all tracks)')}</span>
      <div class="keyrow">
        <select aria-label={tl('Root')} value={project.key.root} onchange={(e) => store.setKey({ ...project.key, root: +e.currentTarget.value })}>
          {#each Array.from({ length: 12 }, (_, i) => i) as pc}<option value={pc}>{pitchClassName(pc)}</option>{/each}
        </select>
        <select aria-label={tl('Scale')} value={project.key.scale} onchange={(e) => store.setKey({ ...project.key, scale: e.currentTarget.value as ScaleId })}>
          {#each Object.entries(SCALES) as [id, sc]}<option value={id}>{tl(sc.label)}</option>{/each}
        </select>
      </div>
      <span class="lbl">{tl('Transpose pattern')}</span>
      <div class="tr">
        <button onclick={() => store.transpose(-1, 'octave')}>−8va</button>
        <button onclick={() => store.transpose(-1, 'step')} aria-label={project.key.scale === 'chromatic' ? tl('Semitone down') : tl('Scale step down')}>−1</button>
        <button onclick={() => store.transpose(1, 'step')} aria-label={project.key.scale === 'chromatic' ? tl('Semitone up') : tl('Scale step up')}>+1</button>
        <button onclick={() => store.transpose(1, 'octave')}>+8va</button>
      </div>
      <p class="hint">{project.key.scale === 'chromatic' ? tl('A step is a semitone.') : tl('A step is a scale degree; notes outside the scale snap to the nearest one.')} {tl('Drums and sampler stay as they are.')}</p>
    </div>
  {/if}

  {#if isDrum}
    <div class="group">
      <span class="lbl">{tl('Kit (all drums)')}</span>
      <div class="opts">
        {#each KITS as k}
          <button class:sel={activeKit === k.id} onclick={() => store.applyKit(k.id)} aria-pressed={activeKit === k.id}>{k.name}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if builtIn.length > 1}
    <div class="group" data-tour="presets">
      <span class="lbl">{tl('Preset')} · {track.name}</span>
      <div class="opts">
        {#each builtIn as pr}
          <button class:sel={track.preset === pr.id} onclick={() => store.setPreset(selected, pr.id)} aria-pressed={track.preset === pr.id}>{pr.name}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#each MACROS[track.kind] as m (m.key)}
    <Slider
      label={tl(m.label)}
      value={track.params[m.key]}
      min={m.min}
      max={m.max}
      step={m.step}
      format={fmt(m.key)}
      onChange={(v) => store.setParam(selected, m.key, v)}
    />
  {/each}

  {#if hasArp(track.kind)}
    <div class="arp">
      <span class="lbl">{tl('Arpeggiator')}</span>
      <div class="modes">
        {#each ARP_MODES as m}
          <button class:sel={track.arp === m.id} onclick={() => store.setArp(selected, m.id)} aria-pressed={track.arp === m.id}>{tl(m.label)}</button>
        {/each}
      </div>
      <p class="hint">{tl('Plays one chord note per step: put a chord on a run of steps to get an arpeggio.')}</p>
    </div>
  {/if}

  {#if track.kind !== 'sampler'}
    <div class="group">
      <span class="lbl">{tl('My presets')} · {track.name}</span>
      {#each mine as u (u.id)}
        <div class="user">
          <button class="apply" onclick={() => store.applySound(selected, u)}>{u.name}</button>
          <button onclick={() => onDeleteUser(u.id)} aria-label={tl('Delete {name}', { name: u.name })}>✕</button>
        </div>
      {/each}
      {#if naming}
        <form class="save" onsubmit={(e) => { e.preventDefault(); save(); }}>
          <input bind:value={name} maxlength="24" aria-label={tl('Preset name')} />
          <button type="submit">{tl('Save')}</button>
          <button type="button" onclick={() => (naming = false)}>{tl('Cancel')}</button>
        </form>
      {:else}
        <button onclick={startSave}>{tl('+ Save current sound')}</button>
      {/if}
    </div>
  {/if}

  {#if canEvolve(track.kind)}
    <details class="fold" data-tour="evolve">
      <summary>{tl('Evolve')}{track.patch ? ' ●' : ''}</summary>
      <EvolvePanel {track} index={selected} keySig={project.key} {store} {engine} onSave={(n, cfg) => onSaveUser(n, cfg)} />
    </details>
  {/if}

  {#if ['bass', 'lead', 'chord', 'bell'].includes(track.kind)}
    <details class="fold" data-tour="generate">
      <summary>{tl('Generate')}</summary>
      <GeneratePanel {project} {store} {selected} />
    </details>
  {/if}

  <details class="fold" data-tour="voice">
    <summary>{tl('Voice')}</summary>
    <VoicePanel {project} {store} {selected} {playing} />
  </details>

  {#if track.kind === 'sampler'}
    <SamplerPanel {track} index={selected} {store} {engine} {activeSlice} {sampleVersion} {onSlice} {onLoaded} />
  {/if}

  <DeviceView {track} index={selected} {store} />
</section>

<style>
  .page { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chips button { flex: 1; min-width: 56px; }
  .arp { display: flex; flex-direction: column; gap: 6px; }
  .modes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  .modes button { min-width: 0; padding: 0; font-size: var(--fs-label); }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .opts { display: flex; flex-wrap: wrap; gap: 4px; }
  .opts button { flex: 1; min-width: 64px; }
  .user { display: grid; grid-template-columns: 1fr var(--ctl); gap: 4px; }
  .apply { text-align: left; }
  .save { display: grid; grid-template-columns: 1fr auto auto; gap: 4px; }
  .save input { min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .keyrow { display: grid; grid-template-columns: 1fr 2fr; gap: 4px; }
  .keyrow select { min-height: var(--ctl); font: inherit; font-size: var(--fs-body); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 8px; }
  .tr { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .tr button { min-width: 0; }
  .fold { border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 8px 8px; }
  .fold summary { min-height: var(--ctl); display: flex; align-items: center; font-size: var(--fs-body); cursor: pointer; }
  .fold[open] summary { margin-bottom: 4px; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
