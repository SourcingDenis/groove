<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { APP_HASH } from './route';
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
    <div class="try">
      <a class="btn primary big" href={APP_HASH}>{tl('Open Groove')} →</a>
      <SignInCta />
    </div>
  </section>
</main>

<style>
  .page { max-width: 1080px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { display: flex; gap: var(--s-2); align-items: center; padding: var(--s-4) 0; font: 13px var(--mono); color: var(--text-2); }
  .crumbs a { color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { color: var(--accent); }
  .page :global(.how) { padding-top: var(--s-4); }
  .close { margin-top: 72px; padding: 32px var(--s-6); display: grid; gap: var(--s-4); justify-items: start; background: var(--surface-1); border: 1px solid var(--divider); border-left: 3px solid var(--accent); border-radius: 6px; }
  .try { display: flex; flex-wrap: wrap; align-items: start; gap: var(--s-3); }
  .close h2 { margin: 0; font: 700 clamp(22px, 3vw, 28px)/1.15 var(--mono); letter-spacing: -0.02em; }
</style>
