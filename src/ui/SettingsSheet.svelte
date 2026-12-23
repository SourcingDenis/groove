<script lang="ts">
  import { openHelp } from './help/state.svelte';
  import { i18n, setLang, tl } from '../i18n.svelte';
  import { SLOW_OUTPUT, type Engine } from '../engine/engine';
  import type { Project } from '../model';
  import { install, isIos, onPwa, type PwaState } from '../pwa/pwa';
  import { SHORTCUTS } from '../live/input';
  import { layout, setLayoutPref } from './layout.svelte';
  import { applyTheme, loadTheme, type Theme } from './theme';
  import { ACCOUNTS } from '../connect/account.svelte';
  import AccountPanel from './AccountPanel.svelte';
  import LinkPanel from './LinkPanel.svelte';
  import SoundKey from './SoundKey.svelte';
  import MidiPanel from './MidiPanel.svelte';
  import Sheet from './Sheet.svelte';
  import type { Link } from '../live/link';
  import { Midi } from '../live/midi';

  interface Props { project: Project; engine: Engine; midi: Midi; midiVersion: number; link: Link; linkVersion: number; onTour: () => void; onClose: () => void }
  let { project, engine, midi, midiVersion, link, linkVersion, onTour, onClose }: Props = $props();

  let pwa = $state<PwaState>({ update: false, canInstall: false, installed: false });
  $effect(() => onPwa((s) => (pwa = s)));
  let theme = $state<Theme>(loadTheme());
  function setTheme(t: Theme) {
    theme = t;
    applyTheme(t);
  }
  // measured by the browser, and only once sound has been running
  let delay = $state(0);
  $effect(() => {
    const read = () => (delay = engine.isBuilt ? engine.outputLatency() : 0);
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  });
  const ios = isIos();
  // shortcuts only matter with a physical keyboard, which comes with a mouse or trackpad
  const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: fine)').matches;
</script>

<Sheet title={tl('Settings')} {onClose}>
  {#if ACCOUNTS}
    <div class="card">
      <h3>{tl('Account')}</h3>
      <AccountPanel />
    </div>
  {/if}

  <div class="card">
    <h3>{tl('Language')}</h3>
    <div class="seg2" role="group" aria-label={tl('Language')}>
      <button class:sel={i18n.lang === 'en'} aria-pressed={i18n.lang === 'en'} lang="en" onclick={() => setLang('en')}>English</button>
      <button class:sel={i18n.lang === 'uk'} aria-pressed={i18n.lang === 'uk'} lang="uk" onclick={() => setLang('uk')}>Українська</button>
    </div>
  </div>

  <div class="card">
    <h3>{tl('Appearance')}</h3>
    <div class="seg2" role="group" aria-label={tl('Theme')}>
      <button class:sel={theme === 'dark'} aria-pressed={theme === 'dark'} onclick={() => setTheme('dark')}>{tl('Dark')}</button>
      <button class:sel={theme === 'light'} aria-pressed={theme === 'light'} onclick={() => setTheme('light')}>{tl('Light')}</button>
    </div>
  </div>

  <div class="card">
    <h3>{tl('Sound delay')}</h3>
    <p>{delay ? tl('Your headphones or speakers: {n} ms.', { n: Math.round(delay * 1000) }) : tl('Press Play and come back: the browser measures it while sound is running.')}
    {#if delay >= SLOW_OUTPUT}{tl('That is a lot, most likely Bluetooth. The playhead and recording allow for it, but keys and pads will sound late: play by hand over a wire or the speakers.')}{/if}</p>
  </div>

  <div class="card">
    <h3>{tl('Sound from words')}</h3>
    <SoundKey />
  </div>

  {#if Midi.supported}
    <MidiPanel {midi} version={midiVersion} {project} />
  {/if}

  <!-- the program it needs runs on a computer -->
  {#if finePointer}
    <LinkPanel {link} version={linkVersion} />
  {/if}

  {#if finePointer}
    <div class="card">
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

  <div class="card">
    <h3>{tl('Help')}</h3>
    <p>{tl('Every feature, step by step')}</p>
    <button onclick={() => { onClose(); openHelp(); }}>{tl('Knowledge base')}</button>
    <p>{tl('A one-minute walk through every part of the app.')}</p>
    <button data-tour="tour-again" onclick={() => { onClose(); onTour(); }}>{tl('Show the tour again')}</button>
    <a class="map" href="#/">{tl('What Groove can do')}</a>
  </div>

  <!-- a phone always gets the phone's interface: nothing to choose there -->
  {#if !layout.handheld}
    <details class="card">
      <summary>{tl('Advanced')}</summary>
      <h3>{tl('Layout')}</h3>
      <p>{tl('Wide screens with a mouse get a desktop layout. Pick one to override.')}</p>
      <div class="seg2" role="group" aria-label={tl('Layout')}>
        {#each ['auto', 'desktop', 'mobile'] as l}
          <button class:sel={layout.pref === l} aria-pressed={layout.pref === l} onclick={() => setLayoutPref(l as 'auto' | 'desktop' | 'mobile')}>{tl(l === 'auto' ? 'Auto' : l === 'desktop' ? 'Desktop' : 'Mobile')}</button>
        {/each}
      </div>
    </details>
  {/if}
</Sheet>

<style>
  .map { color: var(--accent); font-size: var(--fs-body); padding: var(--s-2) 0; }
  h3 { margin: 0; font-size: var(--fs-body); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  summary { min-height: var(--ctl); display: flex; align-items: center; cursor: pointer; font-size: var(--fs-body); color: var(--text-2); }
  summary::before { content: '▸'; margin-right: 6px; }
  details[open] summary::before { content: '▾'; }
  details h3, details p { margin-bottom: 8px; }
  dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: var(--fs-body); }
  dt { font-variant-numeric: tabular-nums; color: var(--text-1); }
  dd { margin: 0; color: var(--text-2); }
  .seg2 { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg2 button { min-width: 96px; }
  .seg2 .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
