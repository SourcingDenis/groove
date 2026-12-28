<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { openHelp } from './help/state.svelte';
  import type { ArticleId } from '../help';
  /**
   * Explanatory text that used to sit in the panel: now one tap away. `text` is already translated.
   * `article` adds the way to the knowledge base; without a text the button opens the article itself.
   */
  let { text = '', article }: { text?: string; article?: ArticleId } = $props();
  let open = $state(false);
  const id = $props.id();
</script>

{#if text || article}
  <span class="help">
    <button
      class="q"
      type="button"
      aria-label={tl('Help')}
      title={tl('Help')}
      aria-expanded={text ? open : undefined}
      aria-controls={text ? id : undefined}
      aria-haspopup={text ? undefined : 'dialog'}
      onclick={() => { if (text) open = !open; else openHelp(article!); }}
      onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }}
    ><Icon name="help" size={14} /></button>
    {#if open}<span class="tip" {id} role="note">{text}{#if article} <button class="more" type="button" onclick={() => openHelp(article)}>{tl('Read more')} ›</button>{/if}</span>{/if}
  </span>
{/if}

<style>
  .help { display: block; font-size: var(--fs-label); }
  .q { position: relative; min-width: 24px; min-height: 24px; padding: 0; border-radius: 50%; color: var(--text-2); background: transparent; display: inline-flex; align-items: center; justify-content: center; }
  .q[aria-expanded='true'] { background: var(--surface-3); color: var(--text-1); }
  /* a larger touch target than the 24 px drawn: the inset is measured from the padding box, inside the border, so 12 px a side gives 44+ */
  .q::before { content: ''; position: absolute; inset: -12px; }

  .more { display: block; margin: 4px 0 -4px; padding: 0; border: 0; background: none; color: var(--text-1); font-size: inherit; text-decoration: underline; }
  .tip { display: block; margin-top: 4px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); color: var(--text-1); line-height: 1.4; }
</style>
