<script lang="ts">
  import Help from './Help.svelte';
  import EqSheet from './EqSheet.svelte';
  import { openMenu } from './menu.svelte';
  import { trackMenu } from './trackmenu';
  import PumpPanel from './PumpPanel.svelte';
  import Sheet from './Sheet.svelte';
  import { PUMP_SHAPES, shapeId } from '../pump';
  import { tl } from '../i18n.svelte';
  import { onMount } from 'svelte';
  import { DUCK_RELEASE_DEFAULT, type Project } from '../model';
  import { audibleTracks } from '../engine/sequencer';
  import { START } from '../tracks';
  import type { Engine } from '../engine/engine';
  import { formatDb, holdPeak, noPeak, type PeakHold } from '../mixer';
  import { isDesktop } from './layout.svelte';
  import type { Store } from '../store/store';
  import Fader from './Fader.svelte';
  import Slider from './Slider.svelte';
  import MixHelp from './MixHelp.svelte';
  import { trackColor } from './color';

  let { project, store, engine, playing, selTrack = -1, onTrack, onFill }: { project: Project; store: Store; engine: Engine; playing: boolean; /** the track the keys act on */ selTrack?: number; onTrack?: (track: number) => void; onFill?: (track: number, scene: number) => void } = $props();
  let pumping = $state(false);
  /** the track whose EQ is open */
  let eq = $state<number | null>(null);
  const hasEq = (i: number) => project.tracks[i].devices.some((d) => d.kind === 'eq8' && d.on);

  let levels = $state<number[]>([]);
  let master = $state({ level: 0, reduction: 0 });
  /** one per track, the master last */
  let peaks = $state.raw<PeakHold[]>([]);
  const clearPeaks = () => (peaks = []);
  /** a wide screen: the faders are as tall as the window lets them */
  const dense = $derived(isDesktop());
  onMount(() => {
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      levels = engine.levels();
      master = engine.master();
      const now = performance.now();
      const read = engine.peaks();
      const all = [...read.tracks, read.master];
      // another track list: what was held belongs to other strips
      const held = peaks.length === all.length ? peaks : [];
      peaks = all.map((db, i) => holdPeak(held[i] ?? noPeak(), db, now, now - last));
      last = now;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); mq.removeEventListener('change', on); };
  });

  let narrow = $state(false);
  let page = $state(0);
  const PER_PAGE = 4;
  const pages = $derived(narrow ? Math.ceil(project.tracks.length / PER_PAGE) : 1);
  const shown = $derived(Math.min(page, pages - 1));
  const cols = $derived(narrow ? project.tracks.map((_, i) => i).slice(shown * PER_PAGE, shown * PER_PAGE + PER_PAGE) : project.tracks.map((_, i) => i));

  const ms = (v: number) => `${Math.round(v * 1000)} ${tl('ms')}`;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const pan = (v: number) => (Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`);
  // the right button on a strip
  function stripMenu(e: MouseEvent, i: number) {
    if (!dense) return;
    trackMenu(e, store, i, { more: [
      'line',
      { name: tl('Volume to 0 dB'), icon: 'reset', run: () => store.setMix(i, 'vol', 0) },
      { name: tl('Pan to the middle'), icon: 'reset', off: Math.abs(project.tracks[i].pan) < 0.001, run: () => store.setMix(i, 'pan', 0) },
    ] });
  }
  function masterMenu(e: MouseEvent) {
    if (!dense) return;
    openMenu(e, 'Master', [
      { name: tl('Volume to 0 dB'), icon: 'reset', run: () => store.setMaster(0) },
      { name: tl('Glue'), on: !!project.glue, run: () => store.setGlue(!project.glue) },
      { name: tl('Sidechain curve'), icon: 'wave', run: () => (pumping = true) },
    ]);
  }
  const color = (i: number) => trackColor(project.tracks[i]);
  const heard = $derived(audibleTracks(project));
</script>

{#snippet peak(p: PeakHold | undefined, name: string)}
  <button class="peak" class:over={(p?.max ?? -Infinity) >= 0} onclick={clearPeaks} aria-label={tl('Peak {name}: start over', { name })} title={tl('Highest peak in dB. Click to start over.')}>{formatDb(p?.max ?? -Infinity)}</button>
{/snippet}

<section class="page" class:dense data-tour="mixer">
  {#if pages > 1}
    <div class="pager" role="tablist" aria-label={tl('Tracks')}>
      {#each Array.from({ length: pages }) as _, i}
        <button role="tab" class:sel={i === shown} aria-selected={i === shown} onclick={() => (page = i)}>{i * PER_PAGE + 1}–{Math.min(project.tracks.length, i * PER_PAGE + PER_PAGE)}</button>
      {/each}
    </div>
  {/if}

  <MixHelp {project} {store} {engine} {playing} {onFill} />

  <div class="board" style:--n={cols.length}>
    {#each cols as i}
      {@const t = project.tracks[i]}
      <div class="strip" class:quiet={!heard[i]} style:--c={color(i)} role="presentation" oncontextmenu={(e) => stripMenu(e, i)}>
        {#if onTrack}<button class="name pick" class:cur={i === selTrack} aria-pressed={i === selTrack} title={t.name} onclick={() => onTrack(i)}>{t.name}</button>
        {:else}<span class="name" title={t.name}>{t.name}</span>{/if}
        {@render peak(peaks[i], t.name)}
        <Fader height={dense ? 'fill' : 200} peak={peaks[i]?.line} label={tl('Volume {name}', { name: t.name })} value={t.vol} level={levels[i] ?? 0} color={color(i)} onChange={(v) => store.setMix(i, 'vol', v)} />
        <button class="db" aria-label={tl('{name}: reset to 0 dB', { name: t.name })} onclick={() => store.setMix(i, 'vol', 0)}>{formatDb(t.vol)}</button>
        <div class="ms">
          <button class="m" class:on={t.muted} onclick={() => store.toggleMute(i)} aria-pressed={t.muted} aria-label={`Mute ${t.name}`}>M</button>
          <button class="s" class:on={t.solo} onclick={() => store.toggleSolo(i)} aria-pressed={t.solo} aria-label={`Solo ${t.name}`}>S</button>
        </div>
        <button class="eq" class:used={hasEq(i)} aria-label={tl('EQ {name}', { name: t.name })} onclick={() => (eq = i)}>EQ</button>
        <label class="knob"><span><b>{tl('Pan')}</b> {pan(t.pan)}</span><input class="mid" type="range" min="-1" max="1" step="0.05" value={t.pan} data-reset="0" aria-label={tl('Pan {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'pan', +e.currentTarget.value)} /></label>
        <label class="knob"><span><b>{tl('Delay')}</b> {pct(t.sendA)}</span><input type="range" min="0" max="1" step="0.01" value={t.sendA} data-reset={START[t.kind].a} aria-label={tl('Delay {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'sendA', +e.currentTarget.value)} /></label>
        <label class="knob"><span><b>{tl('Reverb')}</b> {pct(t.sendB)}</span><input type="range" min="0" max="1" step="0.01" value={t.sendB} data-reset={START[t.kind].b} aria-label={tl('Reverb {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'sendB', +e.currentTarget.value)} /></label>
        {#if t.kind !== 'kick'}
          <label class="knob" title={tl('Sidechain: how far the kick pushes this track down')}><span><b>Duck</b> {pct(t.duck)}</span><input type="range" min="0" max="1" step="0.01" value={t.duck} data-reset={START[t.kind].duck} aria-label={tl('Sidechain {name}', { name: t.name })} oninput={(e) => store.setDuck(i, +e.currentTarget.value)} /></label>
        {:else}
          <div class="knob"></div>
        {/if}
      </div>
    {/each}

    <div class="strip master" role="presentation" oncontextmenu={masterMenu}>
      <span class="name">Master</span>
      {@render peak(peaks[project.tracks.length], 'Master')}
      <Fader height={dense ? 'fill' : 200} peak={peaks[project.tracks.length]?.line} label={tl('Master volume')} value={project.master} level={master.level} onChange={(v) => store.setMaster(v)} />
      <button class="db" aria-label={tl('Master: reset to 0 dB')} onclick={() => store.setMaster(0)}>{formatDb(project.master)}</button>
      <!-- level with the EQ keys of the tracks -->
      <div class="eq" aria-hidden="true"></div>
      <div class="gr" aria-label={tl('Compressor gain reduction')}>GR {master.reduction.toFixed(1)}</div>
      <div class="knob"><button class="glue" class:on={project.glue} aria-pressed={!!project.glue} title={tl('Warmth, mono lows and a room reverb for the whole mix')} onclick={() => store.setGlue(!project.glue)}>{tl('Glue')}</button></div>
      {#if dense}
        <!-- the rows the tracks have and the master has not: its fader stays level with theirs -->
        <div class="knob"></div><div class="knob"></div>
        <label class="knob" title={project.pump ? tl('The curve sets how the sound comes back') : tl('Sidechain: release')}><span><b>{tl('Release')}</b> {ms(project.duckRelease)}</span><input type="range" min="0.05" max="0.5" step="0.01" disabled={!!project.pump} value={project.duckRelease} data-reset={DUCK_RELEASE_DEFAULT} aria-label={tl('Sidechain: release')} oninput={(e) => store.setDuckRelease(+e.currentTarget.value)} /></label>
      {/if}
    </div>
  </div>

  {#if !dense && !project.pump}
  <div class="global">
    <Slider label={tl('Sidechain: release')} value={project.duckRelease} reset={DUCK_RELEASE_DEFAULT} min={0.05} max={0.5} step={0.01} format={ms} onChange={(v) => store.setDuckRelease(v)} />
  </div>
  {/if}
  <button class="curve" onclick={() => (pumping = true)}>{tl('Sidechain curve')} · {project.pump ? tl(PUMP_SHAPES.find((s) => s.id === shapeId(project.pump))?.label ?? 'Drawn') : tl('Plain')} ›</button>
  {#if pumping}<Sheet title={tl('Sidechain')} onClose={() => (pumping = false)}><PumpPanel {project} {store} {engine} /></Sheet>{/if}
  {#if eq !== null && project.tracks[eq]}<EqSheet {project} {store} {engine} track={eq} onTrack={(t) => (eq = t)} onClose={() => (eq = null)} />{/if}
  <Help article="mixer" text={tl('The number over a fader is its highest peak in dB: tap it to start over. Double-click a fader, or tap the number under it, to return it to 0 dB. Double-click a slider for its default; hold Shift for fine moves.')} />
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 6px; }
  .pager { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2px; }
  .board { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)) minmax(0, 1fr); gap: 2px; border-radius: var(--r-panel); overflow: hidden; }
  /* on a computer the master is wider: its release is written out in full */
  .dense .board { grid-template-columns: repeat(var(--n), minmax(0, 1fr)) minmax(116px, 1.3fr); }
  .strip { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 4px 2px; background: var(--surface-1); }
  .master { background: var(--surface-2); --key: var(--surface-3); --c: var(--text-2); }
  .name { font-size: var(--fs-label); font-weight: 600; line-height: 20px; height: 20px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c); }
  button.pick { min-height: 20px; padding: 0 4px; border: 0; border-radius: var(--r-cell); background: transparent; }
  button.pick.cur { background: color-mix(in srgb, var(--c) 30%, var(--surface-1)); color: var(--text-1); }
  .db { padding: 0; font: 500 var(--fs-caption) var(--mono); letter-spacing: -.04em; }
  .peak { min-height: 24px; padding: 0; background: transparent; font: 500 var(--fs-caption) var(--mono); letter-spacing: -.04em; color: var(--text-2); }
  .peak.over { background: var(--record); color: var(--on-record); font-weight: 700; }
  .ms { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .ms button { min-width: 0; padding: 0; }
  /* a phone column is too narrow for two 44px buttons side by side */
  @media (max-width: 759px) { .ms { grid-template-columns: 1fr; } }
  .eq { min-width: 0; min-height: var(--ctl); padding: 0; }
  /* a lit key is a switch; this one opens a window, so an EQ at work shows as a line in the track's colour */
  .eq.used { box-shadow: inset 0 -3px 0 var(--c); }
  .glue { min-width: 0; padding: 0; font-size: var(--fs-label); overflow: hidden; text-overflow: ellipsis; }
  .knob { display: flex; flex-direction: column; height: 76px; min-width: 0; }
  .knob span { font-size: var(--fs-label); line-height: 16px; text-align: center; color: var(--text-2); white-space: nowrap; overflow: hidden; }
  /* name over value: side by side they do not fit a tablet's or a phone's column */
  .knob b { font-weight: 400; display: block; overflow: hidden; text-overflow: ellipsis; }
  .page.dense { flex: 1 0 auto; }
  .dense .board { flex: 1 0 auto; }
  .dense .strip { padding: 4px 8px; }
  /* silenced by its own M or by another track's S */
  .quiet > :global(.fader), .quiet .name, .quiet .knob { opacity: .45; }
  .dense .knob { height: 44px; }
  .dense .knob span { line-height: 20px; display: flex; justify-content: space-between; gap: 4px; }
  /* on a computer it is a key among others, not a bar across the screen */
  .dense .curve { align-self: flex-start; }
  .dense .gr { height: var(--ctl); line-height: var(--ctl); }
  .gr { font: 500 var(--fs-caption) var(--mono); letter-spacing: -.04em; text-align: center; color: var(--text-2); }
  .global { background: var(--surface-1); border-radius: var(--r-panel); padding: 4px 8px; display: flex; flex-direction: column; gap: 2px; }
</style>
