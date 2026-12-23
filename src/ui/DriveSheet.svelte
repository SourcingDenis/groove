<script lang="ts">
  import * as Tone from 'tone';
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { tl } from '../i18n.svelte';
  import {
    downloadSample, folderId, listFolder, openFolder, saveFolder, savedFolder,
    type DriveFolder, type DriveListing, type DriveSample,
  } from '../connect/drive';
  import { unlock } from '../engine/context';
  import { decodeBlob } from '../engine/samples';

  interface Props {
    /** puts the file on the track; resolves with an error text, or '' when it worked */
    onUse: (blob: Blob, name: string) => Promise<string>;
    onClose: () => void;
  }
  let { onUse, onClose }: Props = $props();

  let link = $state('');
  let error = $state('');
  /** from the connected folder down to the one on screen; empty = nothing connected */
  let path = $state<DriveFolder[]>([]);
  let listing = $state<DriveListing | null>(null);
  let loading = $state(false);
  let filter = $state('');
  /** the sample being downloaded, and the one sounding */
  let busyId = $state<string | null>(null);
  let playingId = $state<string | null>(null);

  const shown = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    const hit = (x: { name: string }) => x.name.toLowerCase().includes(q);
    return { folders: (listing?.folders ?? []).filter(hit), samples: (listing?.samples ?? []).filter(hit) };
  });

  // one request at a time: a newer one, or closing the sheet, cancels the last
  let request: AbortController | null = null;
  let node: AudioBufferSourceNode | null = null;
  /** the last file heard, so Use after a listen does not download it twice */
  let heard: { id: string; blob: Blob } | null = null;

  function begin(): AbortSignal {
    request?.abort();
    request = new AbortController();
    busyId = null;
    loading = false;
    error = '';
    return request.signal;
  }
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : String(e));

  function stop() {
    try { node?.stop(); } catch { /* already stopped */ }
    node = null;
    playingId = null;
  }

  async function show(to: DriveFolder[]) {
    const signal = begin();
    stop();
    path = to;
    listing = null;
    filter = '';
    loading = true;
    try {
      const l = await listFolder(to[to.length - 1].id, signal);
      if (!signal.aborted) listing = l;
    } catch (e) {
      if (!signal.aborted) fail(e);
    } finally {
      if (!signal.aborted) loading = false;
    }
  }

  async function connect(e: SubmitEvent) {
    e.preventDefault();
    const signal = begin();
    const id = folderId(link);
    if (!id) { error = tl('Paste a link to a Google Drive folder'); return; }
    loading = true;
    try {
      const folder = await openFolder(id, signal);
      if (signal.aborted) return;
      saveFolder(folder);
      link = '';
      await show([folder]);
    } catch (err) {
      if (!signal.aborted) { fail(err); loading = false; }
    }
  }

  function disconnect() {
    begin();
    stop();
    saveFolder(null);
    path = [];
    listing = null;
  }

  async function fetchSample(s: DriveSample, signal: AbortSignal): Promise<Blob> {
    if (heard?.id === s.id) return heard.blob;
    const blob = await downloadSample(s, signal);
    heard = { id: s.id, blob };
    return blob;
  }

  async function listen(s: DriveSample) {
    const was = playingId;
    const signal = begin();
    stop();
    if (was === s.id) return;
    busyId = s.id;
    try {
      await unlock(); // inside the tap, before the download
      const blob = await fetchSample(s, signal);
      const buffer = await decodeBlob(blob).catch(() => { throw new Error(tl('Could not read the audio')); });
      if (signal.aborted) return;
      const ctx = Tone.getContext().rawContext as AudioContext;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = () => { if (node === src) { node = null; playingId = null; } };
      src.start();
      node = src;
      playingId = s.id;
    } catch (e) {
      if (!signal.aborted) fail(e);
    } finally {
      if (!signal.aborted) busyId = null;
    }
  }

  async function use(s: DriveSample) {
    const signal = begin();
    stop();
    busyId = s.id;
    try {
      const blob = await fetchSample(s, signal);
      if (signal.aborted) return;
      const problem = await onUse(blob, s.name);
      if (signal.aborted) return;
      if (problem) error = problem;
      else onClose();
    } catch (e) {
      if (!signal.aborted) fail(e);
    } finally {
      if (!signal.aborted) busyId = null;
    }
  }

  onMount(() => {
    const f = savedFolder();
    if (f) void show([f]);
    return () => { request?.abort(); stop(); };
  });
</script>

<Sheet title="Google Drive" {onClose}>
  {#if !path.length}
    <form onsubmit={connect}>
      <input bind:value={link} placeholder="https://drive.google.com/drive/folders/…" aria-label={tl('Folder link')} autocomplete="off" />
      <button disabled={loading}>{tl('Connect')}</button>
    </form>
    <p>{tl('In Google Drive: Share → Anyone with the link → Copy link. Groove only reads the folder.')}</p>
  {:else}
    <div class="head">
      {#if path.length > 1}<button onclick={() => void show(path.slice(0, -1))} aria-label={tl('Back')}><Icon name="left" /></button>{/if}
      <strong>{path[path.length - 1].name}</strong>
      <button onclick={disconnect}>{tl('Disconnect')}</button>
    </div>
    {#if listing && listing.folders.length + listing.samples.length > 8}
      <input type="search" bind:value={filter} placeholder={tl('Filter by name')} aria-label={tl('Filter by name')} />
    {/if}
  {/if}

  {#if error}
    <p class="err" role="alert">{error}</p>
    {#if path.length && !listing}<button onclick={() => void show(path)}>{tl('Try again')}</button>{/if}
  {/if}
  {#if loading}<p role="status">{tl('Loading…')}</p>{/if}

  {#if listing}
    {#if !listing.folders.length && !listing.samples.length}
      <p>{tl('No audio files in this folder')}</p>
    {:else if !shown.folders.length && !shown.samples.length}
      <p>{tl('Nothing found')}</p>
    {/if}
    <ul>
      {#each shown.folders as f (f.id)}
        <li><button class="folder" onclick={() => void show([...path, f])}><Icon name="folder" /> <span>{f.name}</span></button></li>
      {/each}
      {#each shown.samples as s (s.id)}
        <li class="sample">
          <button onclick={() => void listen(s)} aria-label={`${playingId === s.id ? tl('Stop') : tl('Play')}: ${s.name}`}><Icon name={playingId === s.id ? 'stop' : 'play'} /></button>
          <span title={s.name}>{s.name}{#if busyId === s.id} · {tl('Loading…')}{/if}</span>
          <button onclick={() => void use(s)} disabled={busyId === s.id} aria-label={`${tl('Use')}: ${s.name}`}>{tl('Use')}</button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  form { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
  input { min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .err { color: var(--danger); }
  .head { display: flex; align-items: center; gap: 6px; }
  .head strong { flex: 1; }
  strong, span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .folder { width: 100%; display: flex; align-items: center; gap: 8px; text-align: left; }
  .sample { display: grid; grid-template-columns: var(--ctl) 1fr auto; gap: 8px; align-items: center; font-size: var(--fs-body); }
  .sample button:first-child { min-width: 0; padding: 0; }
</style>
