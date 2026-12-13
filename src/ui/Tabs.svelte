<script lang="ts">
  import { i18n, setLang, tl } from '../i18n.svelte';
  export type TabId = 'session' | 'steps' | 'sound' | 'mixer' | 'live' | 'more' | 'visuals';
  const TABS: { id: TabId; label: string }[] = [
    { id: 'session', label: 'Session' },
    { id: 'steps', label: 'Steps' },
    { id: 'sound', label: 'Sound' },
    { id: 'mixer', label: 'Mixer' },
    { id: 'live', label: 'Live' },
    { id: 'more', label: 'More' },
  ];
  let { tab, onTab }: { tab: TabId; onTab: (t: TabId) => void } = $props();
</script>

<div class="tabs" role="tablist" data-tour="tabs">
  {#each TABS as tb}
    <button role="tab" aria-selected={tb.id === tab} class:sel={tb.id === tab} onclick={() => onTab(tb.id)}>{tl(tb.label)}</button>
  {/each}
  <button
    class="lang"
    onclick={() => setLang(i18n.lang === 'en' ? 'uk' : 'en')}
    aria-label={i18n.lang === 'en' ? 'Switch to Ukrainian' : 'Перейти на англійську'}
    lang={i18n.lang === 'en' ? 'uk' : 'en'}
  >{i18n.lang === 'en' ? 'UA' : 'EN'}</button>
</div>

<style>
  .tabs {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 10;
    display: grid; grid-template-columns: repeat(6, 1fr) var(--ctl); gap: 0;
    padding: 4px 0 calc(4px + env(safe-area-inset-bottom));
    background: var(--surface-1); border-top: 1px solid var(--border);
  }
  button { min-width: 0; padding: 0; font-size: var(--fs-label); letter-spacing: -0.3px; border-width: 0; min-height: var(--ctl); border-radius: var(--r-ctl); color: var(--text-2); background: transparent; border-color: transparent; }
  .lang { padding: 0; border-width: 1px; font-size: var(--fs-label); font-weight: 600; color: var(--accent); border-color: var(--border); }
  .sel { background: var(--surface-2); color: var(--text-1); border-color: var(--border); box-shadow: inset 0 -3px 0 var(--accent); }
</style>
