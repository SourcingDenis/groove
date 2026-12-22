<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import { Lumen } from '../visual/lumen';
  import { PALETTES, SCENES, type SceneId } from '../visual/shaders';
  import { DEFAULT_MAP, type SignalTracker } from '../visual/signal';
  import Slider from './Slider.svelte';

  let { engine, tracker, bpm, playing }: { engine: Engine; tracker: SignalTracker; bpm: number; playing: boolean } = $props();

  const KEY = 'groove.visual';
  interface Look { scene: SceneId; palette: number; intensity: number }
  function load(): Look {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (SCENES.some((s) => s.id === v.scene) && Number.isFinite(v.palette) && Number.isFinite(v.intensity)) return v;
    } catch { /* storage blocked or bad JSON */ }
    return { scene: 'kaleido', palette: 0, intensity: 1 };
  }
  let look = $state<Look>(load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ } };

  let stage: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let mode = $state<'webgl' | '2d'>('2d');
  let full = $state(false);
  let scale = $state(1);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastFrame = 0;

  onMount(() => {
    if (!canvas) return;
    const lumen = new Lumen(canvas, {
      signal: () => {
        const now = performance.now();
        const dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
        lastFrame = now;
        const sig = tracker.update(dt, engine.bins(), engine.master().level);
        scale = lumen.scale;
        return sig;
      },
      map: () => DEFAULT_MAP,
      scene: () => look.scene,
      palette: () => look.palette,
      // reduced motion keeps the colours and the shape but takes the pulsing out
      intensity: () => (reduced ? 0.15 : look.intensity),
      bpm: () => bpm,
    });
    mode = lumen.mode;
    lumen.start();
    const fs = () => (full = document.fullscreenElement === stage);
    document.addEventListener('fullscreenchange', fs);
    return () => { lumen.destroy(); document.removeEventListener('fullscreenchange', fs); };
  });

  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage?.requestFullscreen?.().catch(() => {});
  }
  const canFull = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
</script>

<section class="page" data-tour="visuals">
  <div class="stage" class:full bind:this={stage}>
    <canvas bind:this={canvas} data-scene={look.scene} aria-hidden="true"></canvas>
    {#if !playing}<p class="idle">{tl('Press play: the picture follows the sound.')}</p>{/if}
    {#if canFull}
      <button class="fs" onclick={toggleFull} aria-label={full ? tl('Exit full screen') : tl('Full screen')}><Icon name={full ? 'close' : 'fullscreen'} size={18} /></button>
    {/if}
  </div>

  <div class="panel">
    <div class="chips" role="group" aria-label={tl('Scene')}>
      {#each SCENES as s}
        <button class:sel={look.scene === s.id} aria-pressed={look.scene === s.id} onclick={() => { look.scene = s.id; save(); }}>{tl(s.label)}</button>
      {/each}
    </div>
    <div class="chips" role="group" aria-label={tl('Palette')}>
      {#each PALETTES as p, i}
        <button class:sel={look.palette === i} aria-pressed={look.palette === i} onclick={() => { look.palette = i; save(); }}>{tl(p)}</button>
      {/each}
    </div>
    <Slider label={tl('Intensity')} value={look.intensity} reset={1} min={0} max={1.5} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => { look.intensity = v; save(); }} />
    <p class="hint">{mode === 'webgl' ? tl('Rendering with WebGL') : tl('Simple mode (no WebGL on this device)')}{scale < 1 ? ` · ${tl('resolution lowered to keep it smooth')}` : ''}</p>
    <Help text={tl('Flashes are kept slow and soft on purpose. Pausing the tab pauses the picture.')} />
  </div>
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 6px; min-height: 0; flex: 1; }
  .stage { position: relative; height: clamp(260px, 56vh, 640px); flex: 1 1 auto; min-height: 240px; background: #040408; border: 1px solid var(--border); border-radius: var(--r-panel); overflow: hidden; }
  .stage.full { border: 0; border-radius: 0; height: 100%; }
  canvas { width: 100%; height: 100%; display: block; }
  .idle { position: absolute; left: 0; right: 0; bottom: 12px; margin: 0; text-align: center; font-size: var(--fs-body); color: #fff; opacity: .7; pointer-events: none; }
  .fs { position: absolute; top: 8px; right: 8px; background: rgba(0, 0, 0, .45); border-color: rgba(255, 255, 255, .25); color: #fff; }
  .panel { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { flex: 1; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
</style>
