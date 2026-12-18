<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Pattern } from '../model';
  interface Props {
    patterns: Pattern[];
    current: number;
    playingPattern: number;
    queued: number | null;
    onPick: (i: number) => void;
    onCopy?: () => void;
    onPaste?: () => void;
    onClear?: () => void;
    tools?: boolean;
    /** on a phone, one row that scrolls sideways instead of two (or four) rows of pads */
    strip?: boolean;
  }
  let { patterns, current, playingPattern, queued, onPick, onCopy, onPaste, onClear, tools = true, strip = false }: Props = $props();

  let padsEl: HTMLElement | undefined = $state();
  // keep the chosen scene in sight in the strip
  $effect(() => {
    const el = padsEl?.children[current] as HTMLElement | undefined;
    if (!strip || !el || !padsEl || padsEl.scrollWidth <= padsEl.clientWidth) return;
    padsEl.scrollTo({ left: el.offsetLeft - (padsEl.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  });

  const hasNotes = (p: Pattern) => p.steps.some((row) => row.some((s) => s.on));
</script>

<section class="panel">
  <div class="pads" class:strip bind:this={padsEl}>
    {#each patterns as p, i}
      <button
        class="pad"
        class:sel={i === current}
        class:live={i === playingPattern}
        class:next={i === queued}
        onclick={() => onPick(i)}
        aria-pressed={i === current}
      >
        {#if hasNotes(p)}<i class="dot" aria-hidden="true"></i>{/if}
        <span class="n">{i + 1}</span>
        <span class="name">{p.name}</span>
        <i class="bar" aria-hidden="true"></i>
      </button>
    {/each}
  </div>
  {#if tools}
    <div class="tools">
      <button onclick={onCopy}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="10" height="11" rx="2" /><path d="M13.5 4.5v-1a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 3.5v9A1.5 1.5 0 0 0 5 14h1" /></svg>{tl('Copy')}</button>
      <button onclick={onPaste}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="4" width="12" height="14" rx="2" /><rect x="7" y="2" width="6" height="4" rx="1" /></svg>{tl('Paste')}</button>
      <button class="danger" onclick={onClear}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 17h9M3.5 12.5l7-7 5 5-5 5h-3z" /></svg>{tl('Clear')}</button>
    </div>
  {/if}
</section>

<style>
  .panel { background: var(--surface-1); border: 1px solid var(--divider); border-radius: var(--r-panel); padding: 6px; display: flex; flex-direction: column; gap: 6px; }
  .pads { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
  .pad { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 0; padding: 6px 0 8px; min-width: 0; min-height: 60px; background: var(--surface-2); border-color: var(--divider); }
  .n { font-size: var(--fs-value); font-weight: 600; line-height: 1.2; }
  .dot { position: absolute; top: 5px; right: 6px; width: 6px; height: 6px; border-radius: 50%; background: var(--text-1); }
  .name { font-size: 11px; line-height: 1.1; color: var(--text-2); max-width: 100%; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; padding: 0 1px; letter-spacing: -.02em; }
  .bar { position: absolute; left: 25%; right: 25%; bottom: 4px; height: 3px; border-radius: 2px; background: var(--surface-3); }
  .sel { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .sel .name { color: var(--on-text); opacity: .7; }
  .sel .dot { background: var(--on-text); }
  .sel .bar { background: color-mix(in srgb, var(--on-text) 30%, transparent); }
  .live .bar { background: var(--accent); }
  .live { border-color: var(--accent); }
  .next { border-color: var(--accent); border-style: dashed; }
  .tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .tools button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: var(--surface-2); border-color: var(--divider); }
  .tools svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; color: var(--text-2); }
  :global([data-density='pointer']) .pad { min-height: 44px; padding: 2px 2px 10px; }
  :global([data-density='pointer']) .name { -webkit-line-clamp: 1; line-clamp: 1; }
  /* 8 pads can't be 44px wide below ~410px (the phone page pads its sides, the panel too): one sideways strip, or 4 x 4 */
  @media (max-width: 409px) {
    .pads:not(.strip) { grid-template-columns: repeat(4, 1fr); }
    .pads.strip { display: flex; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; }
    .pads.strip::-webkit-scrollbar { display: none; }
    .pads.strip .pad { flex: 0 0 56px; scroll-snap-align: start; }
  }
</style>
