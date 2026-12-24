<script lang="ts">
  import { kitTracks } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { ARP_MODES, hasArp, isMelodic, isSampled, MACROS, type Project } from '../model';
  import { KITS, macroDefaults, PRESETS, type UserPreset, type VoiceConfig } from '../presets';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';
  import PromptSound from './PromptSound.svelte';
  import { applyUserSound, type Take } from './ownsound';
  import { notify } from './toast.svelte';
  import SamplerPanel from './SamplerPanel.svelte';
  import PumpPanel from './PumpPanel.svelte';
  import DeviceView from './DeviceView.svelte';
  import LfoView from './LfoView.svelte';
  import SynthPanel from './SynthPanel.svelte';
  import EvolvePanel from './EvolvePanel.svelte';
  import VoicePanel from './VoicePanel.svelte';
  import SpeechPanel from './SpeechPanel.svelte';
  import VocalFxPanel from './VocalFxPanel.svelte';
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
    /** a sound made from a sample, for tracks of the kind it was made for */
    onSaveTake: (take: Take) => Promise<void>;
    onDeleteUser: (id: string) => void;
    /** Generate on a clip that has notes sends the person to Develop */
    onDevelop: (track: number) => void;
  }
  let { project, store, engine, selected, onSelect, activeSlice, sampleVersion, onSlice, onLoaded, userPresets, playing, onSaveUser, onSaveTake, onDeleteUser, onDevelop }: Props = $props();

  const track = $derived(project.tracks[selected]);
  const isDrum = $derived(['kick', 'snare', 'hat'].includes(track.kind));
  const mine = $derived(userPresets.filter((u) => u.kind === track.kind));
  const builtIn = $derived(PRESETS[track.kind]);
  // a drum kit is "active" when all three drum tracks sit on the same preset id
  const activeKit = $derived.by(() => {
    const ids = kitTracks(project.tracks).map((i) => project.tracks[i].preset);
    return ids.length && ids.every((i) => i === ids[0]) ? ids[0] : '';
  });

  let chipsEl: HTMLDivElement | undefined = $state();
  // the chosen track stays in view in the one-line row
  $effect(() => {
    void selected;
    const on = chipsEl?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (chipsEl && on) chipsEl.scrollLeft = on.offsetLeft - (chipsEl.clientWidth - on.offsetWidth) / 2;
  });

  async function apply(u: UserPreset) {
    if (!(await applyUserSound(store, engine, selected, u))) notify(tl('The audio of this sound is not in this browser any more.'));
  }

  let speechOpen = $state(false);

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
  <div class="chips" bind:this={chipsEl}>
    {#each project.tracks as t, i}
      <button class:sel={i === selected} onclick={() => onSelect(i)} aria-pressed={i === selected}>{t.name}</button>
    {/each}
  </div>

  <PromptSound {track} index={selected} {store} {engine} {sampleVersion} {onLoaded} onSave={onSaveTake} />

  {#if isMelodic(track.kind)}
    <div class="group">
      <span class="lbl">{tl('Transpose pattern')}<Help article="presets" text={`${project.key.scale === 'chromatic' ? tl('A step is a semitone.') : tl('A step is a scale degree; notes outside the scale snap to the nearest one.')} ${tl('Drums and sampler stay as they are.')}`} /></span>
      <div class="tr">
        <button onclick={() => store.transpose(-1, 'octave')}>−8va</button>
        <button onclick={() => store.transpose(-1, 'step')} aria-label={project.key.scale === 'chromatic' ? tl('Semitone down') : tl('Scale step down')}>−1</button>
        <button onclick={() => store.transpose(1, 'step')} aria-label={project.key.scale === 'chromatic' ? tl('Semitone up') : tl('Scale step up')}>+1</button>
        <button onclick={() => store.transpose(1, 'octave')}>+8va</button>
      </div>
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
          <button class:sel={track.preset === pr.id && !isSampled(track)} onclick={() => store.setPreset(selected, pr.id)} aria-pressed={track.preset === pr.id && !isSampled(track)}>{pr.name}</button>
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
      reset={macroDefaults(track)[m.key]}
      format={fmt(m.key)}
      onChange={(v) => store.setParam(selected, m.key, v)}
    />
  {/each}

  {#if canEvolve(track.kind) && !isSampled(track)}
    <details class="fold" open={isMelodic(track.kind)} data-tour="synth">
      <summary>{tl('Synth')}{#if track.patch}&nbsp;<Icon name="dot" />{/if}</summary>
      <SynthPanel {project} {store} {engine} index={selected} />
    </details>
  {/if}

  {#if hasArp(track.kind)}
    <div class="arp">
      <span class="lbl">{tl('Arpeggiator')}</span>
      <div class="modes">
        {#each ARP_MODES as m}
          <button class:sel={track.arp === m.id} onclick={() => store.setArp(selected, m.id)} aria-pressed={track.arp === m.id}>{tl(m.label)}</button>
        {/each}
      </div>
      <Help article="presets" text={tl('Plays one chord note per step: put a chord on a run of steps to get an arpeggio.')} />
    </div>
  {/if}

  {#if canEvolve(track.kind)}
    <details class="fold" data-tour="evolve">
      <summary>{tl('Evolve')}{#if track.patch}&nbsp;<Icon name="dot" />{/if}</summary>
      <EvolvePanel {track} index={selected} keySig={project.key} {store} {engine} onSave={(n, cfg) => onSaveUser(n, cfg)} />
    </details>
  {/if}

  {#if ['kick', 'snare', 'hat', 'bass', 'lead', 'chord', 'bell'].includes(track.kind)}
    <details class="fold" data-tour="generate">
      <summary>{tl('Generate')}</summary>
      <GeneratePanel {project} {store} {engine} {selected} acid={false} {onDevelop} />
    </details>
  {/if}

  <details class="fold" data-tour="voice">
    <summary>{tl('Voice')}</summary>
    <VoicePanel {project} {store} {selected} {playing} />
  </details>

  <details class="fold" data-tour="speech" bind:open={speechOpen}>
    <summary>{tl('Text to speech')}</summary>
    <!-- made when it is opened: the voice is computed as soon as the panel is there -->
    {#if speechOpen}<SpeechPanel {project} {store} {engine} {onLoaded} />{/if}
  </details>

  <details class="fold" data-tour="vocalfx">
    <summary>{tl('Vocal FX')}</summary>
    <VocalFxPanel {project} {store} {onLoaded} />
  </details>

  {#if track.kind !== 'sampler'}
    <details class="fold" open={mine.length > 0}>
      <summary>{tl('My presets')} · {track.name}{#if mine.length}&nbsp;<small>{mine.length}</small>{/if}</summary>
      {#each mine as u (u.id)}
        <div class="user">
          <button class="apply" onclick={() => void apply(u)}>{u.name}</button>
          <button class="danger" onclick={() => onDeleteUser(u.id)} aria-label={tl('Delete {name}', { name: u.name })}><Icon name="close" /></button>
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
    </details>
  {/if}

  {#if track.kind === 'sampler'}
    <SamplerPanel {track} index={selected} {store} {engine} {activeSlice} {sampleVersion} {onSlice} {onLoaded} />
  {/if}

  {#if track.kind !== 'kick'}
    <details class="fold">
      <summary>{tl('Sidechain')}{#if track.duck > 0}&nbsp;<small>{Math.round(track.duck * 100)}%</small>{/if}</summary>
      <PumpPanel {project} {store} {engine} track={selected} />
    </details>
  {/if}

  <DeviceView {track} index={selected} {store} />
  <LfoView {track} index={selected} {store} />
</section>

<style>
  .page { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity; position: sticky; top: 0; z-index: 2; background: var(--surface-1); padding: 2px 0 6px; margin: 0 -2px; }
  .chips::-webkit-scrollbar, .opts::-webkit-scrollbar { display: none; }
  .chips button { flex: 0 0 auto; min-width: 64px; scroll-snap-align: center; }
  .arp { display: flex; flex-direction: column; gap: 6px; }
  .modes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  .modes button { min-width: 0; padding: 0; font-size: var(--fs-label); }
  .lbl { font-size: var(--fs-body); color: var(--text-2); display: flex; align-items: center; gap: 6px; }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .opts { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity; margin: 0 -2px; padding: 0 2px; }
  .opts button { flex: 0 0 auto; min-width: 72px; scroll-snap-align: start; }
  @media (min-width: 900px) { .opts { flex-wrap: wrap; overflow: visible; } .opts button { flex: 1; } }
  .fold small { color: var(--text-2); }
  .user { display: grid; grid-template-columns: 1fr var(--ctl); gap: 4px; }
  .apply { text-align: left; }
  .save { display: grid; grid-template-columns: 1fr auto auto; gap: 4px; }
  .save input { min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .tr { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .tr button { min-width: 0; }
  .fold { border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 8px; }
  .fold[open] { padding-bottom: 8px; }
  .fold summary { min-height: var(--ctl); display: flex; align-items: center; font-size: var(--fs-body); cursor: pointer; }
  .fold[open] summary { margin-bottom: 4px; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
