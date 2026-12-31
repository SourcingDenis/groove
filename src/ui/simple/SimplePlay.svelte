<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine, PerfMode, PlayPosition } from '../../engine/engine';
  import { queuedSceneOf } from '../../engine/sequencer';
  import { hasKeys, padColumns, padsOf, pianoKeys, type Pad } from '../../live/pads';
  import type { Performer } from '../../live/perform';
  import type { Project } from '../../model';
  import { pitchClassName, SCALES } from '../../notes';
  import { columnMuted, columnSolo, usedScenes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import { trackColor } from '../color';
  import HoldRow from '../HoldRow.svelte';
  import { Motion, motionSupported } from '../motion.svelte';
  import MuteScenes from '../MuteScenes.svelte';
  import { PERF_MODES, perfHand } from '../perf';
  import Keys from '../surface/Keys.svelte';
  import PadGrid from '../surface/PadGrid.svelte';
  import XYPad from '../XYPad.svelte';
  import { colLabel } from './names';

  /** Playing by hand: one instrument on the whole screen, as pads or keys, the effects under one finger, and the scenes. */
  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    performer: Performer;
    pos: PlayPosition;
    playing: boolean;
    /** the instrument under the fingers; the kit is always one */
    col: Column;
    /** all of them, the drums as one */
    cols: Column[];
    octave: number;
    onOctave: (o: number) => void;
  }
  let { project, store, engine, performer, pos, playing, col, cols, octave, onOctave }: Props = $props();

  type Mode = 'pads' | 'keys' | 'xy' | 'scenes';
  let chosen = $state<Mode>('pads');
  const track = $derived(col.tracks[0]);
  const keyed = $derived(hasKeys(project, track));
  // drums and slices have no keyboard: they stay on their pads until something with notes is played
  const mode = $derived<Mode>(chosen === 'keys' && !keyed ? 'pads' : chosen);
  const MODES = $derived<{ id: Mode; label: string }[]>([
    { id: 'pads', label: 'Pads' }, ...(keyed ? [{ id: 'keys' as const, label: 'Keys' }] : []), { id: 'xy', label: 'XY' }, { id: 'scenes', label: 'Scenes' },
  ]);

  // --- pads and keys ---
  const pads = $derived(padsOf(project, track, octave));
  // a phone on its side has room for two octaves in a row
  let width = $state(0);
  let height = $state(0);
  const wide = $derived(width > height * 1.3);
  const octaves = $derived(wide ? [[...pianoKeys(project.key, octave), ...pianoKeys(project.key, octave + 1, true)]] : [pianoKeys(project.key, octave), pianoKeys(project.key, octave + 1)]);
  const notes = (p: Pad) => (p.notes.length ? p.notes : undefined);
  // the instruments on screen are made ready before the first touch
  const ready = $derived(col.tracks.join());
  $effect(() => {
    performer.expect(ready.split(',').map(Number));
    return () => performer.expect([]);
  });
  onDestroy(() => performer.upAll('ptr:'));

  // the kit glows as it plays: the meters are read once per frame, for the first pad
  let meters: number[] = [];
  function glow(i: number) {
    if (i === 0) meters = playing ? engine.levels() : [];
    return Math.max(0, ((meters[pads[i]?.track] ?? 0) - 0.55) / 0.45) ** 1.5;
  }

  // --- the effect pad, and the phone itself as one ---
  let fx = $state<PerfMode>('filter');
  // svelte-ignore state_referenced_locally
  const perf = perfHand(engine, () => fx);
  const move = (x: number, y: number, on: boolean) => void perf(x, y, on);
  // svelte-ignore state_referenced_locally
  const motion = new Motion(store, performer, () => track, move);
  onDestroy(() => motion.destroy());

  // --- scenes ---
  const rows = $derived(Math.min(project.patterns.length, Math.max(8, (usedScenes(project).at(-1) ?? 0) + 1)));
  const used = $derived(new Set(usedScenes(project)));
  const waiting = $derived(playing ? queuedSceneOf(pos.tracks.map((t) => ({ clip: t.clip, started: 0, queued: t.queued }))) : null);
  const sounds = (s: number) => playing && pos.tracks.some((t) => t.clip === s);
  function mute(c: Column) {
    const to = !columnMuted(project, c);
    for (const t of c.tracks) if (project.tracks[t].muted !== to) store.toggleMute(t);
  }
  function solo(c: Column) {
    const to = !columnSolo(project, c);
    for (const t of c.tracks) if (project.tracks[t].solo !== to) store.toggleSolo(t);
  }
</script>

<section class="play" data-tour="simple-surface" class:wide bind:clientWidth={width} bind:clientHeight={height} style:--c={trackColor(col)}>
  <div class="top">
    <div class="seg" role="tablist" aria-label={tl('What to play')}>
      {#each MODES as m (m.id)}<button role="tab" class:sel={mode === m.id} aria-selected={mode === m.id} onclick={() => (chosen = m.id)}>{tl(m.label)}</button>{/each}
    </div>
    {#if keyed && (mode === 'pads' || mode === 'keys')}
      <div class="octs">
        <button class="ic oct" onclick={() => onOctave(Math.max(0, octave - 1))} disabled={octave <= 0} aria-label={tl('Octave down')}>−</button>
        <button class="ic oct" onclick={() => onOctave(Math.min(7, octave + 1))} disabled={octave >= 7} aria-label={tl('Octave up')}>+</button>
      </div>
    {/if}
  </div>

  {#if mode === 'pads'}
    {#key `${col.id}:${pads.length}`}
      <PadGrid label={tl('Pads: {name}', { name: colLabel(col) })} cols={padColumns(pads.length, width > height * 2)}
        pads={pads.map((p) => ({ id: p.id, label: tl(p.label), color: trackColor(project.tracks[p.track]), tonic: p.tonic }))}
        level={col.kind === 'beat' || col.tracks.length > 1 ? glow : undefined}
        onDown={(finger, i, vel) => performer.down(finger, pads[i].track, notes(pads[i]), vel)} onUp={(finger) => performer.up(finger)}
        onHit={(i) => performer.hit(pads[i].track, notes(pads[i]))} />
    {/key}
    {#if project.tracks[track].kind === 'sampler' && !project.tracks[track].sample}
      <p class="hint">{tl('Track “{name}” has no sample yet — load one on the Sound tab.', { name: project.tracks[track].name })}</p>
    {/if}
  {:else if mode === 'keys'}
    <Keys {octaves} color={trackColor(col)} label={tl('Keyboard in {key}', { key: project.key.scale === 'chromatic' ? tl('All notes') : `${pitchClassName(project.key.root)} ${tl(SCALES[project.key.scale].label)}` })}
      onDown={(finger, note, vel) => performer.down(finger, track, [note], vel)} onUp={(finger) => performer.up(finger)} onHit={(note) => performer.hit(track, [note])} />
  {:else if mode === 'xy'}
    <div class="xy">
    <div class="seg" role="group" aria-label={tl('Effect')}>
      {#each PERF_MODES as m}<button class:sel={fx === m.id} aria-pressed={fx === m.id} onclick={() => (fx = m.id)}>{tl(m.label)}</button>{/each}
    </div>
    <XYPad fill hint={tl(PERF_MODES.find((m) => m.id === fx)!.hint)} at={motion.on && motion.tilt ? motion.dot : null} onChange={move} />
    {#if motionSupported}
      <div class="tilt">
        <div class="seg" role="group" aria-label={tl('What moves it')}>
          <button class:sel={!motion.on} aria-pressed={!motion.on} onclick={() => motion.disable()}>{tl('Finger')}</button>
          <button class:sel={motion.on} aria-pressed={motion.on} onclick={() => void motion.enable()}>{tl('Tilt')}</button>
        </div>
        {#if motion.on}
          <button class:sel={motion.knock} aria-pressed={motion.knock} onclick={() => (motion.knock = !motion.knock)}>{motion.flash || tl('Knock')}</button>
          <button class:sel={motion.shake} aria-pressed={motion.shake} onclick={() => (motion.shake = !motion.shake)}>{tl('Shake')}</button>
          <button class="ic" onclick={() => motion.calibrate()} aria-label={tl('Calibrate')}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v5M12 16v5M3 12h5M16 12h5M12 11.500a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1z" /></svg></button>
        {/if}
      </div>
      {#if motion.status}<p class="err" role="alert">{motion.status}</p>{/if}
    {/if}
    </div>
  {:else}
    <div class="scroll">
      <div class="scenes" role="group" aria-label={tl('Scenes')}>
        {#each Array.from({ length: rows }, (_, i) => i) as s}
          <button class:used={used.has(s)} class:live={sounds(s)} class:queued={waiting === s} disabled={!used.has(s)} onclick={() => engine.launchScene(s, true)} aria-label={tl('Play scene {n}', { n: s + 1 })}><span class="num">{s + 1}</span></button>
        {/each}
      </div>
      <div class="mutes">
        {#each cols as c (c.id)}
          {@const off = columnMuted(project, c)}
          <div class="mute" class:off style:--c={trackColor(c)}>
            <button class="name" aria-pressed={off} onclick={() => mute(c)} aria-label={tl('Mute {name}', { name: colLabel(c) })}>{colLabel(c)}</button>
            <button class:on={columnSolo(project, c)} aria-pressed={columnSolo(project, c)} onclick={() => solo(c)} aria-label={tl('Solo {name}', { name: colLabel(c) })}>S</button>
          </div>
        {/each}
      </div>
      <h2>{tl('Mute scenes')}</h2>
      <MuteScenes {project} {store} {engine} pos={pos.pos} />
      <p class="hint">{tl('Empty — save the current mutes · full — apply from the next bar · hold — erase.')}</p>
    </div>
  {/if}

  {#if mode !== 'scenes'}<div class="hold"><HoldRow {engine} /></div>{/if}
</section>

<style>
  .play { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; padding: 0 8px 8px; --hold: 44px; }
  .top, .tilt { flex: 0 0 auto; display: flex; gap: 6px; }
  .xy { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
  .top .seg { flex: 1 1 auto; }
  .seg > button { min-height: 40px; }
  /* four words beside the octave keys: each takes the width it needs */
  .top .seg > button { flex: 1 1 auto; padding: 0 4px; }
  .octs { flex: 0 0 auto; display: flex; gap: 6px; }
  .oct { flex: 0 0 44px; font-size: var(--fs-display); }
  .tilt .seg { flex: 1 1 auto; }
  .tilt > button { flex: 0 1 auto; min-width: 44px; padding: 0 10px; }
  .tilt svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .hold { flex: 0 0 auto; }
  .scroll { flex: 1 1 0; min-height: 0; overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 8px; }
  .scenes { flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .scenes button { min-height: 64px; min-width: 0; }
  .scenes button:not(.used) { background: var(--surface-1); }
  .scenes .num { font-size: var(--fs-value); }
  .scenes .live { background: var(--now); color: var(--on-now); }
  .scenes .queued { box-shadow: inset 0 0 0 3px var(--now); animation: blink .5s steps(2, jump-none) infinite; }
  @keyframes blink { 50% { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) { .scenes .queued { animation: none; } }
  .mutes { flex: 0 0 auto; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .mute { display: grid; grid-template-columns: minmax(0, 1fr) 44px; gap: 4px; }
  .mute button { min-width: 0; min-height: 48px; }
  /* what sounds is in its colour, what is muted goes dark */
  .name { background: color-mix(in srgb, var(--c) 30%, var(--surface-1)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .off .name { background: var(--surface-1); color: var(--text-2); text-decoration: line-through; }
  h2 { margin: 8px 0 0; font-size: var(--fs-label); font-weight: 400; color: var(--text-2); }

  /* sideways everything that is not a pad stands in a column at the left */
  .wide { display: grid; grid-template: auto minmax(0, 1fr) / 116px minmax(0, 1fr); gap: 8px; }
  .wide .top { flex-direction: column; }
  .wide .top .seg { flex-direction: column; }
  .wide .top .seg > button { min-height: 40px; }
  .wide .oct { flex: 1 1 0; }
  .wide > :global(.pads), .wide > :global(.keys), .wide > .scroll, .wide > .xy { grid-area: 1 / 2 / 3 / 3; }
  .wide .hold { grid-area: 2 / 1; align-self: end; }
  /* the narrow column takes the four holds two by two */
  .wide .hold :global(.reps) { grid-template-columns: 1fr 1fr; }
</style>
