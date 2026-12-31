<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { findCommands, readRecent, RECENT_KEY, remember, withRecent, type Command } from '../../commands';
  import { i18n, tl } from '../../i18n.svelte';
  import { loadArticles } from '../../help';
  import Icon from '../Icon.svelte';
  import { keyLabel } from '../shortcut';
  import type { Titles } from './commands';

  /** Ctrl/⌘ + K: a line to type in, and everything the app can do under it. */
  let { list, onClose }: { list: (titles: Titles) => Command[]; onClose: () => void } = $props();

  const SHOWN = 60;
  const store = (): Storage | null => { try { return localStorage; } catch { return null; } };
  const recent = readRecent(store());
  let titles = $state.raw<Titles>({});
  let query = $state('');
  let at = $state(0);
  const all = $derived(list(titles));
  const found = $derived((query.trim() ? findCommands(all, query) : withRecent(all, recent)).slice(0, SHOWN));
  const on = $derived(Math.min(at, found.length - 1));

  let dlg: HTMLDialogElement;
  let rows: HTMLElement | undefined = $state();
  onMount(() => {
    dlg.showModal();
    // the articles come when they come: the commands do not wait for them
    void loadArticles(i18n.lang).then((a) => (titles = Object.fromEntries(Object.entries(a).map(([id, x]) => [id, x.title])))).catch(() => {});
    return () => dlg.close();
  });

  function run(c: Command | undefined) {
    if (!c) return;
    try { store()?.setItem(RECENT_KEY, JSON.stringify(remember(recent, c.id))); } catch { /* not remembered */ }
    onClose();
    // the dialog is off the screen before the command opens something of its own
    void tick().then(c.run);
  }
  function go(to: number) {
    if (!found.length) return;
    at = (to + found.length) % found.length;
    void tick().then(() => rows?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
  }
  function key(e: KeyboardEvent) {
    e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); onClose(); return; }
    // the letters of a word being composed are not keys yet
    if (e.isComposing) return;
    const to: Record<string, () => void> = { ArrowDown: () => go(on + 1), ArrowUp: () => go(on - 1), PageDown: () => go(Math.min(found.length - 1, on + 8)), PageUp: () => go(Math.max(0, on - 8)), Enter: () => run(found[on]) };
    const fn = to[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
  }
  let pressed = false;
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dlg} aria-label={tl('Find a command')} oncancel={(e) => { e.preventDefault(); onClose(); }} onkeydown={key}
  onpointerdown={(e) => (pressed = e.target === dlg)} onclick={(e) => { if (pressed && e.target === dlg) onClose(); }}>
  <div class="box">
    <div class="line">
      <Icon name="search" size={20} />
      <!-- svelte-ignore a11y_autofocus -->
      <input autofocus type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" aria-activedescendant={found.length ? `cmd-${on}` : undefined}
        aria-label={tl('Find a command')} placeholder={tl('A command, a track, a sound, a question…')} spellcheck="false" autocomplete="off" bind:value={query} oninput={() => { at = 0; rows?.scrollTo(0, 0); }} />
      <kbd>Esc</kbd>
    </div>
    <div class="list" id="palette-list" role="listbox" aria-label={tl('Commands')} bind:this={rows}>
      {#each found as c, i (c.id)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div class="row" id={`cmd-${i}`} role="option" tabindex="-1" aria-selected={i === on} onpointermove={() => (at = i)} onclick={() => run(c)}>
          <span class="ico" aria-hidden="true">{#if c.icon}<Icon name={c.icon} size={18} />{/if}</span>
          <span class="name">{c.name}</span>
          <span class="group">{c.group}</span>
          <span class="keys">{#if c.keys}<kbd>{keyLabel(c.keys)}</kbd>{/if}</span>
        </div>
      {:else}
        <p class="none">{tl('Nothing found. Try one word of it.')}</p>
      {/each}
    </div>
  </div>
</dialog>

<style>
  dialog { width: min(640px, 100vw - 32px); max-width: none; max-height: none; margin: 12vh auto auto; padding: 0; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface-1); color: var(--text-1); overflow: hidden; box-shadow: 0 16px 48px rgba(0, 0, 0, .5); }
  dialog::backdrop { background: var(--scrim); }
  .line { display: flex; align-items: center; gap: 10px; padding: 0 14px; border-bottom: 1px solid var(--divider); color: var(--text-2); }
  input { flex: 1; min-width: 0; height: 48px; padding: 0; border: 0; outline: none; background: transparent; color: var(--text-1); font-size: var(--fs-title); }
  .list { max-height: min(440px, 64vh); overflow: auto; padding: 6px; }
  .row { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto minmax(0, max-content); align-items: center; gap: 10px; min-height: 34px; padding: 0 8px; border-radius: var(--r-cell); cursor: default; }
  .row[aria-selected='true'] { background: var(--surface-3); }
  .ico { display: grid; place-items: center; color: var(--text-2); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .group { font-size: var(--fs-label); color: var(--text-2); max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .keys { min-width: 72px; text-align: right; }
  kbd { font: inherit; font-size: var(--fs-label); color: var(--text-2); white-space: nowrap; }
  .none { margin: 0; padding: 16px 8px; color: var(--text-2); }
</style>
