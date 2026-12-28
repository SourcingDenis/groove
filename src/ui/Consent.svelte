<script lang="ts">
  /** May Google count this visit with cookies? Shown until answered; nothing at all where nothing is measured. */
  import { tl } from '../i18n.svelte';
  import { answer, measuring, statistics } from './consent.svelte';
  import { PRIVACY_HASH } from './site/route';
</script>

{#if measuring() && (statistics.answer === null || statistics.ask)}
  <div class="consent" role="region" aria-label={tl('Statistics')}>
    <p>{tl('Allow statistics cookies? They show us which features get used.')} <a href={PRIVACY_HASH}>{tl('What is collected')}</a></p>
    <div>
      <button onclick={() => answer('granted')}>{tl('Allow')}</button>
      <button onclick={() => answer('denied')}>{tl('No')}</button>
    </div>
  </div>
{/if}

<style>
  .consent { position: fixed; z-index: 30; left: max(8px, env(safe-area-inset-left)); right: max(8px, env(safe-area-inset-right)); bottom: max(8px, env(safe-area-inset-bottom)); max-width: 560px; margin-inline: auto; display: flex; align-items: center; gap: var(--s-3); padding: var(--s-2) var(--s-2) var(--s-2) var(--s-3); background: var(--surface-2); --key: var(--surface-3); border: 1px solid var(--divider); border-radius: var(--r-panel); box-shadow: 0 10px 32px var(--scrim); }
  p { flex: 1; margin: 0; font-size: var(--fs-label); color: var(--text-1); }
  a { color: inherit; }
  div div { display: flex; gap: var(--s-1); }
  button { min-width: 56px; }
</style>
