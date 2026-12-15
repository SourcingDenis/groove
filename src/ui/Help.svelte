<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  /** Explanatory text that used to sit in the panel: now one tap away. `text` is already translated. */
  let { text }: { text: string } = $props();
  let open = $state(false);
  const id = $props.id();
</script>

{#if text}
  <span class="help">
    <button
      class="q"
      type="button"
      aria-label={tl('Help')}
      title={tl('Help')}
      aria-expanded={open}
      aria-controls={id}
      onclick={() => (open = !open)}
      onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }}
    ><Icon name="help" size={14} /></button>
    {#if open}<span class="tip" {id} role="note">{text}</span>{/if}
  </span>
{/if}

<style>
  .help { display: block; font-size: var(--fs-label); }
  .q { min-width: 24px; min-height: 24px; padding: 0; border-radius: 50%; color: var(--text-2); background: transparent; display: inline-flex; align-items: center; justify-content: center; }
  .q[aria-expanded='true'] { background: var(--surface-3); color: var(--text-1); }
  .tip { display: block; margin-top: 4px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); color: var(--text-1); line-height: 1.4; }
</style>
