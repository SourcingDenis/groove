<script lang="ts">
  import { tick } from 'svelte';
  import { CLIP_COLORS } from '../model';
  import { tl } from '../i18n.svelte';
  import Icon from './Icon.svelte';
  import { closeMenu, menu, type MenuEntry } from './menu.svelte';
  import { placeMenu } from './menuplace';
  import { keyLabel } from './shortcut';

  let box: HTMLElement | undefined = $state();
  let at = $state({ left: 0, top: 0 });
  let text = $state('');

  $effect(() => {
    const m = menu.open;
    if (!m) return;
    text = m.ask?.value ?? '';
    void tick().then(() => {
      if (!box) return;
      at = placeMenu(m.x, m.y, box.offsetWidth, box.offsetHeight, innerWidth, innerHeight);
      const field = box.querySelector('input');
      if (field) { field.focus(); field.select(); } else box.focus({ preventScroll: true });
    });
  });

  function choose(e: Extract<MenuEntry, { name: string }>) {
    closeMenu();
    e.run();
  }
  const rows = () => [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
  function key(e: KeyboardEvent) {
    // the page under the menu has keys of its own
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(); return; }
    if (menu.open?.ask) return;
    const list = rows();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const colour = (n: number) => list[n]?.classList.contains('swatch');
    /** the colours are one row: up and down leave it */
    const step = (d: number) => {
      let n = i < 0 ? (d > 0 ? 0 : list.length - 1) : i + d;
      while (i >= 0 && colour(i) && colour(n)) n += d;
      return (n + list.length) % list.length;
    };
    const to = e.key === 'ArrowDown' ? step(1) : e.key === 'ArrowUp' ? step(-1) : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
      : e.key === 'ArrowRight' && colour(i) && colour(i + 1) ? i + 1 : e.key === 'ArrowLeft' && colour(i) && colour(i - 1) ? i - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    list[to]?.focus();
  }
  function send(e: SubmitEvent) {
    e.preventDefault();
    const done = menu.open?.ask?.done;
    const v = text.trim();
    closeMenu();
    done?.(v);
  }
  /** The right button somewhere else: this menu goes, and that place opens its own. */
  function elsewhere(e: MouseEvent) {
    e.preventDefault();
    const { clientX, clientY } = e;
    closeMenu(false);
    void tick().then(() => document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 })));
  }
</script>

<svelte:window onresize={() => closeMenu()} onblur={() => closeMenu(false)} />

{#if menu.open}
  {@const m = menu.open}
  <!-- the press that closes the menu does nothing else: a clip under it would start -->
  <div class="behind" role="presentation" onclick={() => closeMenu()} oncontextmenu={elsewhere} onwheel={() => closeMenu(false)}></div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="menu" bind:this={box} role={m.ask ? 'dialog' : 'menu'} aria-label={m.title} tabindex="-1" style:left={`${at.left}px`} style:top={`${at.top}px`} onkeydown={key} oncontextmenu={(e) => e.preventDefault()}>
    <p class="title">{m.title}</p>
    {#if m.ask}
      <form onsubmit={send}>
        <input bind:value={text} maxlength="40" aria-label={m.title} />
        <button type="submit">{tl('Save')}</button>
      </form>
    {/if}
    {#each m.entries as e}
      {#if e === 'line'}<hr />
      {:else if 'colours' in e}
        <div class="colours" role="group" aria-label={tl('Track colour')}>
          {#each { length: CLIP_COLORS } as _, n}
            <button class="swatch" class:cur={e.colours === n} role="menuitemradio" aria-checked={e.colours === n} style:background={`var(--clip-${n})`} aria-label={tl('Colour {n}', { n: n + 1 })} onclick={() => { closeMenu(); e.pick(n); }}></button>
          {/each}
        </div>
      {:else}
        <button class="row" class:danger={e.danger} role={e.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={e.on} disabled={e.off} onpointerenter={(ev) => ev.currentTarget.focus({ preventScroll: true })} onclick={() => choose(e)}>
          <span class="ico" aria-hidden="true">{#if e.on}✓{:else if e.icon}<Icon name={e.icon} />{/if}</span>
          <span class="what">{e.name}</span>
          {#if e.keys}<kbd>{keyLabel(e.keys)}</kbd>{/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .behind { position: fixed; inset: 0; z-index: 54; }
  .menu { position: fixed; z-index: 55; min-width: 208px; max-width: 320px; max-height: calc(100dvh - 16px); overflow: auto; padding: 4px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); outline: none; }
  .title { margin: 0; padding: 4px 8px 6px; font-size: var(--fs-label); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 28px; padding: 0 8px; background: transparent; border: 0; text-align: left; font-weight: 400; }
  .row:focus { background: var(--surface-3); outline: none; }
  .row.danger { color: var(--danger); }
  .row:disabled { opacity: .4; }
  .ico { display: grid; place-items: center; width: 16px; flex: none; color: var(--text-2); }
  .danger .ico { color: inherit; }
  .what { flex: 1; min-width: 0; white-space: nowrap; }
  kbd { font: inherit; font-size: var(--fs-label); color: var(--text-2); white-space: nowrap; padding-left: 12px; }
  hr { margin: 4px 0; border: 0; height: 1px; background: var(--divider); }
  .colours { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; padding: 4px 8px; }
  .swatch { height: 20px; min-height: 0; min-width: 0; padding: 0; border-radius: var(--r-cell); }
  .swatch.cur { box-shadow: 0 0 0 2px var(--surface-1), 0 0 0 4px var(--text-1); }
  form { display: flex; gap: 4px; padding: 0 4px 4px; }
  form input { flex: 1; min-width: 0; }
</style>
