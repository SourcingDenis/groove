<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { hintSeen, dismissHint } from '../tour';
  interface Props {
    id: string;
    text: string;
    /** a button on the card; pressing it also closes the hint for good (English label, passed through tl) */
    action?: { label: string; run: () => void };
    /** told when the hint is closed with its cross or its button */
    onclose?: () => void;
  }
  let { id, text, action, onclose }: Props = $props();
  let gone = $state(false);
  const shown = $derived(!gone && !hintSeen(id));
  function close() { dismissHint(id); gone = true; onclose?.(); }
</script>

{#if shown}
  <p class="hint-card" role="note">
    <span>{tl(text)}</span>
    {#if action}<button class="act" onclick={() => { close(); action.run(); }}>{tl(action.label)}</button>{/if}
    <button class="x" aria-label={tl('Dismiss')} onclick={close}><Icon name="close" /></button>
  </p>
{/if}

<style>
  .hint-card { display: flex; gap: 8px; align-items: flex-start; margin: 6px 0; padding: 8px 10px; border-radius: 8px;
    background: var(--surface-2); color: var(--text-1); font-size: var(--fs-label); line-height: 1.35; }
  .hint-card span { flex: 1; }
  .act { align-self: center; flex: 0 0 auto; min-height: var(--ctl); padding: 0 12px; border-radius: 999px; font-size: var(--fs-body); font-weight: 600;
    color: var(--on-accent); background: var(--accent); border-color: var(--accent); }
  /* a full-size touch target that does not make the card taller: the margins give the extra size back */
  .x { background: none; border: 0; color: inherit; cursor: pointer; min-width: var(--ctl); min-height: var(--ctl); margin: -8px -10px -8px 0; }
</style>
