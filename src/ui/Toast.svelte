<script lang="ts">
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { dismissToast, toast, undoToast } from './toast.svelte';
</script>

<div class="toasts" role="status" aria-live="polite">
  {#if toast.current}
    <div class="toast">
      <span class="msg">{toast.current.message}</span>
      {#if !toast.current.info}<button class="undo" onclick={undoToast}><Icon name="undo" /> {tl('Undo')}</button>{/if}
      <button class="x" aria-label={tl('Dismiss')} onclick={dismissToast}><Icon name="close" /></button>
    </div>
  {/if}
</div>

<style>
  /* --tray: what a screen keeps above the bottom edge and a message must not cover (SimpleSong's scenes) */
  .toasts { position: fixed; left: 0; right: 0; bottom: calc(12px + var(--tray, 0px) + env(safe-area-inset-bottom)); z-index: 60; display: flex; justify-content: center; pointer-events: none; padding: 0 8px; }
  /* its buttons stand on the darkest ground, so they are made a step lighter than it */
  .toast { --key: color-mix(in srgb, var(--surface-3), var(--text-1) 10%); pointer-events: auto; display: flex; align-items: center; gap: 8px; max-width: 520px; padding: 6px 6px 6px 14px; border-radius: var(--r-panel); background: var(--surface-3); color: var(--text-1); box-shadow: 0 6px 24px #0008; font-size: var(--fs-body); }
  .msg { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .undo { font-weight: 600; }
  .x { background: transparent; }
  @media (max-width: 599px) { .toasts { bottom: calc(84px + var(--tray, 0px) + env(safe-area-inset-bottom)); } }
</style>
