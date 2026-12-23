<script lang="ts">
  /**
   * The site's header. With `float` (the landing page) it scrolls away with the page, and a small glass bar with the same
   * things comes up at the bottom of the screen instead.
   */
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import { APP_HASH } from './route';
  import Logo from '../Logo.svelte';

  let { float = false }: { float?: boolean } = $props();
  let header: HTMLElement | undefined = $state();
  let away = $state(false);
  $effect(() => {
    if (!float || !header || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => (away = !e.isIntersecting));
    io.observe(header);
    return () => io.disconnect();
  });
</script>

{#snippet items()}
  <a class="brand" href="#/" aria-label={tl('Groove — feature map')}>
    <Logo size={28} />
    <span>Groove</span>
  </a>
  <div class="end">
    <button class="lang" onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')}
      aria-label={tl('Switch language')}>{i18n.lang === 'uk' ? 'EN' : 'UA'}</button>
    <a class="btn primary" href={APP_HASH}>{tl('Open Groove')}</a>
  </div>
{/snippet}

<header class="bar" class:float bind:this={header}>{@render items()}</header>
{#if float}<div class="glass" class:on={away} inert={!away}>{@render items()}</div>{/if}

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
  .bar.float { position: relative; }

  /* a drop of glass over the page: what is under it shows through, the edges catch the light */
  .glass {
    position: fixed;
    left: 50%;
    bottom: max(12px, env(safe-area-inset-bottom));
    z-index: 5;
    display: flex;
    align-items: center;
    gap: var(--s-4);
    box-sizing: border-box;
    max-width: calc(100vw - 24px);
    padding: 6px 6px 6px 14px;
    white-space: nowrap;
    border: 1px solid rgba(255, 255, 255, .16);
    border-radius: 999px;
    background: linear-gradient(180deg, rgba(255, 255, 255, .14), rgba(255, 255, 255, .03) 45%, rgba(255, 255, 255, .08)), color-mix(in srgb, var(--surface-1) 42%, transparent);
    -webkit-backdrop-filter: blur(16px) saturate(190%) brightness(1.1);
    backdrop-filter: blur(16px) saturate(190%) brightness(1.1);
    box-shadow: inset 0 1px 1px rgba(255, 255, 255, .35), inset 0 -1px 1px rgba(255, 255, 255, .12), inset 0 0 14px rgba(255, 255, 255, .06), 0 10px 32px rgba(0, 0, 0, .45);
    opacity: 0;
    transform: translate(-50%, 24px) scale(.94);
    pointer-events: none;
    transition: opacity .2s ease, transform .45s cubic-bezier(.2, 1.3, .4, 1);
  }
  .glass.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
  .glass .lang { background: rgba(255, 255, 255, .08); border-color: transparent; border-radius: 999px; }
  .glass .end .btn { border-radius: 999px; }
  @media (max-width: 350px) { .glass { gap: 6px; padding-left: 10px; } .glass .end { gap: 6px; } .glass .end .btn { padding: 0 10px; font-size: 13px; } .glass .brand { font-size: 16px; } }
  @media (prefers-reduced-transparency: reduce) { .glass { background: var(--surface-1); } }
  @media (prefers-reduced-motion: reduce) { .glass { transition: none; } }

  .brand { display: flex; align-items: center; gap: var(--s-2); color: var(--text-1); text-decoration: none; font: 700 18px var(--mono); letter-spacing: -0.02em; }
  .brand :global(.logo) { border-radius: 6px; }
  .end { display: flex; align-items: center; gap: var(--s-2); }
  .lang { min-height: 40px; min-width: 44px; padding: 0 var(--s-2); font: 600 13px var(--mono); }
</style>
