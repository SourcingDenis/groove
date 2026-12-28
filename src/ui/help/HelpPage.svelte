<script lang="ts">
  /** The knowledge base as a page of the site: `#/help`, `#/help/<id>`. */
  import { tl } from '../../i18n.svelte';
  import SiteBar from '../site/SiteBar.svelte';
  import HelpBrowser from './HelpBrowser.svelte';

  let { id }: { id: string | null } = $props();
</script>

<SiteBar />

<main class="page">
  <nav class="crumbs" aria-label={tl('Breadcrumbs')}>
    <a href="#/">← {tl('Feature map')}</a>
  </nav>
  <HelpBrowser {id} />
</main>

<style>
  .page { max-width: 1200px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { padding: var(--s-4) 0; font: var(--fs-label) var(--font); }
  .crumbs a { color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { text-decoration: underline; }
</style>
