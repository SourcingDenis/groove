<script lang="ts">
  import { tick } from 'svelte';
  import { MAX_TRACKS } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { ARP_MODES, hasArp, isMelodic, isSampled, MACROS, type Project } from '../model';
  import { macroDefaults, type UserPreset, type VoiceConfig } from '../presets';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';
  import PromptSound from './PromptSound.svelte';
  import type { Take } from './ownsound';
  import PlaceVoice from './PlaceVoice.svelte';
  import PresetBrowser from './PresetBrowser.svelte';
  import { isDesktop } from './layout.svelte';
  import { soundTab, type SoundTab } from './soundtab.svelte';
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
  import { trackColor } from './color';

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
    /** a clip of the chosen track is playing */
    sounding: boolean;
    onSaveUser: (name: string, config?: VoiceConfig) => void;
    /** a sound made from a sample, for tracks of the kind it was made for */
    onSaveTake: (take: Take) => Promise<void>;
    onDeleteUser: (id: string) => void;
    /** Generate on a clip that has notes sends the person to Develop */
    onDevelop: (track: number) => void;
  }
  let { project, store, engine, selected, onSelect, activeSlice, sampleVersion, onSlice, onLoaded, userPresets, playing, sounding, onSaveUser, onSaveTake, onDeleteUser, onDevelop }: Props = $props();

  const track = $derived(project.tracks[selected]);
  const melodic = $derived(isMelodic(track.kind));
  const audio = $derived(track.kind === 'sampler');
  const TABS: { id: SoundTab; label: string }[] = [{ id: 'sound', label: 'Sound' }, { id: 'effects', label: 'Effects' }, { id: 'create', label: 'Create' }];
  const tab = $derived(soundTab.at);
  // a tab is made when it is first opened and then only hidden: a take or a bred sound must not be lost on the way
  let seen = $state<Record<SoundTab, boolean>>({ sound: true, effects: false, create: false });
  $effect.pre(() => { seen[tab] = true; });
  const effects = $derived(track.devices.filter((d) => d.on).length + (track.lfos ?? []).filter((l) => l.on).length + (track.kind !== 'kick' && track.duck > 0 ? 1 : 0));
  function tabKey(e: KeyboardEvent) {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    soundTab.at = TABS[(TABS.findIndex((t) => t.id === tab) + by + TABS.length) % TABS.length].id;
    void tick().then(() => tabsEl?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  }
  let tabsEl: HTMLDivElement | undefined = $state();

  /** speech and vocals become a sample, so they are made on an audio track */
  const audioTrack = $derived(project.tracks.findIndex((t) => t.kind === 'sampler'));
  function goAudio() {
    if (audioTrack >= 0) { onSelect(audioTrack); return; }
    if (project.tracks.length >= MAX_TRACKS) { notify(tl('Up to {n} tracks.', { n: MAX_TRACKS })); return; }
    store.addTrack('sampler');
    onSelect(store.get().tracks.length - 1);
  }

  let chipsEl: HTMLDivElement | undefined = $state();
  // the chosen track stays in view in the one-line row
  $effect(() => {
    void selected;
    const on = chipsEl?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (chipsEl && on) chipsEl.scrollLeft = on.offsetLeft - (chipsEl.clientWidth - on.offsetWidth) / 2;
  });

  let speechOpen = $state(false);

  const fmt = (key: string) => (v: number) =>
    key === 'tune' ? `${v > 0 ? '+' : ''}${Math.round(v)} st` : `${Math.round(v * 100)}%`;
</script>

<section class="page" style:--c={trackColor(track)}>
  <!-- on a computer the tracks are at hand in the clips, the song and the mixer -->
  {#if !isDesktop()}
    <div class="chips" bind:this={chipsEl}>
      {#each project.tracks as t, i}
        <button class:sel={i === selected} onclick={() => onSelect(i)} aria-pressed={i === selected}>{t.name}</button>
      {/each}
    </div>
  {/if}
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="seg tabs" role="tablist" aria-label={tl('Sound')} bind:this={tabsEl} onkeydown={tabKey}>
    {#each TABS as t (t.id)}
      <button role="tab" class:sel={t.id === tab} aria-selected={t.id === tab} tabindex={t.id === tab ? 0 : -1} onclick={() => (soundTab.at = t.id)}>{tl(t.label)}{#if t.id === 'effects' && effects}&nbsp;· {effects}{/if}</button>
    {/each}
  </div>

  <div class="tab" role="tabpanel" aria-label={tl('Sound')} hidden={tab !== 'sound'}>
    <PlaceVoice {project} {store} track={selected} />
    {#if audio}
      <SamplerPanel {track} index={selected} {store} {engine} {activeSlice} {sampleVersion} {onSlice} {onLoaded} />
    {:else}
      <PresetBrowser {project} {store} {engine} index={selected} {userPresets} {sounding} onSave={onSaveUser} onDelete={onDeleteUser} />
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
  </div>

  {#if seen.effects}
    <div class="tab" role="tabpanel" aria-label={tl('Effects')} hidden={tab !== 'effects'}>
      <DeviceView {track} index={selected} {store} {engine} names={project.tracks.map((t) => t.name)} />
      {#if track.kind !== 'kick'}
        <details class="fold">
          <summary>{tl('Sidechain')}{#if track.duck > 0}&nbsp;<small>{Math.round(track.duck * 100)}%</small>{/if}</summary>
          <PumpPanel {project} {store} {engine} track={selected} />
        </details>
      {/if}
      <LfoView {track} index={selected} {store} />
    </div>
  {/if}

  {#if seen.create}
    <div class="tab" role="tabpanel" aria-label={tl('Create')} hidden={tab !== 'create'}>
      <h3>{tl('A new sound')}</h3>
      <PromptSound {track} index={selected} {store} {engine} {sampleVersion} {onLoaded} onSave={onSaveTake} />
      {#if canEvolve(track.kind)}
        <details class="fold" data-tour="evolve">
          <summary><span>{tl('Evolve')}<small>{tl('Breed a new sound by ear')}</small></span>{#if track.patch}&nbsp;<Icon name="dot" />{/if}</summary>
          <EvolvePanel {track} index={selected} keySig={project.key} {store} {engine} onSave={(n, cfg) => onSaveUser(n, cfg)} />
        </details>
      {/if}
      {#if !audio}
        <h3>{tl('A new part')}</h3>
        <details class="fold" data-tour="generate">
          <summary><span>{tl('Generate')}<small>{tl('Groove writes a part')}</small></span></summary>
          <GeneratePanel {project} {store} {engine} {selected} acid={false} {onDevelop} />
        </details>
        <details class="fold" data-tour="voice">
          <summary><span>{tl('Voice')}<small>{melodic ? tl('Hum a tune, get notes') : tl('Beatbox or hum, get a beat')}</small></span></summary>
          <VoicePanel {project} {store} {selected} {playing} />
        </details>
        {#if melodic}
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
        <button class="go" onclick={goAudio}>{audioTrack >= 0 ? tl('Speech and vocals: on {name}', { name: project.tracks[audioTrack].name }) : tl('Speech and vocals: add an audio track')} <Icon name="arrow-right" /></button>
      {/if}
      <!-- hidden, not removed: a recorded voice stays while another track is looked at -->
      <div class="tab" hidden={!audio}>
        <details class="fold" data-tour="speech" bind:open={speechOpen}>
          <summary><span>{tl('Text to speech')}<small>{tl('Type a phrase, a voice says it')}</small></span></summary>
          <!-- made when it is opened: the voice is computed as soon as the panel is there -->
          {#if speechOpen}<SpeechPanel {project} {store} {engine} {onLoaded} />{/if}
        </details>
        <details class="fold" data-tour="vocalfx">
          <summary><span>{tl('Vocal FX')}<small>{tl('Record a voice and shape it')}</small></span></summary>
          <VocalFxPanel {project} {store} {onLoaded} />
        </details>
      </div>
    </div>
  {/if}
</section>

<style>
  .page { background: var(--surface-1); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { gap: 6px; scroll-snap-type: x proximity; position: sticky; top: 0; z-index: 2; background: var(--surface-1); padding: 2px 0 6px; margin: 0 -2px; }
  .chips button { min-width: 64px; scroll-snap-align: center; }
  .arp { display: flex; flex-direction: column; gap: 6px; }
  .modes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  .modes button { min-width: 0; padding: 0; font-size: var(--fs-label); }
  .lbl { font-size: var(--fs-body); color: var(--text-2); display: flex; align-items: center; gap: 6px; }
  .tabs { position: sticky; top: 0; z-index: 2; flex: none; }
  .chips + .tabs { position: static; }
  .tabs button { min-height: max(26px, var(--ctl)); }
  .tab { display: flex; flex-direction: column; gap: 8px; }
  .tab[hidden] { display: none; }
  h3 { margin: 6px 0 0; font-size: var(--fs-label); font-weight: 600; color: var(--text-2); }
  h3:first-child { margin-top: 0; }
  .fold summary span { display: flex; flex-direction: column; padding: 4px 0; color: var(--text-1); }
  .go { align-self: flex-start; margin-top: 6px; padding: 0 10px; }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .fold small { color: var(--text-2); }
  .tr { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .tr button { min-width: 0; }
  .fold { border-radius: var(--r-ctl); padding: 0 8px; }
  .fold[open] { padding-bottom: 8px; }
  .fold[open] summary { margin-bottom: 4px; }
</style>
