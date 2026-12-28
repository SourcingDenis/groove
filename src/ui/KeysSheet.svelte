<script lang="ts">
  // Every shortcut on one sheet: what works now is listed, so it changes with the switch on top.
  import { tl } from '../i18n.svelte';
  import { SHORTCUTS } from '../live/input';
  import { feel, isMac } from './feel.svelte';
  import FeelSwitch from './FeelSwitch.svelte';
  import Sheet from './Sheet.svelte';

  let { onClose }: { onClose: () => void } = $props();
  const shown = $derived(SHORTCUTS.map((g) => ({ ...g, list: g.list.filter((k) => !k.live || feel.live) })));
  /** a command letter needs Shift while the letters play notes */
  const label = (keys: string) => (keys === 'Delete' ? keys : tl((keys === 'S' || keys === 'O') && feel.notes ? `Shift + ${keys}` : keys)) // what is printed on the key
    .replace(/Mod/g, isMac ? '⌘' : 'Ctrl').replace(/Alt/g, isMac ? '⌥' : 'Alt');
</script>

<Sheet title={tl('Keyboard shortcuts')} wide {onClose}>
  <div class="feel"><FeelSwitch /></div>
  <div class="groups">
    {#each shown as g (g.title)}
      <section>
        <h3>{tl(g.title)}</h3>
        <dl>
          {#each g.list as k (k.keys + k.what)}<dt><kbd>{label(k.keys)}</kbd></dt><dd>{tl(k.what)}</dd>{/each}
        </dl>
      </section>
    {/each}
  </div>
</Sheet>

<style>
  .feel { display: flex; flex-direction: column; gap: 8px; padding: 4px; }
  .groups { columns: 2 300px; column-gap: 8px; }
  section { break-inside: avoid; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 10px; margin-bottom: 8px; }
  h3 { margin: 0 0 8px; font-size: var(--fs-body); }
  dl { margin: 0; display: grid; grid-template-columns: minmax(96px, auto) 1fr; gap: 6px 12px; font-size: var(--fs-body); align-items: baseline; }
  dt { margin: 0; }
  dd { margin: 0; color: var(--text-2); }
  kbd { font: inherit; font-variant-numeric: tabular-nums; color: var(--text-1); }
</style>
