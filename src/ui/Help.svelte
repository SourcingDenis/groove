<script lang="ts" module>
  import { hintSeen, dismissHint } from '../tour';
  // every "?" glows orange until any one of them has been opened once: it teaches the pattern, then stops nagging
  let learned = $state(hintSeen('help.any'));
  const learn = () => { if (!learned) { dismissHint('help.any'); learned = true; } };
</script>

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
      class:glow={!learned}
      type="button"
      aria-label={tl('Help')}
      title={tl('Help')}
      aria-expanded={open}
      aria-controls={id}
      onclick={() => { open = !open; if (open) learn(); }}
      onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }}
    ><Icon name="help" size={14} /></button>
    {#if open}<span class="tip" {id} role="note">{text}</span>{/if}
  </span>
{/if}

<style>
  .help { display: block; font-size: var(--fs-label); }
  .q { --glow: #ff8a1f; position: relative; min-width: 24px; min-height: 24px; padding: 0; border-radius: 50%; color: var(--text-2); background: transparent; display: inline-flex; align-items: center; justify-content: center; }
  .q[aria-expanded='true'] { background: var(--surface-3); color: var(--text-1); }
  /* a larger touch target than the 24 px drawn: the inset is measured from the padding box, inside the border, so 12 px a side gives 44+ */
  .q::before { content: ''; position: absolute; inset: -12px; }

  /* until the first open: an orange glow with a ring that spreads and fades */
  .q.glow { color: var(--glow); border: 1.5px solid var(--glow); box-shadow: 0 0 6px 1px color-mix(in srgb, var(--glow) 70%, transparent); animation: glow 1.8s ease-in-out infinite; }
  .q.glow::after { content: ''; position: absolute; inset: -2px; border-radius: 50%; border: 2px solid var(--glow); opacity: 0; animation: ring 1.8s ease-out infinite; pointer-events: none; }
  @keyframes glow {
    0%, 100% { box-shadow: 0 0 4px 1px color-mix(in srgb, var(--glow) 55%, transparent); }
    50% { box-shadow: 0 0 14px 4px color-mix(in srgb, var(--glow) 85%, transparent); }
  }
  @keyframes ring { 0% { transform: scale(1); opacity: .8; } 100% { transform: scale(2.1); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .q.glow { animation: none; box-shadow: 0 0 10px 2px color-mix(in srgb, var(--glow) 75%, transparent); }
    .q.glow::after { animation: none; display: none; }
  }

  .tip { display: block; margin-top: 4px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); color: var(--text-1); line-height: 1.4; }
</style>
