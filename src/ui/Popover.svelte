<script lang="ts">
  import type { Snippet } from 'svelte';

  /** A button with a small window under it. Escape, or a press anywhere else, closes the window. */
  interface Props {
    /** what the window is called */
    label: string;
    /** what the button shows */
    face: Snippet;
    children: Snippet<[close: () => void]>;
    kind?: 'menu' | 'dialog';
    /** the button's name, when what it shows is no words */
    name?: string;
    title?: string;
    /** classes of the button */
    button?: string;
    pressed?: boolean;
    /** the window lines up with the button's left edge rather than its right */
    left?: boolean;
    width?: number;
    tour?: string;
  }
  let { label, face, children, kind = 'menu', name, title, button = '', pressed = false, left = false, width = 300, tour }: Props = $props();

  let open = $state(false);
  let el: HTMLElement | undefined = $state();
  let opener: HTMLButtonElement | undefined = $state();
  const close = () => (open = false);
  function outside(e: PointerEvent) {
    if (open && el && !el.contains(e.target as Node)) open = false;
  }
  function key(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    open = false;
    opener?.focus();
    e.stopPropagation();
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={key} />

<div class="wrap" bind:this={el} data-tour={tour}>
  <button bind:this={opener} class={button} class:on={pressed} aria-haspopup={kind} aria-expanded={open} aria-label={name} {title} onclick={() => (open = !open)}>{@render face()}</button>
  {#if open}
    <div class="pop" class:left role={kind} aria-label={label} style:width={`min(${width}px, calc(100vw - 16px))`}>
      {@render children(close)}
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  .wrap > button { white-space: nowrap; }
  .pop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 20; max-height: calc(100dvh - 72px); overflow: auto; display: flex; flex-direction: column; gap: 2px; background: var(--surface-1); border-radius: var(--r-panel); box-shadow: 0 6px 24px rgba(0, 0, 0, .5); padding: 4px; }
  .pop.left { right: auto; left: 0; }
  /* the rows of a menu: what it does, and a line that says more */
  .pop :global(.item) { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 6px 10px; background: transparent; }
  .pop :global(.item:hover:not(:disabled)) { background: var(--surface-2); }
  .pop :global(.item[aria-checked='true']) { box-shadow: inset 3px 0 0 var(--record); }
  .pop :global(.item small) { font-size: var(--fs-label); color: var(--text-2); white-space: normal; }
  @media (max-width: 599px) { .pop, .pop.left { position: fixed; left: 8px; right: 8px; width: auto !important; top: auto; max-height: 70dvh; } }
</style>
