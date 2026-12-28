<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  export type ViewId = 'ideas' | 'create' | 'rack' | 'arrange' | 'mix' | 'perform';
  const VIEWS: { id: ViewId; label: string; icon: IconName }[] = [
    { id: 'ideas', label: 'Ideas', icon: 'nav-ideas' },
    { id: 'create', label: 'Create', icon: 'nav-create' },
    { id: 'rack', label: 'Rack', icon: 'nav-rack' },
    { id: 'arrange', label: 'Arrange', icon: 'nav-arrange' },
    { id: 'mix', label: 'Mix', icon: 'nav-mix' },
    { id: 'perform', label: 'Perform', icon: 'nav-perform' },
  ];
  /** `rack`: a wide screen, where the devices of the rack have room.
   *  `fixed`: pinned to the screen (bottom bar below 600 px, side rail from 600 px); otherwise a plain side rail inside a grid cell */
  let { view, onView, fixed = true, rack = false }: { view: ViewId; onView: (v: ViewId) => void; fixed?: boolean; rack?: boolean } = $props();
</script>

<nav class="nav" class:fixed data-tour="tabs" aria-label={tl('Views')}>
  {#each VIEWS.filter((v) => rack || v.id !== 'rack') as v}
    <button class:sel={v.id === view} aria-current={v.id === view ? 'page' : undefined} onclick={() => onView(v.id)}>
      <span class="ico" aria-hidden="true"><Icon name={v.icon} size={26} /></span>
      <span class="lbl">{tl(v.label)}</span>
    </button>
  {/each}
</nav>

<style>
  .nav { display: flex; flex-direction: column; gap: 4px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 4px; }
  button { min-height: 72px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0 2px; font-size: var(--fs-label); background: transparent; border-color: transparent; color: var(--text-2); min-width: 0; }
  button:hover { color: var(--text-1); background: var(--surface-2); }
  button.sel { color: var(--text-1); background: var(--surface-2); border-color: var(--border); box-shadow: inset 3px 0 0 var(--selected); }
  .ico { font-size: var(--fs-display); line-height: 1; }
  .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 599px) {
    .nav.fixed {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; flex-direction: row; gap: 0; border-width: 1px 0 0; border-radius: 0;
      padding: 4px 0 calc(4px + env(safe-area-inset-bottom));
    }
    .nav.fixed button { flex: 1 1 0; min-height: 52px; gap: 2px; }
    .nav.fixed button.sel { box-shadow: inset 0 -3px 0 var(--selected); }
  }
  @media (min-width: 600px) {
    .nav.fixed { position: fixed; left: 0; top: 0; bottom: 0; width: var(--rail, 84px); z-index: 10; border-width: 0 1px 0 0; border-radius: 0; }
  }
</style>
