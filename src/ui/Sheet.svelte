<script lang="ts">
  import Icon from './Icon.svelte';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';

  interface Props { title: string; onClose: () => void; children: Snippet }
  let { title, onClose, children }: Props = $props();
  let dlg: HTMLDialogElement | undefined = $state();

  onMount(() => {
    dlg?.showModal();
    return () => dlg?.close();
  });
  function backdrop(e: MouseEvent) {
    if (e.target === dlg) onClose();
  }
</script>

<!-- the native dialog gives a focus trap, Escape and a backdrop -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dlg} class="sheet" aria-label={title} onclose={onClose} onclick={backdrop}>
  <header>
    <h2>{title}</h2>
    <button class="x" onclick={onClose} aria-label={tl('Close')}><Icon name="close" /></button>
  </header>
  <div class="body">{@render children()}</div>
</dialog>

<style>
  .sheet {
    padding: 0; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface-0); color: var(--text-1);
    width: min(560px, 100vw - 16px); max-height: calc(100dvh - 16px); margin: auto;
  }
  .sheet::backdrop { background: var(--scrim); }
  .sheet[open] { display: flex; flex-direction: column; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 6px 6px 6px 14px; background: var(--surface-1); border-bottom: 1px solid var(--border); flex: 0 0 auto; }
  h2 { margin: 0; font-size: var(--fs-value); }
  .x { min-width: var(--ctl); }
  .body { overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
</style>
