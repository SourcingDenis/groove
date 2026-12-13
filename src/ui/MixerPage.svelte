<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { onMount } from 'svelte';
  import { CLIP_COLORS, type Project } from '../model';
  import type { Engine } from '../engine/engine';
  import { formatDb } from '../mixer';
  import type { Store } from '../store/store';
  import Fader from './Fader.svelte';
  import Slider from './Slider.svelte';

  let { project, store, engine }: { project: Project; store: Store; engine: Engine } = $props();

  let levels = $state<number[]>([]);
  let master = $state({ level: 0, reduction: 0 });
  onMount(() => {
    metro = engine.metronome;
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      levels = engine.levels();
      master = engine.master();
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); mq.removeEventListener('change', on); };
  });

  let metro = $state(false);
  let narrow = $state(false);
  let page = $state(0);
  const PER_PAGE = 4;
  const pages = $derived(narrow ? Math.ceil(project.tracks.length / PER_PAGE) : 1);
  const shown = $derived(Math.min(page, pages - 1));
  const cols = $derived(narrow ? project.tracks.map((_, i) => i).slice(shown * PER_PAGE, shown * PER_PAGE + PER_PAGE) : project.tracks.map((_, i) => i));

  const ms = (v: number) => `${Math.round(v * 1000)} ${tl('ms')}`;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const pan = (v: number) => (Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`);
  const color = (i: number) => `var(--clip-${project.tracks[i].color % CLIP_COLORS})`;
</script>

<section class="page" data-tour="mixer">
  {#if pages > 1}
    <div class="pager" role="tablist" aria-label={tl('Tracks')}>
      {#each Array.from({ length: pages }) as _, i}
        <button role="tab" class:sel={i === shown} aria-selected={i === shown} onclick={() => (page = i)}>{i * PER_PAGE + 1}–{Math.min(project.tracks.length, i * PER_PAGE + PER_PAGE)}</button>
      {/each}
    </div>
  {/if}

  <div class="board" style:--n={cols.length}>
    {#each cols as i}
      {@const t = project.tracks[i]}
      <div class="strip" style:--c={color(i)}>
        <span class="name" title={t.name}>{t.name}</span>
        <Fader label={tl('Volume {name}', { name: t.name })} value={t.vol} level={levels[i] ?? 0} color={color(i)} onChange={(v) => store.setMix(i, 'vol', v)} />
        <button class="db" aria-label={tl('{name}: reset to 0 dB', { name: t.name })} onclick={() => store.setMix(i, 'vol', 0)}>{formatDb(t.vol)}</button>
        <div class="ms">
          <button class="m" class:active={t.muted} onclick={() => store.toggleMute(i)} aria-pressed={t.muted} aria-label={`Mute ${t.name}`}>M</button>
          <button class="s" class:active={t.solo} onclick={() => store.toggleSolo(i)} aria-pressed={t.solo} aria-label={`Solo ${t.name}`}>S</button>
        </div>
        <label class="knob"><span>{tl('Pan')} {pan(t.pan)}</span><input type="range" min="-1" max="1" step="0.05" value={t.pan} aria-label={tl('Pan {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'pan', +e.currentTarget.value)} /></label>
        <label class="knob"><span>A {pct(t.sendA)}</span><input type="range" min="0" max="1" step="0.01" value={t.sendA} aria-label={tl('Delay {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'sendA', +e.currentTarget.value)} /></label>
        <label class="knob"><span>B {pct(t.sendB)}</span><input type="range" min="0" max="1" step="0.01" value={t.sendB} aria-label={tl('Reverb {name}', { name: t.name })} oninput={(e) => store.setMix(i, 'sendB', +e.currentTarget.value)} /></label>
        {#if t.kind !== 'kick'}
          <label class="knob"><span>Duck {pct(t.duck)}</span><input type="range" min="0" max="1" step="0.01" value={t.duck} aria-label={tl('Sidechain {name}', { name: t.name })} oninput={(e) => store.setDuck(i, +e.currentTarget.value)} /></label>
        {:else}
          <div class="knob"></div>
        {/if}
      </div>
    {/each}

    <div class="strip master">
      <span class="name">Master</span>
      <Fader label={tl('Master volume')} value={project.master} level={master.level} onChange={(v) => store.setMaster(v)} />
      <button class="db" aria-label={tl('Master: reset to 0 dB')} onclick={() => store.setMaster(0)}>{formatDb(project.master)}</button>
      <div class="gr" aria-label={tl('Compressor gain reduction')}>GR {master.reduction.toFixed(1)}</div>
    </div>
  </div>

  <div class="global">
    <Slider label={tl('Swing')} value={project.swing} min={0} max={0.6} step={0.01} format={pct} onChange={(v) => store.setSwing(v)} />
    <Slider label={tl('Sidechain: release')} value={project.duckRelease} min={0.05} max={0.5} step={0.01} format={ms} onChange={(v) => store.setDuckRelease(v)} />
    <button class="clk" class:active={metro} onclick={() => { metro = !metro; engine.metronome = metro; }} aria-pressed={metro}>{tl('Metronome')}</button>
  </div>
  <p class="hint">{tl('A — delay, B — reverb. Tap the number under a fader to return it to 0 dB.')}</p>
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 6px; }
  .pager { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2px; }
  .pager button { min-height: var(--ctl); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .board { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)) minmax(0, 1fr); gap: 2px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 2px; }
  .strip { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 4px 2px; background: var(--surface-2); border-top: 4px solid var(--c, var(--border)); }
  .master { border-top-color: var(--text-1); }
  .name { font-size: var(--fs-label); line-height: 20px; height: 20px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .db { min-height: var(--ctl); padding: 0; font-size: var(--fs-body); font-variant-numeric: tabular-nums; }
  .ms { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .ms button { min-width: 0; padding: 0; }
  /* a phone column is too narrow for two 44px buttons side by side */
  @media (max-width: 759px) { .ms { grid-template-columns: 1fr; } }
  .m.active { background: var(--mute); color: var(--on-mute); border-color: var(--mute); }
  .s.active { background: var(--solo); color: var(--on-solo); border-color: var(--solo); }
  .knob { display: flex; flex-direction: column; height: 64px; min-width: 0; }
  .knob span { font-size: var(--fs-label); line-height: 20px; text-align: center; color: var(--text-2); white-space: nowrap; overflow: hidden; }
  .knob input { width: 100%; height: var(--ctl); margin: 0; accent-color: var(--accent); touch-action: pan-y; }
  .gr { font-size: var(--fs-label); text-align: center; color: var(--text-2); font-variant-numeric: tabular-nums; }
  .global { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px 8px; display: flex; flex-direction: column; gap: 2px; }
  .clk { align-self: flex-start; }
  .clk.active { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .hint { margin: 0 4px; font-size: var(--fs-label); color: var(--text-2); }
</style>
