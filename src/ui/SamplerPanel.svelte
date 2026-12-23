<script lang="ts">
  import { notifyUndo } from './toast.svelte';
  import DriveSheet from './DriveSheet.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { micSays } from '../engine/mic';
  import { tl } from '../i18n.svelte';
  import { DRIVE_CLIENT_ID } from '../connect/drive';
  import { SLICE_OPTIONS, type Track } from '../model';
  import type { Engine } from '../engine/engine';
  import { getSample, newId, peaks, registerSample, startMic } from '../engine/samples';
  import type { Store } from '../store/store';
  import { saveSample } from '../store/persist';

  interface Props {
    track: Track;
    index: number;
    store: Store;
    engine: Engine;
    activeSlice: number;
    /** bumps when a sample finishes decoding, so the waveform redraws */
    sampleVersion: number;
    onSlice: (n: number) => void;
    onLoaded: () => void;
  }
  let { track, index, store, engine, activeSlice, sampleVersion, onSlice, onLoaded }: Props = $props();

  let canvas: HTMLCanvasElement;
  let error = $state('');
  let recording = $state(false);
  let busy = $state(false);
  let drive = $state(false);
  let mic: { stop: () => Promise<Blob> } | null = null;

  async function adopt(blob: Blob, name: string) {
    busy = true;
    error = '';
    try {
      const id = newId();
      await registerSample(id, blob); // decode first: a bad file must not replace a good sample
      await saveSample(id, blob);
      store.setSample(index, id, name);
      onLoaded();
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    } finally {
      busy = false;
    }
  }

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await adopt(file, file.name);
  }

  /** The audio itself stays in the browser: Undo, or another project, may still need it. */
  function remove() {
    store.setSample(index, null, '');
    onLoaded();
    notifyUndo(tl('Sample removed'), store);
  }

  // --- a file dropped on the panel ---
  let over = $state(false);
  const carriesFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  function dragOver(e: DragEvent) {
    if (!carriesFile(e) || busy || recording) return;
    e.preventDefault();
    over = true;
  }
  function drop(e: DragEvent) {
    over = false;
    if (!carriesFile(e)) return;
    e.preventDefault(); // else the browser leaves the app to open the file
    const file = e.dataTransfer?.files[0];
    if (file && !busy && !recording) void adopt(file, file.name);
  }

  async function toggleRec() {
    error = '';
    if (!recording) {
      try {
        mic = await startMic();
        recording = true;
      } catch (e) {
        error = tl(micSays(e));
      }
      return;
    }
    recording = false;
    const blob = await mic!.stop();
    mic = null;
    await adopt(blob, tl('Recording'));
  }

  $effect(() => {
    void sampleVersion;
    void activeSlice;
    const n = track.slices;
    const buf = getSample(track.sample);
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!buf) return;
    const css = getComputedStyle(canvas);
    const accent = css.getPropertyValue('--accent').trim() || '#ffb400';
    const ink = css.getPropertyValue('--text-1').trim() || '#f2f2f2';
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = accent;
    ctx.fillRect((activeSlice / n) * w, 0, w / n, h);
    const pk = peaks(buf, Math.floor(w / 2));
    ctx.globalAlpha = 1;
    ctx.fillStyle = ink;
    pk.forEach((v, i) => {
      const bar = Math.max(1, v * h);
      ctx.fillRect(i * 2, (h - bar) / 2, 1.2, bar);
    });
    ctx.fillStyle = accent;
    for (let i = 1; i < n; i++) ctx.fillRect((i / n) * w - 0.5, 0, 1, h);
  });

  const hasSample = $derived(!!getSample(track.sample));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<section class:over ondragover={dragOver} ondragleave={() => (over = false)} ondrop={drop}>
  <div class="row">
    <label class="btn" class:off={busy}>
      {tl('Load')}
      <input type="file" accept="audio/*" onchange={pick} disabled={busy || recording} hidden />
    </label>
    <button class:rec={recording} onclick={toggleRec} disabled={busy}>{#if recording}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="record" /> {tl('Record')}{/if}</button>
    {#if DRIVE_CLIENT_ID}<button onclick={() => (drive = true)} disabled={busy || recording}><Icon name="folder" /> Google Drive</button>{/if}
    {#if track.sample}<button class="danger" onclick={remove} disabled={busy || recording}>{tl('Remove sample')}</button>{/if}
  </div>
  <p class="name">{track.sampleName || tl('No sample yet: load one or drop a file here')}{#if busy} · {tl('processing…')}{/if}</p>
  {#if error}<p class="err" role="alert">{error}</p>{/if}

  <canvas bind:this={canvas} aria-label={tl('Sample waveform')}></canvas>

  <div class="row">
    <span class="lbl">{tl('Slices')}</span>
    {#each SLICE_OPTIONS as n}
      <button class:sel={track.slices === n} onclick={() => store.setSlices(index, n)} aria-pressed={track.slices === n}>{n}</button>
    {/each}
  </div>

  <div class="slices" class:wide={track.slices > 8}>
    {#each Array.from({ length: track.slices }, (_, i) => i) as i}
      <button
        class:sel={activeSlice === i}
        disabled={!hasSample}
        onclick={() => { onSlice(i); void engine.audition(index, [i]); }}
        aria-pressed={activeSlice === i}
      >{i + 1}</button>
    {/each}
  </div>
  <Help article="sampler" text={tl('Pick a slice and tap steps — the slice is written into the step.')} />
</section>

{#if drive}
  <DriveSheet onUse={async (blob, name) => { await adopt(blob, name); return error; }} onClose={() => (drive = false)} />
{/if}

<style>
  section { display: flex; flex-direction: column; gap: 8px; }
  section.over { outline: 2px dashed var(--accent); outline-offset: 4px; }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; min-height: var(--ctl); padding: 0 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); cursor: pointer; }
  .btn.off { opacity: .5; }
  .lbl { color: var(--text-2); font-size: var(--fs-body); margin-right: 4px; }
  .name { margin: 0; font-size: var(--fs-body); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .err { margin: 0; font-size: var(--fs-body); color: var(--danger); }
  canvas { width: 100%; height: 80px; background: var(--canvas); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .slices { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .slices.wide { grid-template-columns: repeat(8, 1fr); }
  .slices button { min-width: 0; padding: 0; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .rec { color: var(--record); border-color: var(--record); }
</style>
