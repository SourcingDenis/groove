<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import type { Engine, TrackState } from '../../engine/engine';
  import { STOP } from '../../engine/sequencer';
  import { formatDb, FADER_MAX, FADER_MIN } from '../../mixer';
  import { CLIP_COLORS, MACROS, type Project, type SoundParams } from '../../model';
  import { chordName, noteName } from '../../notes';
  import { KITS, macroDefaults, shelvesOf } from '../../presets';
  import { armedScene, beatsLeft, clipsIn, isKit, laneOf, sounding, type Unit } from '../../rack';
  import { atLevel, balanceOf, columnMuted, columnSolo, columnVol } from '../../simple';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import KindIcon from '../simple/KindIcon.svelte';
  import Display from './Display.svelte';
  import Knob from './Knob.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    unit: Unit;
    /** the tracks as they play; empty when nothing does */
    states: TrackState[];
    g: number;
    /** scenes the device's Play looks at first */
    prefer: number[];
    onEdit: (track: number, scene: number) => void;
  }
  let { project, store, engine, unit, states, g, prefer, onEdit }: Props = $props();

  const kit = $derived(isKit(unit));
  const label = $derived(unit.kind === 'beat' ? tl(unit.name) : unit.name);
  const st = $derived(unit.tracks.map((t) => states[t]));
  const live = $derived(st.some((s) => s?.clip != null));
  const has = $derived(clipsIn(project, unit));
  const armed = $derived(armedScene(project, unit, prefer));
  const lanes = $derived(unit.tracks.map((t, i) => laneOf(project, t, st[i], armed)));
  /** the drums may play clips of different lengths: the display counts the longest */
  const lead = $derived(lanes.reduce((a, b) => (b.at >= 0 === a.at >= 0 ? b.bars > a.bars : b.at >= 0) ? b : a));
  const queued = $derived(st.find((s) => s?.queued != null && s.queued !== STOP)?.queued ?? null);
  const stopping = $derived(live && queued === null && st.some((s) => s?.clip != null && s.queued === STOP));
  const notes = $derived(kit ? [] : sounding(project, lanes[0]));
  const muted = $derived(columnMuted(project, unit));
  const solo = $derived(columnSolo(project, unit));

  const launch = (s: number) => { for (const t of unit.tracks) engine.launchClip(t, s); };
  function run() {
    if (live && !stopping) for (const t of unit.tracks) engine.stopTrack(t);
    // pressed again before it stopped: it stays
    else launch(live ? lead.scene : armed);
  }

  // --- sound ---
  const track = $derived(project.tracks[unit.tracks[0]]);
  const own = $derived(!!track.patch || (track.kind !== 'sampler' && !!track.sample));
  const kitNow = $derived(KITS.find((k) => unit.tracks.some((t) => project.tracks[t].preset === k.id && !project.tracks[t].patch && !project.tracks[t].sample))?.id ?? '');
  const macros = $derived(kit ? [] : MACROS[track.kind].filter((m) => m.key !== 'tune'));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  /** the drums keep their balance, also after a trip to the bottom, where it cannot be read from the faders any more */
  let balance: number[] = [];
  const grab = () => { if (columnVol(project, unit) > FADER_MIN || balance.length !== unit.tracks.length) balance = balanceOf(unit.tracks.map((t) => project.tracks[t].vol), FADER_MIN); };
  const setVol = (db: number) => store.setVols(atLevel(balance, db, FADER_MIN).map((vol, i) => ({ track: unit.tracks[i], vol })));
  function mute() { const to = !muted; for (const t of unit.tracks) if (project.tracks[t].muted !== to) store.toggleMute(t); }
  function soloed() { const to = !solo; for (const t of unit.tracks) if (project.tracks[t].solo !== to) store.toggleSolo(t); }
</script>

<section class="unit" class:live class:muted data-unit={unit.id} aria-label={label} style:--c={`var(--clip-${unit.color % CLIP_COLORS})`}>
  <div class="plate">
    <div class="name"><KindIcon kind={unit.kind} preset={track.preset} size={18} /><b title={label}>{label}</b><i class="lamp" data-lamp></i></div>
    {#if kit}
      <select aria-label={tl('Kit (all drums)')} value={kitNow} onchange={(e) => store.applyKit(e.currentTarget.value)}>
        {#if !kitNow}<option value="" disabled>{tl('own sound')}</option>{/if}
        {#each KITS as k}<option value={k.id}>{k.name}</option>{/each}
      </select>
    {:else if track.kind === 'sampler'}
      <span class="sample">{track.sampleName || '—'}</span>
    {:else}
      <select aria-label={`${tl('Sound')}: ${label}`} value={own ? '' : track.preset} onchange={(e) => store.setPreset(unit.tracks[0], e.currentTarget.value)}>
        {#if own}<option value="" disabled>{track.sampleName || tl('own sound')}</option>{/if}
        {#each shelvesOf(track.kind) as shelf (shelf.label)}
          {#if shelf.label}<optgroup label={tl(shelf.label)}>{#each shelf.presets as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</optgroup>
          {:else}{#each shelf.presets as p (p.id)}<option value={p.id}>{p.name}</option>{/each}{/if}
        {/each}
      </select>
    {/if}
    <div class="lcd">
      {#if queued !== null && queued !== lead.scene || queued !== null && !live}<span class="next">→ {queued + 1}</span><span>{tl('beats left: {n}', { n: beatsLeft(g, project.quant) })}</span>
      {:else if stopping}<span class="next"><Icon name="stop" size={10} /></span><span>{tl('beats left: {n}', { n: beatsLeft(g, project.quant) })}</span>
      {:else}<span>{tl('Bar')} {lead.at < 0 ? '–' : lead.bar + 1}/{lead.bars}</span><span class="now">{notes.length ? (chordName(notes) ?? notes.slice(0, 3).map(noteName).join(' ')) : ''}</span>{/if}
    </div>
  </div>

  <button class="run" class:on={live} class:wait={stopping || queued !== null} aria-pressed={live} aria-label={live ? tl('Stop {name}', { name: label }) : tl('Play {name}', { name: label })} onclick={run}>
    <Icon name={live ? 'stop' : 'play'} size={20} />
  </button>

  <Display {project} {unit} {lanes} onMute={(t) => store.toggleMute(t)} />

  <div class="bank" role="group" aria-label={tl('Clips')}>
    {#each has as clip, s}
      {@const on = st.some((x) => x?.clip === s)}
      <button class:on class:armed={!live && s === armed} class:wait={queued === s && !on} disabled={!clip} aria-pressed={on} aria-label={`${label}, ${project.patterns[s].name}`} title={`${s + 1} · ${project.patterns[s].name}`} onclick={() => launch(s)}>{s + 1}</button>
    {/each}
  </div>

  <div class="knobs">
    <Knob label={tl('Volume')} name={tl('Volume {name}', { name: label })} value={columnVol(project, unit)} min={FADER_MIN} max={FADER_MAX} step={0.1} reset={0} db format={(v) => `${formatDb(v)} dB`} onGrab={grab} onChange={setVol} />
    {#each macros as m (m.key)}
      <Knob label={tl(m.label)} name={`${tl(m.label)}: ${label}`} value={track.params[m.key as keyof SoundParams]} min={m.min} max={m.max} step={m.step} reset={macroDefaults(track)[m.key]} format={pct} onChange={(v) => store.setParam(unit.tracks[0], m.key, v)} />
    {/each}
  </div>
  <div class="ms">
    <button class:on={muted} aria-pressed={muted} aria-label={tl('Mute {name}', { name: label })} title={tl('Mute {name}', { name: label })} onclick={mute}>M</button>
    <button class:on={solo} aria-pressed={solo} aria-label={tl('Solo {name}', { name: label })} title={tl('Solo {name}', { name: label })} onclick={soloed}>S</button>
    <button aria-label={`${tl('Edit')}: ${label}`} title={tl('Edit')} onclick={() => onEdit((lanes.find((l) => clipsIn(project, { ...unit, tracks: [l.track] })[lead.scene]) ?? lead).track, lead.scene)}><Icon name="pencil" size={14} /></button>
  </div>
</section>

<style>
  .unit { background: color-mix(in srgb, var(--c) 9%, var(--surface-1)); }
  .plate { display: flex; flex-direction: column; justify-content: space-between; gap: 3px; min-width: 0; }
  .name { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--c); }
  .name b { color: var(--text-1); font-size: var(--fs-title); line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lamp { width: 10px; height: 10px; margin-left: auto; flex: none; border-radius: 50%; background: var(--c); opacity: .18; }
  select, .sample { width: 100%; min-height: 22px; font-size: var(--fs-caption); }
  .sample { line-height: 22px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); }
  .next { color: var(--now); font-weight: 700; }
  .now { font-weight: 700; }

  .run { align-self: center; justify-self: center; width: 48px; height: 48px; padding: 0; display: grid; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--c) 28%, var(--key)); color: var(--text-1); }
  .run.on { background: var(--c); color: var(--on-track); }

  .knobs { display: flex; align-items: center; justify-content: flex-start; }
  .ms { display: flex; flex-direction: column; justify-content: center; gap: 2px; }
  .ms button { min-height: 22px; min-width: 24px; padding: 0; font-size: var(--fs-caption); font-weight: 700; }
</style>
