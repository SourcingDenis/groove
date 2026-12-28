<script lang="ts">
  /**
   * The site's header. With `float` (the landing page) there is none: a small glass bar with the same things comes up at
   * the bottom of the screen after the first scroll. It is the last thing on the page and only sticks to the screen's edge
   * on the way: at the end it comes to rest in the footer and unfolds into its last line.
   */
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import SignInCta from './SignInCta.svelte';
  import Logo from '../Logo.svelte';
  import { BEATS_HREF, MAKE_HASH } from './route';

  /** `onSame`: the brand's link to the page that is already open goes to its top */
  let { float = false, onSame }: { float?: boolean; onSame?: () => void } = $props();
  let y = $state(0);
  let h = $state(0);
  const away = $derived(y > 40);
  const docked = $derived(away && y + h >= document.documentElement.scrollHeight - 40);
</script>

<svelte:window bind:scrollY={y} bind:innerHeight={h} />

{#snippet items()}
  <a class="brand" href="#/" onclick={() => { if (float) onSame?.(); }} aria-label={tl('Groove — start page')}>
    <Logo size={28} />
    <span>Groove</span>
  </a>
  {#if float}<p class="free">{tl('Free, works offline, nothing to install.')}</p>{/if}
  <div class="end">
    <a class="beats" href={MAKE_HASH}>{tl('Make a track')}</a>
    <a class="beats" href={BEATS_HREF}>{tl('Beats')}</a>
    <button class="lang" onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')}
      aria-label={tl('Switch language')}>{i18n.lang === 'uk' ? 'EN' : 'UA'}</button>
    <SignInCta small />
  </div>
{/snippet}

{#if float}<div class="float"><div class="glass" class:on={away} class:docked inert={!away}>{@render items()}</div></div>{:else}<header class="bar">{@render items()}</header>{/if}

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

  /* a drop of glass over the page: what is under it shows through, the edges catch the light */
  .float { --edge: max(12px, env(safe-area-inset-bottom)); position: sticky; bottom: var(--edge); z-index: 5; display: flex; justify-content: center; height: 54px; max-width: 1200px; margin: calc(-54px - var(--edge)) auto var(--edge); padding: 0 var(--pad); box-sizing: border-box; pointer-events: none; }
  .glass {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--s-4);
    box-sizing: border-box;
    max-width: 100%;
    padding: 6px 6px 6px 14px;
    white-space: nowrap;
    border: 1px solid rgba(255, 255, 255, .16);
    border-radius: 999px;
    background: linear-gradient(180deg, rgba(255, 255, 255, .14), rgba(255, 255, 255, .03) 45%, rgba(255, 255, 255, .08)), color-mix(in srgb, var(--surface-1) 42%, transparent);
    -webkit-backdrop-filter: blur(16px) saturate(190%) brightness(1.1);
    backdrop-filter: blur(16px) saturate(190%) brightness(1.1);
    box-shadow: inset 0 1px 1px rgba(255, 255, 255, .35), inset 0 -1px 1px rgba(255, 255, 255, .12), inset 0 0 14px rgba(255, 255, 255, .06), 0 10px 32px rgba(0, 0, 0, .45);
    opacity: 0;
    transform: translateY(24px) scale(.94);
    pointer-events: none;
    transition: opacity .2s ease, transform .45s cubic-bezier(.2, 1.3, .4, 1), flex-grow .5s cubic-bezier(.2, .8, .25, 1), box-shadow .4s ease;
  }
  .glass.on { opacity: 1; transform: none; pointer-events: auto; }
  /* at rest it is a line of the footer: as wide as the page, lying on it */
  .glass.docked { flex-grow: 1; box-shadow: inset 0 1px 1px rgba(255, 255, 255, .25), inset 0 -1px 1px rgba(255, 255, 255, .08); }
  .free { flex: 1 1 0; width: 0; margin: 0; overflow: hidden; font-size: var(--fs-body); color: var(--text-2); opacity: 0; transition: opacity .15s ease; }
  .docked .free { opacity: 1; transition: opacity .35s ease .2s; }
  @media (max-width: 699px) { .free { display: none; } }
  .glass .lang { background: rgba(255, 255, 255, .08); border-color: transparent; border-radius: 999px; }
  .glass .end :global(.btn) { border-radius: 999px; }
  @media (max-width: 350px) { .float { padding: 0 var(--s-2); } .glass { gap: 6px; padding-left: 10px; } .glass .end { gap: 6px; } .glass .end :global(.btn) { padding: 0 10px; font-size: var(--fs-label); } .glass .brand { font-size: var(--fs-title); } }
  @media (prefers-reduced-transparency: reduce) { .glass { background: var(--surface-1); } }
  @media (prefers-reduced-motion: reduce) { .glass, .free { transition: none; } }

  .brand { display: flex; align-items: center; gap: var(--s-2); color: var(--text-1); text-decoration: none; font: 700 var(--fs-value) var(--font); }
  .brand :global(.logo) { border-radius: 6px; }
  .end { display: flex; align-items: center; gap: var(--s-2); }
  .beats { padding: 10px var(--s-2); font: 600 var(--fs-body) var(--font); color: var(--text-1); text-decoration: none; }
  .beats:hover { text-decoration: underline; text-underline-offset: 4px; }
  .end :global(.btn) { white-space: nowrap; }
  @media (max-width: 350px) { .bar { gap: var(--s-2); } .bar .end :global(.btn) { padding: 0 10px; font-size: var(--fs-label); } }
  @media (max-width: 480px) { .beats { display: none; } }
  .lang { min-height: 40px; min-width: 44px; padding: 0 var(--s-2); font: 600 var(--fs-label) var(--font); }
</style>
