<script lang="ts">
  import Icon from './Icon.svelte';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { layout } from './layout.svelte';
  import { sheetOpened } from './sheets';

  interface Props { title: string; /** for reading: wider and taller */ wide?: boolean; onClose: () => void; children: Snippet }
  let { title, wide = false, onClose, children }: Props = $props();
  let dlg: HTMLDialogElement | undefined = $state();

  // On a phone the sheet sits at the bottom, where the thumb is, and a pull on its top edge closes it.
  let dy = $state(0);
  let drag = $state<{ y: number; id: number } | null>(null);
  const CLOSE_PULL = 90;
  function down(e: PointerEvent) {
    // buttons keep their own taps: capturing the pointer would swallow the click on the cross
    if (!layout.phone || (e.target as HTMLElement).closest('button')) return;
    drag = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) dy = Math.max(0, e.clientY - drag.y);
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (dy > CLOSE_PULL) onClose();
    else dy = 0;
  }

  onMount(() => {
    dlg?.showModal();
    const forget = sheetOpened(() => onClose());
    return () => { gone = true; forget(); dlg?.close(); };
  });
  /** taken off the screen, maybe for another sheet: its own late `close` event must not close that one */
  let gone = false;
  // a sheet opened by a hold is under the finger when it lifts: only a press that began on the backdrop closes it
  let pressed = false;
  function backdrop(e: MouseEvent) {
    if (pressed && e.target === dlg) onClose();
    pressed = false;
  }
</script>

<!-- the native dialog gives a focus trap, Escape and a backdrop -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dlg} class="sheet" class:wide class:dragging={drag !== null} style:transform={dy ? `translateY(${dy}px)` : undefined} aria-label={title} onclose={() => { if (!gone) onClose(); }} onpointerdown={(e) => (pressed = e.target === dlg)} onclick={backdrop}>
  <!-- the pull is a shortcut: the cross and the backdrop close the sheet for everyone else -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <h2>{title}</h2>
    <button class="x" onclick={onClose} aria-label={tl('Close')}><Icon name="close" /></button>
  </header>
  <div class="body">{@render children()}</div>
</dialog>

<style>
  .sheet { padding: 0; border-radius: var(--r-panel); background: var(--surface-0); color: var(--text-1); width: min(560px, 100vw - 16px); max-height: calc(100dvh - 16px); margin: auto; }
  .sheet.wide { width: min(760px, 100vw - 16px); height: min(860px, 100dvh - 32px); }
  .sheet::backdrop { background: var(--scrim); }
  .sheet[open] { display: flex; flex-direction: column; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 6px 6px 6px 14px; background: var(--surface-1); border-bottom: 1px solid var(--border); flex: 0 0 auto; }
  h2 { margin: 0; font-size: var(--fs-value); }
  .body { overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
  /* a long list scrolls: its keys are not squeezed until they cut their own words */
  .body > :global(button) { flex-shrink: 0; }

  /* phones (the rule of src/ui/layout.ts PHONE_QUERY): a bottom sheet, with a grabber, clear of the home bar */
  @media (max-width: 599px), (max-height: 500px) and (pointer: coarse) {
    .sheet {
      width: 100%; max-width: min(560px, 100%); max-height: 88dvh; margin: auto auto 0;
      border-radius: var(--r-panel) var(--r-panel) 0 0; border-bottom: 0;
      transition: transform .18s ease-out; animation: rise .2s ease-out;
    }
    .sheet.wide { width: 100%; max-width: 100%; height: 92dvh; max-height: 92dvh; }
    .sheet.dragging { transition: none; }
    header { position: relative; padding-top: 16px; touch-action: none; }
    header::before { content: ''; position: absolute; top: 6px; left: 50%; width: 36px; height: 4px; margin-left: -18px; border-radius: 2px; background: var(--text-3); }
    .body { padding-bottom: calc(8px + env(safe-area-inset-bottom)); }
  }
  @keyframes rise { from { transform: translateY(32px); opacity: .4; } }
  @media (prefers-reduced-motion: reduce) { .sheet { animation: none; transition: none; } }
</style>
