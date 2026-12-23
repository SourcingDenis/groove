<script lang="ts">
  import * as Tone from 'tone';
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { i18n, tl } from '../i18n.svelte';
  import {
    downloadSample, listSamples, loadGoogle, mergeSamples, pickSamples, signedIn, signIn, SignInNeeded, signOut,
    type DriveSample,
  } from '../connect/drive';
  import { unlock } from '../engine/context';
  import { decodeBlob } from '../engine/samples';

  interface Props {
    /** puts the file on the track; resolves with an error text, or '' when it worked */
    onUse: (blob: Blob, name: string) => Promise<string>;
    onClose: () => void;
  }
  let { onUse, onClose }: Props = $props();

  let error = $state('');
  /** Google's scripts are here, so a tap can open the sign-in at once */
  let ready = $state(false);
  let connected = $state(signedIn());
  /** Google's own file window is open; the sheet steps aside, as a modal dialog would cover and block it */
  let picking = $state(false);
  let samples = $state<DriveSample[] | null>(null);
  let loading = $state(false);
  let filter = $state('');
  /** the sample being downloaded, and the one sounding */
  let busyId = $state<string | null>(null);
  let playingId = $state<string | null>(null);

  const shown = $derived((samples ?? []).filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase())));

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
  function fail(e: unknown) {
    error = e instanceof Error ? e.message : String(e);
    if (e instanceof SignInNeeded) connected = false;
  }

  function stop() {
    try { node?.stop(); } catch { /* already stopped */ }
    node = null;
    playingId = null;
  }

  async function prepare() {
    begin();
    try { await loadGoogle(); ready = true; } catch (e) { fail(e); }
  }

  async function refresh() {
    const signal = begin();
    loading = true;
    try {
      const l = await listSamples(signal);
      if (!signal.aborted) samples = l;
    } catch (e) {
      if (!signal.aborted) fail(e);
    } finally {
      if (!signal.aborted) loading = false;
    }
  }

  async function connect() {
    begin();
    try {
      if (!(await signIn())) return; // the person closed Google's window
      connected = true;
      await refresh();
      if (samples && !samples.length) await add(); // the first time there is nothing to show yet: straight to the files
    } catch (e) {
      fail(e);
    }
  }

  async function add() {
    begin();
    stop();
    picking = true;
    try {
      // Google's own list can lag behind a pick, so the new files are added here
      samples = mergeSamples(samples ?? [], await pickSamples(i18n.lang));
    } catch (e) {
      fail(e);
    } finally {
      picking = false;
    }
  }

  function disconnect() {
    begin();
    stop();
    signOut();
    connected = false;
    samples = null;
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
    void prepare().then(() => { if (ready && connected) void refresh(); });
    return () => { request?.abort(); stop(); };
  });
</script>

{#if !picking}
  <!-- stepping aside for Google's window also ends the dialog: only a real close leaves -->
  <Sheet title="Google Drive" onClose={() => { if (!picking) onClose(); }}>
    {#if !connected}
      <p>{tl('Sign in and choose samples from your Google Drive. Groove sees only the files you choose.')}</p>
      <button class="main" onclick={connect} disabled={!ready}>{tl('Sign in with Google')}</button>
    {:else}
      <div class="head">
        <button class="main" onclick={add} disabled={!ready}>{tl('Choose samples')}</button>
        <button onclick={disconnect} disabled={!ready}>{tl('Disconnect')}</button>
      </div>
      {#if samples && samples.length > 8}
        <input type="search" bind:value={filter} placeholder={tl('Filter by name')} aria-label={tl('Filter by name')} />
      {/if}
    {/if}

    {#if error}
      <p class="err" role="alert">{error}</p>
      {#if !ready}<button onclick={prepare}>{tl('Try again')}</button>
      {:else if connected && !samples}<button onclick={refresh}>{tl('Try again')}</button>{/if}
    {/if}
    {#if loading}<p role="status">{tl('Loading…')}</p>{/if}

    {#if connected && samples}
      {#if !samples.length}
        <p>{tl('No samples chosen yet. Open a folder in Google’s window and select several files at once.')}</p>
      {:else if !shown.length}
        <p>{tl('Nothing found')}</p>
      {/if}
      <ul>
        {#each shown as s (s.id)}
          <li>
            <button onclick={() => void listen(s)} aria-label={`${playingId === s.id ? tl('Stop') : tl('Play')}: ${s.name}`}><Icon name={playingId === s.id ? 'stop' : 'play'} /></button>
            <span title={s.name}>{s.name}{#if busyId === s.id} · {tl('Loading…')}{/if}</span>
            <button onclick={() => void use(s)} disabled={busyId === s.id} aria-label={`${tl('Use')}: ${s.name}`}>{tl('Use')}</button>
          </li>
        {/each}
      </ul>
    {/if}
  </Sheet>
{/if}

<style>
  input { min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .err { color: var(--danger); }
  .head { display: flex; gap: 6px; }
  .head .main { flex: 1; }
  .main { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  li { display: grid; grid-template-columns: var(--ctl) 1fr auto; gap: 8px; align-items: center; font-size: var(--fs-body); }
  li button:first-child { min-width: 0; padding: 0; }
</style>
