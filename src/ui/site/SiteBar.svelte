<script lang="ts">
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import { APP_HASH } from './route';
  import Logo from '../Logo.svelte';
</script>

<header class="bar">
  <a class="brand" href="#/" aria-label={tl('Groove — feature map')}>
    <Logo size={28} />
    <span>Groove</span>
  </a>
  <div class="end">
    <button class="lang" onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')}
      aria-label={tl('Switch language')}>{i18n.lang === 'uk' ? 'EN' : 'UA'}</button>
    <a class="btn primary" href={APP_HASH}>{tl('Open Groove')}</a>
  </div>
</header>

<style>
  .bar {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    padding: var(--s-3) var(--pad);
    background: color-mix(in srgb, var(--surface-0) 88%, transparent);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--divider);
  }
  .brand { display: flex; align-items: center; gap: var(--s-2); color: var(--text-1); text-decoration: none; font: 700 18px var(--mono); letter-spacing: -0.02em; }
  .brand :global(.logo) { border-radius: 6px; }
  .end { display: flex; align-items: center; gap: var(--s-2); }
  .lang { min-height: 40px; min-width: 44px; padding: 0 var(--s-2); font: 600 13px var(--mono); }
</style>
