<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  export type ViewId = 'ideas' | 'muse' | 'create' | 'map' | 'rack' | 'arrange' | 'mix' | 'perform';
  const VIEWS: { id: ViewId; label: string; icon: IconName }[] = [
    { id: 'ideas', label: 'Ideas', icon: 'nav-ideas' },
    { id: 'muse', label: 'Muse', icon: 'nav-muse' },
    { id: 'create', label: 'Clips', icon: 'nav-create' },
    { id: 'map', label: 'Map', icon: 'nav-map' },
    { id: 'rack', label: 'Rack', icon: 'nav-rack' },
    { id: 'arrange', label: 'Song', icon: 'nav-arrange' },
    { id: 'mix', label: 'Mix', icon: 'nav-mix' },
    { id: 'perform', label: 'Pads', icon: 'pads' },
  ];
  /** the rail reads as the way a track goes: find something, make it, play it. The first view of each part carries its name. */
  const STARTS: Partial<Record<ViewId, string>> = { ideas: 'Find', create: 'Make', perform: 'Play' };
  /** `rack`: a wide screen, where the devices of the rack have room.
   *  `fixed`: pinned to the screen (bottom bar below 600 px, side rail from 600 px); otherwise a plain side rail inside a grid cell */
  let { view, onView, fixed = true, rack = false }: { view: ViewId; onView: (v: ViewId) => void; fixed?: boolean; rack?: boolean } = $props();
</script>

<nav class="nav" class:fixed data-tour="tabs" aria-label={tl('Views')}>
  {#each VIEWS.filter((v) => rack || v.id !== 'rack') as v}
    {#if STARTS[v.id]}<span class="part" aria-hidden="true">{tl(STARTS[v.id]!)}</span>{/if}
    <button class:here={v.id === view} aria-current={v.id === view ? 'page' : undefined} onclick={() => onView(v.id)}>
      <span class="ico" aria-hidden="true"><Icon name={v.icon} size={26} /></span>
      <span class="lbl">{tl(v.label)}</span>
    </button>
  {/each}
</nav>

<style>
  .nav { display: flex; flex-direction: column; gap: 4px; background: var(--surface-1); border-radius: var(--r-panel); padding: 4px; }
  button { min-height: 72px; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0 2px; font-size: var(--fs-label); background: transparent; color: var(--text-2); }
  button:hover { color: var(--text-1); }
  /* a place, not a switch: the one you are in is a raised key, so that the lit ones on the page stand out */
  button.here { color: var(--text-1); background: var(--key); font-weight: 600; }
  .part { padding: 6px 0 2px; text-align: center; font-size: var(--fs-caption); color: var(--text-3); }
  .part:not(:first-child) { margin-top: 2px; border-top: 1px solid var(--divider); }
  /* a low window: all of them stay on the screen */
  @media (max-height: 800px) { button { min-height: 58px; } }
  @media (max-height: 700px) { button { min-height: 48px; } }
  .ico { font-size: var(--fs-display); line-height: 1; }
  .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 599px) {
    .nav.fixed .part { display: none; }
    .nav.fixed { position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; flex-direction: row; gap: 0; border-radius: 0; padding: 4px 0 calc(4px + env(safe-area-inset-bottom)); }
    .nav.fixed button { flex: 1 1 0; min-height: 52px; gap: 2px; }
  }
  @media (min-width: 600px) {
    .nav.fixed { position: fixed; left: 0; top: 0; bottom: 0; width: var(--rail, 84px); z-index: 10; border-radius: 0; }
  }
</style>
