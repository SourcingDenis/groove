<script lang="ts">
  import { MAX_TRACKS } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import * as Tone from 'tone';
  import { micSays } from '../engine/mic';
  import { tl } from '../i18n.svelte';
  import { unlock } from '../engine/context';
  import { decodeBlob, newId, peaks, registerSample, startMic } from '../engine/samples';
  import { download, encodeWav } from '../export/wav';
  import { applyPreset, CHORDS, defaultChain, FILTER_KINDS, FX, renderVocal, VOCAL_PRESETS, type FxChain, type FxId } from '../lab/vocalfx';
  import { noteName } from '../notes';
  import { saveSample } from '../store/persist';
  import type { Store } from '../store/store';
  import type { Project } from '../model';
  import Slider from './Slider.svelte';

  interface Props {
    project: Project;
    store: Store;
    onLoaded: () => void;
  }
  let { project, store, onLoaded }: Props = $props();

  const MAX_SECONDS = 30;
  let source = $state<{ samples: Float32Array; sr: number; name: string } | null>(null);
  const VOCAL_DEFAULTS = defaultChain();
  let chain = $state<FxChain>(defaultChain());
  let preset = $state('dry');
  let recording = $state(false);
  let busy = $state('');
  let error = $state('');
  let notice = $state('');
  let playing = $state<'' | 'dry' | 'fx'>('');
  let canvas: HTMLCanvasElement;
  let mic: { stop: () => Promise<Blob> } | null = null;
  let node: AudioBufferSourceNode | null = null;

  const nap = () => new Promise<void>((r) => setTimeout(r, 20));
  const mono = (b: AudioBuffer): Float32Array => {
    const out = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += d[i] / b.numberOfChannels; }
    return out;
  };

  async function adopt(blob: Blob, name: string) {
    error = ''; notice = '';
    busy = tl('processing…');
    try {
      const buf = await decodeBlob(blob);
      if (buf.duration > MAX_SECONDS) throw new Error(tl('Take is longer than {n} s', { n: MAX_SECONDS }));
      stop();
      source = { samples: mono(buf), sr: buf.sampleRate, name };
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    } finally { busy = ''; }
  }

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await adopt(file, file.name);
  }

  async function toggleRec() {
    error = '';
    if (!recording) {
      try { mic = await startMic(); recording = true; } catch (e) { error = tl(micSays(e)); }
      return;
    }
    recording = false;
    const blob = await mic!.stop();
    mic = null;
    await adopt(blob, tl('Recording'));
  }

  function stop() {
    try { node?.stop(); } catch { /* already stopped */ }
    node = null;
    playing = '';
  }

  async function play(which: 'dry' | 'fx') {
    if (!source) return;
    stop();
    error = '';
    try {
      await unlock();
      let ch: Float32Array[] = [source.samples, source.samples];
      if (which === 'fx') {
        busy = tl('Rendering…');
        await nap();
        ch = renderVocal(source.samples, source.sr, $state.snapshot(chain));
        busy = '';
      }
      const ctx = Tone.getContext().rawContext as AudioContext;
      const buf = ctx.createBuffer(2, ch[0].length, source.sr);
      buf.copyToChannel(Float32Array.from(ch[0]), 0);
      buf.copyToChannel(Float32Array.from(ch[1]), 1);
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.connect(ctx.destination);
      s.onended = () => { if (node === s) { node = null; playing = ''; } };
      s.start();
      node = s;
      playing = which;
    } catch (e) {
      busy = '';
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    }
  }

  async function render(): Promise<Blob | null> {
    if (!source) return null;
    busy = tl('Rendering…');
    await nap();
    try {
      const ch = renderVocal(source.samples, source.sr, $state.snapshot(chain));
      return encodeWav(ch, source.sr);
    } finally { busy = ''; }
  }

  async function intoSampler() {
    error = ''; notice = '';
    const blob = await render();
    if (!blob) return;
    try {
      let idx = project.tracks.findIndex((t) => t.kind === 'sampler');
      let added = false;
      if (idx < 0) {
        store.addTrack('sampler');
        idx = store.get().tracks.findIndex((t) => t.kind === 'sampler');
        added = true;
        if (idx < 0) throw new Error(tl('Up to {n} tracks.', { n: MAX_TRACKS }));
      }
      const id = newId();
      await registerSample(id, blob);
      await saveSample(id, blob);
      store.setSample(idx, id, `${tl('Vocal')}: ${VOCAL_PRESETS.find((p) => p.id === preset)?.name ?? tl('Custom')}`);
      onLoaded();
      notice = added ? tl('Added a sampler track with your vocal. Pick it in the chips above to slice it and place it on steps.') : tl('Vocal put into the sampler track. Slice it and place it on steps.');
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    }
  }

  async function save() {
    const blob = await render();
    if (blob) download(blob, 'vocal.wav');
  }

  function choose(id: string) {
    const p = VOCAL_PRESETS.find((x) => x.id === id)!;
    preset = id;
    chain = applyPreset(p);
  }
  function toggle(id: FxId) { chain[id].on = !chain[id].on; preset = ''; }
  function set(id: FxId, key: string, v: number) { chain[id].params[key] = v; preset = ''; }

  const fmt = (id: FxId, key: string, unit?: string) => (v: number) => {
    if (id === 'vocoder' && key === 'note') return noteName(v);
    if (id === 'vocoder' && key === 'chord') return tl(CHORDS[Math.round(v)]);
    if (id === 'filter' && key === 'kind') return tl(FILTER_KINDS[Math.round(v)]);
    if (id === 'pitch') return `${v > 0 ? '+' : ''}${Math.round(v)} st`;
    if (unit) return `${Math.round(v * 10) / 10} ${unit}`;
    if (key === 'bands' || key === 'q') return String(Math.round(v * 10) / 10);
    return `${Math.round(v * 100)}%`;
  };

  $effect(() => {
    const src = source;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!src) return;
    const ink = getComputedStyle(canvas).getPropertyValue('--text-1').trim() || '#f2f2f2';
    const buckets = Math.floor(w / 2);
    const fake = { getChannelData: () => src.samples, length: src.samples.length } as unknown as AudioBuffer;
    const pk = peaks(fake, buckets);
    const top = Math.max(0.05, ...pk);
    ctx.fillStyle = ink;
    pk.forEach((v, i) => { const bar = Math.max(1, (v / top) * h); ctx.fillRect(i * 2, (h - bar) / 2, 1.2, bar); });
  });

  $effect(() => () => { stop(); });
</script>

<div class="fx">
  <Help article="vocal-fx" text={tl('Record your voice (or load a file), shape it with effects, then put it in the sampler. Use headphones when recording over a beat.')} />

  <div class="row">
    <label class="btn" class:off={!!busy}>
      {tl('Load')}
      <input type="file" accept="audio/*" onchange={pick} disabled={!!busy || recording} hidden />
    </label>
    <button class:rec={recording} onclick={toggleRec} disabled={!!busy}>{#if recording}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="record" /> {tl('Record')}{/if}</button>
  </div>
  <p class="name">{source ? `${source.name} · ${(source.samples.length / source.sr).toFixed(1)} s` : tl('No vocal yet')}{#if busy} · {busy}{/if}</p>
  <canvas bind:this={canvas} aria-label={tl('Vocal waveform')}></canvas>

  {#if error}<p class="err" role="alert">{error}</p>{/if}

  {#if source}
    <div class="group">
      <span class="lbl">{tl('Look')}</span>
      <div class="opts">
        {#each VOCAL_PRESETS as p}
          <button class:sel={preset === p.id} aria-pressed={preset === p.id} onclick={() => choose(p.id)}>{tl(p.name)}</button>
        {/each}
      </div>
    </div>

    {#each FX as s (s.id)}
      <div class="card" class:on={chain[s.id].on}>
        <button class="head" aria-pressed={chain[s.id].on} onclick={() => toggle(s.id)}>
          <span class="dot" aria-hidden="true"></span>{tl(s.label)}
        </button>
        {#if chain[s.id].on}
          <Help text={tl(s.hint)} />
          {#each s.params as p (p.key)}
            <Slider label={tl(p.label)} value={chain[s.id].params[p.key]} reset={VOCAL_DEFAULTS[s.id].params[p.key]} min={p.min} max={p.max} step={p.step} format={fmt(s.id, p.key, p.unit)} onChange={(v) => set(s.id, p.key, v)} />
          {/each}
        {/if}
      </div>
    {/each}

    <div class="three">
      <button onclick={() => (playing === 'dry' ? stop() : play('dry'))} disabled={!!busy}>{#if playing === 'dry'}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="play" /> {tl('Original')}{/if}</button>
      <button class="primary" onclick={() => (playing === 'fx' ? stop() : play('fx'))} disabled={!!busy}>{#if playing === 'fx'}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="play" /> {tl('With effects')}{/if}</button>
    </div>
    <div class="three">
      <button class="primary" onclick={intoSampler} disabled={!!busy}>{tl('Put in sampler')}</button>
      <button onclick={save} disabled={!!busy}>{tl('Save WAV')}</button>
    </div>
    {#if notice}<p class="hint" role="status">{notice}</p>{/if}
  {/if}
</div>

<style>
  .fx { display: flex; flex-direction: column; gap: 6px; }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; min-height: var(--ctl); padding: 0 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); cursor: pointer; }
  .btn.off { opacity: .5; }
  .lbl { font-size: var(--fs-body); color: var(--text-2); }
  .hint { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .name { margin: 0; font-size: var(--fs-body); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .err { margin: 0; font-size: var(--fs-body); color: var(--danger); }
  canvas { width: 100%; height: 64px; background: var(--canvas); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .opts { display: flex; flex-wrap: wrap; gap: 4px; }
  .opts button { flex: 1; min-width: 72px; }
  .card { border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 4px 8px; display: flex; flex-direction: column; gap: 2px; }
  .card.on { border-color: var(--selected); }
  .head { display: flex; align-items: center; gap: 8px; justify-content: flex-start; border: 0; background: none; padding: 0; text-align: left; }
  .dot { width: 10px; height: 10px; border-radius: 50%; border: 1px solid var(--text-2); }
  .on .dot { background: var(--selected); border-color: var(--selected); }
  .three { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .rec { color: var(--record); border-color: var(--record); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
