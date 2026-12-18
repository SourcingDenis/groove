<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { hintSeen, dismissHint } from '../tour';
  let { id, text }: { id: string; text: string } = $props();
  let gone = $state(false);
  const shown = $derived(!gone && !hintSeen(id));
  function close() { dismissHint(id); gone = true; }
</script>

{#if shown}
  <p class="hint-card" role="note">
    <span>{tl(text)}</span>
    <button class="x" aria-label={tl('Dismiss')} onclick={close}><Icon name="close" /></button>
  </p>
{/if}

<style>
  .hint-card { display: flex; gap: 8px; align-items: flex-start; margin: 6px 0; padding: 8px 10px; border-radius: 8px;
    background: var(--surface-2); color: var(--text-1); font-size: var(--fs-label); line-height: 1.35; }
  .hint-card span { flex: 1; }
  /* a full-size touch target that does not make the card taller: the margins give the extra size back */
  .x { background: none; border: 0; color: inherit; cursor: pointer; min-width: var(--ctl); min-height: var(--ctl); margin: -8px -10px -8px 0; }
</style>
