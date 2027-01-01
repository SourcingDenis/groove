<script lang="ts">
  // The first screen: the saved projects, and the ways to start a new one. Nothing opens until one is picked.
  import { MAKE_HASH } from './site/route';
  import Cover from './Cover.svelte';
  import Icon from './Icon.svelte';
  import { isDesktop } from './layout.svelte';
  import { neighbourNames } from './map/names';
  import { openMenu } from './menu.svelte';
  import { genFromStyle } from './simple/gen.svelte';
  import { showToast } from './toast.svelte';
  import { tl } from '../i18n.svelte';
  import { account, ACCOUNTS } from '../connect/account.svelte';
  import SharedNews from './SharedNews.svelte';
  import MoveIn from './MoveIn.svelte';
  import { moveOffered } from '../move';
  import type { Library } from '../store/library';
  import type { ProjectMeta } from '../store/persist';
  import { pitchClassName, SCALES } from '../notes';
  import { GENRES, starterProject, type Genre } from '../lab/starter';
  import { withNeighbours } from '../neighbours';

  interface Props {
    library: Library;
    /** bumped by the app whenever the list or the open project changes */
    version: number;
    /** a project was chosen or made: show it */
    onOpen: () => void;
    /** a new beat, step by step */
    onGuide: () => void;
    onSettings: () => void;
    onAccount: () => void;
  }
  let { library, version, onOpen, onGuide, onSettings, onAccount }: Props = $props();

  let list = $state<ProjectMeta[] | null>(null);
  let renaming = $state<string | null>(null);
  let newName = $state('');
  let error = $state('');
  let query = $state('');
  let offerMove = $state(moveOffered());
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    void version;
    void library.list().then((l) => (list = l));
  });

  const lastId = $derived.by(() => { void version; return library.current?.id ?? null; });
  /** the one last open comes first, the rest by when they changed */
  const sorted = $derived(list ? [...list].sort((a, b) => Number(b.id === lastId) - Number(a.id === lastId)) : []);
  /** with this many a name is found faster by typing it */
  const SEARCH_FROM = 9;
  const searching = $derived((list?.length ?? 0) >= SEARCH_FROM);
  const shown = $derived.by(() => {
    const q = searching ? query.trim().toLowerCase() : '';
    return q ? sorted.filter((m) => m.name.toLowerCase().includes(q)) : sorted;
  });
  /** the time for today's, the day for the rest */
  const date = (ms: number) => {
    const d = new Date(ms);
    return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { timeStyle: 'short' }) : d.toLocaleDateString(undefined, { dateStyle: 'medium' });
  };
  const clock = (s: number) => { const n = Math.round(s); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  const facts = (m: ProjectMeta) => [
    m.bpm ? `${m.bpm} BPM` : '',
    m.key ? `${pitchClassName(m.key.root)} ${tl(SCALES[m.key.scale]?.label ?? m.key.scale)}` : '',
    m.seconds ? clock(m.seconds) : '',
  ].filter(Boolean).join(' · ');
  const nextName = () => tl('Beat {n}', { n: (list?.length ?? 0) + 1 });

  async function open(id: string) {
    error = '';
    if (await library.open(id)) onOpen();
    else error = tl('Could not open this project.');
  }
  async function make(name: string, project?: Parameters<Library['create']>[1]) {
    await library.create(name, project);
    onOpen();
  }
  function startStyle(g: Genre) {
    genFromStyle(g);
    const first = starterProject(g);
    // a phone and a tablet open on the map: there is somewhere to walk at once
    void make(`${tl(g.label)} ${(list?.length ?? 0) + 1}`, isDesktop() ? first : withNeighbours(first, Date.now() % 1e6, neighbourNames()));
  }
  async function commitRename() {
    if (renaming && newName.trim()) await library.rename(renaming, newName);
    renaming = null;
  }
  function startRename(m: ProjectMeta) {
    renaming = m.id;
    newName = m.name;
  }
  async function copy(m: ProjectMeta) {
    error = '';
    if (!(await library.copy(m.id, tl('{name} copy', { name: m.name })))) error = tl('Could not open this project.');
  }
  const cardMenu = (e: MouseEvent, m: ProjectMeta) => openMenu(e, m.name, [
    { name: tl('Open'), icon: 'play', run: () => void open(m.id) },
    { name: tl('Rename'), icon: 'pencil', run: () => startRename(m) },
    { name: tl('Duplicate'), icon: 'copy', run: () => void copy(m) },
    'line',
    { name: tl('Delete'), icon: 'close', danger: true, run: () => void remove(m) },
  ]);
  const focused = (el: HTMLInputElement) => { el.focus(); el.select(); };
  async function remove(m: ProjectMeta) {
    const rec = await library.snapshot(m.id);
    await library.remove(m.id);
    if (rec) showToast({ message: tl('Project “{name}” deleted', { name: m.name }), undo: () => void library.restore(rec) });
  }
  async function importFile(e: Event) {
    error = '';
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await library.importFile(await file.text());
      onOpen();
    } catch {
      error = tl('This file is not a Groove project.');
    }
  }
</script>

<main class="home">
  <header>
    <h1>{tl('Projects')}</h1>
    {#if searching}<input class="find" type="search" bind:value={query} placeholder={tl('Search')} aria-label={tl('Search')} />{/if}
    {#if ACCOUNTS}
      <button class="acc" onclick={onAccount} title={account.email ?? undefined}><Icon name="user" /> {tl(account.email ? 'Account' : 'Sign in')}</button>
    {/if}
    <button class="ic" onclick={onSettings} aria-label={tl('Settings')}><Icon name="settings" size={20} /></button>
  </header>

  <div class="start">
    <button class="new" onclick={onGuide}><b>{tl('+ New beat')}</b><small>{tl('Step by step: style, drums, bass, chords, melody, song')}</small></button>
    <a class="auto" href={MAKE_HASH}><b>{tl('A track that writes itself')}</b><small>{tl('A new track in six presses: you listen, it writes')}</small></a>
  </div>

  <div class="mine">
    {#if offerMove}<MoveIn onClose={() => (offerMove = false)} />{/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}

    <ul>
      {#each shown as m (m.id)}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <li class:last={m.id === lastId} oncontextmenu={(e) => { if (renaming !== m.id) cardMenu(e, m); }}>
          {#if renaming === m.id}
            <div class="naming">
              <input bind:value={newName} aria-label={tl('Project name')} use:focused
                onkeydown={(e) => { if (e.key === 'Enter') void commitRename(); if (e.key === 'Escape') renaming = null; }} />
              <button onclick={commitRename}>{tl('OK')}</button>
            </div>
          {:else}
            <button class="open" onclick={() => void open(m.id)}>
              <span class="pic"><Cover marks={m.cover ?? []} /></span>
              <span class="words">
                {#if m.id === lastId}<span class="tag">{tl('Last open')}</span>{/if}
                <span class="nm">{m.name}</span>
                <span class="dt">{[facts(m), date(m.updated)].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
            <span class="acts">
              <button class="ic" aria-label={tl('Rename {name}', { name: m.name })} title={tl('Rename')} onclick={() => startRename(m)}><Icon name="pencil" /></button>
              <button class="ic danger" aria-label={tl('Delete {name}', { name: m.name })} title={tl('Delete')} onclick={() => void remove(m)}><Icon name="close" /></button>
            </span>
          {/if}
        </li>
      {:else}
        <li class="dim">{!list ? 'Groove…' : list.length ? tl('Nothing found') : tl('Projects are not saved in this browser (private mode?).')}</li>
      {/each}
    </ul>

    {#if ACCOUNTS}<SharedNews />{/if}
  </div>

  <div class="more">
    <h2 id="styles">{tl('Start from a style')}</h2>
    <div class="styles" role="group" aria-labelledby="styles">
      {#each GENRES as g (g.id)}
        <button onclick={() => startStyle(g)}>{tl(g.label)}<small>{g.bpm}</small></button>
      {/each}
    </div>

    <div class="other">
      <button onclick={() => void make(nextName())}>{tl('Without the guide')}</button>
      <button onclick={() => fileInput?.click()}>{tl('Import file')}</button>
    </div>
  </div>
  <input bind:this={fileInput} type="file" accept=".groove,application/json" onchange={importFile} hidden />
</main>

<style>
  .home { max-width: 640px; margin: 0 auto; min-height: 100dvh; display: flex; flex-direction: column; gap: 10px; padding: calc(8px + env(safe-area-inset-top)) 12px calc(24px + env(safe-area-inset-bottom)); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h1 { margin: 0 auto 0 0; font-size: var(--fs-display); }
  .acc { display: inline-flex; align-items: center; gap: 6px; }
  h2 { margin: 8px 0 0; font-size: var(--fs-body); color: var(--text-2); }
  .other { display: flex; flex-wrap: wrap; gap: 6px; }
  .other button { flex: 1; min-height: 44px; }
  .new small { color: inherit; font-weight: 400; font-size: var(--fs-label); }
  .new { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 8px 12px; min-height: 64px; font-size: var(--fs-value); font-weight: 700; background: var(--on); color: var(--on-text); }
  .auto { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 56px; padding: 8px 12px; font-size: var(--fs-title); color: var(--text-1); text-decoration: none; text-align: center; background: var(--surface-1); border-radius: var(--r-panel); }
  .auto:hover { background: var(--surface-2); }
  .start, .mine, .more { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .find { flex: 0 1 240px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li { position: relative; display: flex; align-items: stretch; gap: 4px; padding: 4px; background: var(--surface-1); border-radius: var(--r-panel); }
  li.last { background: var(--surface-2); --key: var(--surface-3); }
  .open { flex: 1; min-width: 0; min-height: 60px; display: flex; align-items: center; gap: 12px; text-align: left; background: transparent; padding: 0 8px 0 0; }
  .pic { flex: none; width: 96px; height: 60px; padding: 5px; box-sizing: border-box; background: var(--surface-0); border-radius: var(--r-cell); overflow: hidden; }
  .words { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
  .nm { font-size: var(--fs-value); font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dt { font-size: var(--fs-label); color: var(--text-2); }
  .tag { font-size: var(--fs-caption); color: var(--text-1); font-weight: 600; }
  .ic { align-self: center; background: transparent; }
  .acts { display: flex; align-items: center; }
  .naming { flex: 1; display: flex; align-items: center; gap: 4px; min-height: 60px; }
  input { flex: 1; min-width: 0; padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .dim { padding: 12px; color: var(--text-2); }
  .styles { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 6px; }
  .styles button { min-height: 48px; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 12px; }
  small { color: var(--text-2); font-size: var(--fs-caption); }

  /* a wide window: the beats are a wall of covers, and what starts a new one stands beside it */
  @media (min-width: 900px) {
    .home { max-width: 1680px; box-sizing: border-box; padding-inline: 24px; display: grid; grid-template: 'head head' auto 'mine start' auto 'mine more' 1fr / minmax(0, 1fr) 320px; gap: 16px 24px; align-items: start; }
    header { grid-area: head; }
    .start { grid-area: start; }
    .mine { grid-area: mine; }
    .more { grid-area: more; }
    ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
    li { flex-direction: column; padding: 0; gap: 0; overflow: hidden; }
    li:hover { background: var(--surface-2); }
    li.dim { padding: 12px; }
    .open { flex-direction: column; align-items: stretch; gap: 0; padding: 0; }
    .open:hover { filter: none; }
    .open:focus-visible { outline-offset: -2px; }
    /* beside the taller card of the last one the picture takes what is left over */
    .pic { flex: 1 0 132px; display: grid; width: auto; height: auto; padding: 12px; margin: 4px 4px 0; }
    .pic :global(svg) { height: 0; min-height: 100%; }
    .words { flex: none; padding: 10px 14px 12px; }
    /* the keys stand on the line of the name, so what is under it has the whole width */
    .nm { max-width: calc(100% - 64px); }
    .dt { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* the one last open is where most visits go: twice as wide, first in the wall */
    .last { grid-column: span 2; }
    .acts { position: absolute; right: 8px; bottom: 31px; }
    .naming { align-items: center; padding: 8px; }
    .styles { grid-template-columns: 1fr 1fr; }
    .styles button { min-height: 40px; }
    .new, .auto { min-height: 72px; }
  }
</style>
