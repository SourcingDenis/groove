<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import { blobToWav, renderProject, renderSeconds } from '../export/render';
  import { download } from '../export/wav';
  import { install, isIos, onPwa, type PwaState } from '../pwa/pwa';

  import { SHORTCUTS } from '../live/input';
  import { shareData, shareLink } from '../share';
  import { layout, setLayoutPref } from './layout.svelte';
  import { applyTheme, loadTheme, type Theme } from './theme';
  import ProjectsPanel from './ProjectsPanel.svelte';
  import type { Library } from '../store/library';

  interface Props {
    project: Project;
    engine: Engine;
    library: Library;
    libVersion: number;
    midiSupported: boolean;
    midiState: 'off' | 'on' | 'denied';
    midiInputs: string[];
    onConnectMidi: () => void;
    onTour: () => void;
    onVisuals: () => void;
  }
  let { project, engine, library, libVersion, midiSupported, midiState, midiInputs, onConnectMidi, onTour, onVisuals }: Props = $props();

  let busy = $state(false);
  let recording = $state(false);
  let status = $state('');
  let error = $state('');

  let pwa = $state<PwaState>({ update: false, canInstall: false, installed: false });
  $effect(() => onPwa((s) => (pwa = s)));
  let theme = $state<Theme>(loadTheme());
  function setTheme(t: Theme) {
    theme = t;
    applyTheme(t);
  }
  let shareNote = $state('');
  let shareUrl = $state('');
  async function share() {
    const d = shareData(location);
    const r = await shareLink(navigator, d);
    shareUrl = r === 'failed' ? d.url : '';
    shareNote = r === 'copied' ? tl('Link copied') : r === 'failed' ? tl('Could not share: copy the link below') : '';
  }
  const ios = isIos();
  // shortcuts only matter with a physical keyboard, which comes with a mouse or trackpad
  const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: fine)').matches;

  const seconds = $derived(Math.round(renderSeconds(project)));
  const what = $derived(project.arr.length ? tl('the whole arrangement') : tl('the current pattern ×4'));

  async function render() {
    busy = true;
    error = '';
    status = tl('Rendering…');
    try {
      const wav = await renderProject(project);
      download(wav, 'groove-song.wav');
      status = tl('Done: groove-song.wav');
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not render');
      status = '';
    } finally {
      busy = false;
    }
  }

  async function toggleRecord() {
    error = '';
    if (!recording) {
      try {
        // never leave the button dead: if the browser is slow to confirm, carry on after 2 s
        await Promise.race([engine.startRecording(), new Promise((r) => setTimeout(r, 2000))]);
        recording = true;
        status = tl('Recording. Play and mix — press “Stop” when you are done.');
      } catch {
        error = tl('Could not start recording');
      }
      return;
    }
    recording = false;
    busy = true;
    try {
      const blob = await engine.stopRecording();
      download(await blobToWav(blob), 'groove-set.wav');
      status = tl('Done: groove-set.wav');
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not save the recording');
      status = '';
    } finally {
      busy = false;
    }
  }
</script>

<section class="page">
  <ProjectsPanel {library} {project} version={libVersion} />

  <h2>{tl('Export WAV')}</h2>

  <div class="card" data-tour="export">
    <h3>{tl('Render the song')}</h3>
    <p>{tl('Faster than real time: {what}, ≈ {seconds} s + tail.', { what, seconds })}</p>
    <button onclick={render} disabled={busy || recording}>{tl('Save WAV')}</button>
  </div>

  <div class="card">
    <h3>{tl('Record a set')}</h3>
    <p>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</p>
    <button class:rec={recording} onclick={toggleRecord} disabled={busy}>{recording ? tl('■ Stop and save') : tl('● Start recording')}</button>
  </div>

  <div class="card">
    <h3>{tl('Appearance')}</h3>
    <div class="seg2" role="group" aria-label={tl('Theme')}>
      <button class:sel={theme === 'dark'} aria-pressed={theme === 'dark'} onclick={() => setTheme('dark')}>{tl('Dark')}</button>
      <button class:sel={theme === 'light'} aria-pressed={theme === 'light'} onclick={() => setTheme('light')}>{tl('Light')}</button>
    </div>
  </div>

  <div class="card">
    <h3>{tl('Visuals')}</h3>
    <p>{tl('Psychedelic pictures that move with the sound.')}</p>
    <button onclick={onVisuals}>{tl('Open visuals')}</button>
  </div>

  <div class="card">
    <h3>{tl('Layout')}</h3>
    <p>{tl('Wide screens with a mouse get a desktop layout. Pick one to override.')}</p>
    <div class="seg2" role="group" aria-label={tl('Layout')}>
      {#each ['auto', 'desktop', 'mobile'] as l}
        <button class:sel={layout.pref === l} aria-pressed={layout.pref === l} onclick={() => setLayoutPref(l as 'auto' | 'desktop' | 'mobile')}>{tl(l === 'auto' ? 'Auto' : l === 'desktop' ? 'Desktop' : 'Mobile')}</button>
      {/each}
    </div>
  </div>

  <div class="card">
    <h3>{tl('Share')}</h3>
    <p>{tl('Send the link to a friend. It opens as a card with a picture in chats and social networks.')}</p>
    <button onclick={share}>{tl('Share Groove')}</button>
    <p class="note" role="status">{shareNote}</p>
    {#if shareUrl}<input class="url" readonly value={shareUrl} aria-label={tl('Link')} onfocus={(e) => e.currentTarget.select()} />{/if}
  </div>

  <div class="card">
    <h3>{tl('Help')}</h3>
    <p>{tl('A one-minute walk through every part of the app.')}</p>
    <button data-tour="tour-again" onclick={onTour}>{tl('Show the tour again')}</button>
  </div>

  {#if midiSupported}
    <div class="card">
      <h3>{tl('MIDI keyboard')}</h3>
      {#if midiState === 'on'}
        <p>{midiInputs.length ? tl('Connected: {names}', { names: midiInputs.join(', ') }) : tl('Access granted, but no device found — plug one in and it will appear.')}</p>
        <p>{tl('Notes play the track chosen in Live → Play; channel 10 plays drums (36 kick, 38 snare, 42 hat). ● REC records them.')}</p>
      {:else}
        <p>{midiState === 'denied' ? tl('The browser did not allow MIDI access.') : tl('Play from a USB or Bluetooth keyboard.')}</p>
        <button onclick={onConnectMidi}>{tl('Connect MIDI')}</button>
      {/if}
    </div>
  {/if}

  {#if finePointer}
  <div class="card keys-card">
    <h3>{tl('Computer keyboard')}</h3>
    <dl>
      {#each SHORTCUTS as [k, what]}
        <dt>{tl(k)}</dt><dd>{tl(what)}</dd>
      {/each}
    </dl>
  </div>
  {/if}

  {#if !pwa.installed && (pwa.canInstall || ios)}
    <div class="card">
      <h3>{tl('App')}</h3>
      {#if pwa.canInstall}
        <p>{tl('Install Groove: its own window, an icon on the screen, works offline.')}</p>
        <button onclick={() => void install()}>{tl('Install')}</button>
      {:else}
        <p>{tl('On iPhone: the Share button in Safari → “Add to Home Screen”. After the first open it works offline.')}</p>
      {/if}
    </div>
  {/if}

  {#if status}<p class="status" role="status">{status}</p>{/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</section>

<style>
  .page { display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 4px 4px 0; font-size: 18px; }
  h3 { margin: 0; font-size: 15px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  p { margin: 0; font-size: 14px; color: var(--dim); }
  dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 14px; }
  dt { font-variant-numeric: tabular-nums; color: var(--text); }
  dd { margin: 0; color: var(--dim); }
  .seg2 { display: flex; gap: 4px; }
  .seg2 button { min-width: 96px; }
  .seg2 .sel { background: var(--hit); color: var(--on-hit); border-color: var(--hit); }
  .status { padding: 0 4px; }
  .err { padding: 0 4px; color: var(--err); }
  .rec { background: #7a1f1f; border-color: #c33; }
.note { min-height: 18px; font-size: 14px; color: var(--hit); }
  .url { min-height: 44px; font: inherit; font-size: 15px; color: var(--text); background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
</style>
