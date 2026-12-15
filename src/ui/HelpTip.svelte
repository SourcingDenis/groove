<script lang="ts">
  /**
   * A "?" button that opens a short explanation. Until it has been opened once it glows orange and pulses,
   * so a newcomer notices it; after that it is a quiet button (remembered per tip in localStorage).
   */
  import { tick } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { hintSeen, dismissHint } from '../tour';

  let { id, text }: { id: string; text: string } = $props();
  const key = $derived('help.' + id);
  let opened = $state(false);
  const seen = $derived(opened || hintSeen(key));
  let open = $state(false);
  let btn: HTMLButtonElement | undefined = $state();
  let pop: HTMLDivElement | undefined = $state();
  let pos = $state({ left: 8, top: 0 });
  const uid = $derived(`help-${id}`);

  async function toggle() {
    open = !open;
    if (open) {
      if (!seen) dismissHint(key);
      opened = true;
      await tick();
      place();
    }
  }

  /** under the button, kept inside the screen; above it when there is no room below */
  function place() {
    if (!btn || !pop) return;
    const b = btn.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(b.left + b.width / 2 - w / 2, innerWidth - w - 8));
    const below = b.bottom + 8;
    pos = { left, top: below + h > innerHeight - 8 ? Math.max(8, b.top - h - 8) : below };
  }

  function onDoc(e: Event) {
    if (!open) return;
    const t = e.target as Node;
    if (!btn?.contains(t) && !pop?.contains(t)) open = false;
  }
  function onKey(e: KeyboardEvent) {
    if (open && e.key === 'Escape') { open = false; btn?.focus(); }
  }
</script>

<svelte:window onpointerdown={onDoc} onkeydown={onKey} onresize={place} />

<button
  bind:this={btn}
  class="help"
  class:glow={!seen}
  type="button"
  aria-label={tl('Help')}
  aria-expanded={open}
  aria-controls={uid}
  onclick={toggle}
>?</button>

{#if open}
  <div bind:this={pop} id={uid} class="pop" role="note" style:left="{pos.left}px" style:top="{pos.top}px">{tl(text)}</div>
{/if}

<style>
  .help {
    --glow: #ff8a1f;
    position: relative;
    flex: none;
    width: 26px; height: 26px; min-width: 26px; min-height: 26px; padding: 0;
    display: inline-grid; place-items: center;
    border-radius: 50%;
    border: 1.5px solid var(--text-3);
    background: var(--surface-2);
    color: var(--text-2);
    font: 700 14px/1 var(--mono, monospace);
    cursor: pointer;
    transition: border-color .15s ease, color .15s ease;
  }
  .help:hover, .help:focus-visible { border-color: var(--glow); color: var(--glow); }
  .help:focus-visible { outline: 2px solid var(--glow); outline-offset: 2px; }
  /* a larger touch target than the 26 px drawn */
  .help::before { content: ''; position: absolute; inset: -9px; }

  .help.glow { border-color: var(--glow); color: var(--glow); box-shadow: 0 0 6px 1px color-mix(in srgb, var(--glow) 70%, transparent); animation: glow 1.8s ease-in-out infinite; }
  /* a ring that spreads and fades, behind the steady glow */
  .help.glow::after { content: ''; position: absolute; inset: -2px; border-radius: 50%; border: 2px solid var(--glow); opacity: 0; animation: ring 1.8s ease-out infinite; pointer-events: none; }
  @keyframes glow {
    0%, 100% { box-shadow: 0 0 4px 1px color-mix(in srgb, var(--glow) 55%, transparent); }
    50% { box-shadow: 0 0 14px 4px color-mix(in srgb, var(--glow) 85%, transparent); }
  }
  @keyframes ring { 0% { transform: scale(1); opacity: .8; } 100% { transform: scale(2.1); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .help.glow { animation: none; box-shadow: 0 0 10px 2px color-mix(in srgb, var(--glow) 75%, transparent); }
    .help.glow::after { animation: none; display: none; }
  }

  .pop {
    position: fixed; z-index: 60;
    width: min(300px, calc(100vw - 16px));
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--text-1);
    border: 1px solid #ff8a1f;
    box-shadow: 0 8px 28px rgba(0, 0, 0, .45);
    font: 400 var(--fs-label, 13px)/1.45 var(--font, system-ui);
    text-align: left;
    white-space: normal;
  }
</style>
