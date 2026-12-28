<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import HowItWorks from './HowItWorks.svelte';
  import SignInCta from './SignInCta.svelte';
  import SiteBar from './SiteBar.svelte';
</script>

<SiteBar />

<main class="page">
  <nav class="crumbs" aria-label={tl('Breadcrumbs')}>
    <a href="#/">← {tl('Feature map')}</a>
    <span aria-hidden="true">/</span>
    <span>{tl('How it works')}</span>
  </nav>

  <HowItWorks />

  <section class="close">
    <h2>{tl('Ready when you are')}</h2>
    <SignInCta />
  </section>
</main>

<style>
  .page { max-width: 1080px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { display: flex; gap: var(--s-2); align-items: center; padding: var(--s-4) 0; font: var(--fs-label) var(--font); color: var(--text-2); }
  /* a finger needs more than the line of text */
  .crumbs a { padding: 14px 0; margin: -14px 0; color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { text-decoration: underline; text-underline-offset: 4px; }
  .page :global(.how) { padding-top: var(--s-4); }
  .close { margin-top: 72px; padding: 32px var(--s-6); display: grid; gap: var(--s-4); justify-items: start; background: var(--surface-1); border-radius: var(--r-panel); }
  .close h2 { margin: 0; font: 700 clamp(22px, 3vw, 28px)/1.15 var(--font); letter-spacing: -0.02em; }
</style>
