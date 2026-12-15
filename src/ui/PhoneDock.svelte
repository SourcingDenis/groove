<script lang="ts" module>
  export type PhoneTab = 'ideas' | 'clips' | 'steps' | 'sound' | 'arrange' | 'mix' | 'perform';
</script>

<script lang="ts">
  import { tl } from '../i18n.svelte';
  import RecordMenu from './RecordMenu.svelte';

  interface Props {
    tab: PhoneTab;
    onTab: (t: PhoneTab) => void;
    playing: boolean;
    onToggle: () => void;
    recNotes: boolean;
    recSet: boolean;
    busy: boolean;
    renderHint: string;
    onRecNotes: () => void;
    onRecSet: () => void;
    onRender: () => void;
    stemsHint: string;
    onStems: () => void;
    /** the arrangement plays instead of the clips */
    song: boolean;
    onSong: () => void;
    bpm: number;
    onBpm: (bpm: number) => void;
    pattern: number;
    patterns: number;
    onPattern: (i: number) => void;
  }
  let p: Props = $props();

  const TABS: { id: PhoneTab; label: string }[] = [
    { id: 'ideas', label: 'Ideas' },
    { id: 'clips', label: 'Clips' },
    { id: 'steps', label: 'Steps' },
    { id: 'sound', label: 'Sound' },
    { id: 'arrange', label: 'Timeline' },
    { id: 'mix', label: 'Mixer' },
    { id: 'perform', label: 'Live' },
  ];

  // the tempo number turns into a field when tapped
  let editing = $state(false);
  let draft = $state<string | number>('');
  let input: HTMLInputElement | undefined = $state();
  function startEdit() {
    draft = String(p.bpm);
    editing = true;
    queueMicrotask(() => { input?.focus(); input?.select(); });
  }
  function commit() {
    if (!editing) return;
    editing = false;
    const n = parseFloat(String(draft).replace(',', '.'));
    if (Number.isFinite(n)) p.onBpm(n);
  }
  const step = (d: number) => p.onPattern((p.pattern + d + p.patterns) % p.patterns);
</script>

<div class="shell">
<nav class="dock" aria-label={tl('Transport and views')}>
  <div class="transport" data-tour="transport">
    <button class="play" class:on={p.playing} onclick={p.onToggle} aria-label={p.playing ? tl('Stop') : tl('Play')}>
      {#if p.playing}<i class="sq" aria-hidden="true"></i>{:else}<i class="tri" aria-hidden="true"></i>{/if}
    </button>
    <RecordMenu round recNotes={p.recNotes} recSet={p.recSet} busy={p.busy} renderHint={p.renderHint} onRecNotes={p.onRecNotes} onRecSet={p.onRecSet} onRender={p.onRender} stemsHint={p.stemsHint} onStems={p.onStems} />
    <button class="song" class:on={p.song} aria-pressed={p.song} onclick={p.onSong} title={tl('Play the arrangement')}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h9M3 10h14M3 15h6" /></svg>
      <span>{tl('Song')}</span>
    </button>
    <div class="pill bpm" role="group" aria-label={tl('Tempo')}>
      <button onclick={() => p.onBpm(p.bpm - 1)} aria-label={tl('Slower')}>−</button>
      {#if editing}
        <input bind:this={input} bind:value={draft} type="number" inputmode="decimal" min="30" max="300" aria-label="BPM" onblur={commit} onkeydown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') editing = false; }} />
      {:else}
        <button class="num" onclick={startEdit} aria-label={tl('BPM {bpm}, tap to type', { bpm: p.bpm })}>{p.bpm}</button>
      {/if}
      <button onclick={() => p.onBpm(p.bpm + 1)} aria-label={tl('Faster')}>+</button>
    </div>
    <div class="pill pat" role="group" aria-label={tl('Scene')}>
      <button onclick={() => step(-1)} aria-label={tl('Previous scene')}>‹</button>
      <span class="num" aria-live="polite">{tl('P{n}', { n: p.pattern + 1 })}</span>
      <button onclick={() => step(1)} aria-label={tl('Next scene')}>›</button>
    </div>
  </div>

  <div class="tabs" data-tour="tabs">
    {#each TABS as t}
      <button class:sel={t.id === p.tab} aria-current={t.id === p.tab ? 'page' : undefined} onclick={() => p.onTab(t.id)}>
        <span class="ico" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            {#if t.id === 'ideas'}<path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />
            {:else if t.id === 'clips'}<rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" />
            {:else if t.id === 'steps'}<rect x="3" y="7" width="4" height="10" rx="1" /><rect x="10" y="7" width="4" height="10" rx="1" /><rect x="17" y="7" width="4" height="10" rx="1" />
            {:else if t.id === 'sound'}<path d="M2 12h3l2-6 3 12 3-14 3 12 2-4h4" fill="none" />
            {:else if t.id === 'arrange'}<path d="M3 6h10M3 12h16M3 18h7" fill="none" />
            {:else if t.id === 'mix'}<path d="M6 3v18M12 3v18M18 3v18" fill="none" /><rect x="3.5" y="13" width="5" height="3" rx="1" /><rect x="9.5" y="6" width="5" height="3" rx="1" /><rect x="15.5" y="10" width="5" height="3" rx="1" />
            {:else}<path d="M13 2 5 14h6l-1 8 8-12h-6z" />{/if}
          </svg>
        </span>
        <span class="lbl">{tl(t.label)}</span>
      </button>
    {/each}
  </div>
</nav>
</div>

<style>
  /* fixed strip under and around the dock: blurs and dims whatever scrolls beneath it, fading out above the dock */
  .shell { position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; padding: 28px 6px calc(6px + env(safe-area-inset-bottom)); pointer-events: none; }
  .shell::before {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--surface-0) 70%, transparent) 55%);
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    -webkit-mask-image: linear-gradient(to bottom, transparent, #000 32px); mask-image: linear-gradient(to bottom, transparent, #000 32px);
  }
  .dock {
    position: relative; pointer-events: auto;
    display: flex; flex-direction: column; gap: 6px; padding: 6px 6px 2px;
    background: color-mix(in srgb, var(--surface-1) 92%, transparent); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid var(--divider); border-radius: 24px; box-shadow: 0 -6px 24px rgba(0, 0, 0, .35);
  }
  .transport { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .play { flex: 0 0 46px; height: 46px; padding: 0; border-radius: 50%; display: grid; place-items: center; background: var(--text-1); border-color: var(--text-1); }
  .play .tri { width: 0; height: 0; border-style: solid; border-width: 9px 0 9px 15px; border-color: transparent transparent transparent var(--surface-0); margin-left: 4px; }
  .play .sq { width: 15px; height: 15px; border-radius: 2px; background: var(--surface-0); }
  .song { flex: 1 1 0; min-width: 46px; height: 46px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 8px; font-weight: 700; color: var(--accent); border-color: var(--accent); background: transparent; }
  .song.on { background: var(--accent); color: var(--on-accent); }
  .song span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .song svg { flex: 0 0 18px; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
  .pill { flex: 0 0 auto; display: flex; align-items: center; height: 46px; border: 1px solid var(--divider); border-radius: 999px; background: var(--surface-0); }
  .pill button { min-width: 26px; width: 26px; min-height: 44px; padding: 0; border: 0; background: transparent; border-radius: 999px; font-size: var(--fs-value); color: var(--text-2); }
  .pill .num, .pill input { min-width: 2.1em; text-align: center; font-family: var(--mono); font-size: var(--fs-value); font-weight: 600; color: var(--text-1); }
  .pill input { width: 3.4em; min-height: 36px; background: var(--surface-2); border: 1px solid var(--accent); border-radius: 999px; user-select: text; -webkit-user-select: text; }
  .pat .num { min-width: 1.8em; font-size: var(--fs-body); }
  .pill .num:is(button) { width: auto; padding: 0 2px; }
  .tabs { display: flex; }
  .tabs button { flex: 1 1 0; min-width: 0; min-height: 52px; padding: 2px 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; background: transparent; border: 0; color: var(--text-2); font-size: var(--fs-caption); }
  .ico { display: grid; place-items: center; width: 44px; height: 26px; border-radius: 999px; }
  .ico svg { width: 20px; height: 20px; fill: currentColor; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .tabs .sel { color: var(--text-1); }
  .tabs .sel .ico { background: var(--surface-3); }
  .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 374px) {
    .song span { display: none; }
    .song { flex: 0 0 46px; padding: 0; }
  }
</style>
