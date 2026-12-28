<script lang="ts">
  /**
   * The phone's browser was asked for the desktop site: it draws the page far wider than the screen and ignores our viewport tag,
   * so everything is tiny. A page can't switch that off; it can say where the switch is.
   */
  import { tl } from '../i18n.svelte';
  import { layout } from './layout.svelte';

  let closed = $state(false);
</script>

{#if layout.shrunk && !closed}
  <div class="note" role="status">
    <span>{tl('Everything is tiny because “Desktop site” is on. Turn it off in the browser menu.')}</span>
    <button onclick={() => (closed = true)}>{tl('OK')}</button>
  </div>
{/if}

<style>
  /* sized by the page's width: it has to be readable on the shrunken page */
  .note { position: fixed; z-index: 60; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 3vw; padding: 3vw; background: var(--on); color: var(--on-text); font-size: min(3.8vw, 6vh); line-height: 1.3; }
  span { flex: 1; }
  button { flex: none; min-width: 14vw; min-height: 11vw; border: 0; border-radius: 2vw; background: #111; color: #fff; font-size: inherit; }
</style>
