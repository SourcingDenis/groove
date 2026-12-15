<script lang="ts">
  import { showToast } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import type { Library } from '../store/library';
  import type { ProjectMeta } from '../store/persist';
  import type { Project } from '../model';
  import { encodeShare, MAX_SHARE_URL, shareUrl, tracksWithSamples } from '../projects';
  import { shareLink } from '../share';
  import { download } from '../export/wav';
  import { GENRES, starterProject } from '../lab/starter';

  interface Props {
    library: Library;
    project: Project;
    /** bumped by the app whenever the list or the open project changes */
    version: number;
  }
  let { library, project, version }: Props = $props();

  let list = $state<ProjectMeta[]>([]);
  let renaming = $state<string | null>(null);
  let newName = $state('');
  let note = $state('');
  let error = $state('');
  let link = $state('');
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    void version;
    void library.list().then((l) => (list = l));
  });

  const currentId = $derived.by(() => { void version; return library.current?.id ?? null; });
  const date = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
  const nextName = () => tl('Beat {n}', { n: list.length + 1 });

  function startRename(m: ProjectMeta) {
    renaming = m.id;
    newName = m.name;
  }
  async function commitRename() {
    if (renaming && newName.trim()) await library.rename(renaming, newName);
    renaming = null;
  }
  async function remove(m: ProjectMeta) {
    const rec = await library.snapshot(m.id);
    await library.remove(m.id);
    if (rec) showToast({ message: tl('Project “{name}” deleted', { name: m.name }), undo: () => void library.restore(rec) });
  }

  async function exportFile() {
    error = '';
    const f = await library.exportFile();
    download(new Blob([f.text], { type: 'application/json' }), f.name);
    note = tl('Saved {file}', { file: f.name });
  }

  async function importFile(e: Event) {
    error = '';
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await library.importFile(await file.text());
      note = tl('Imported “{name}”', { name: library.current?.name ?? '' });
    } catch {
      error = tl('This file is not a Groove project.');
    }
  }

  async function shareBeat() {
    error = '';
    link = '';
    const url = shareUrl(location, await encodeShare($state.snapshot(project) as Project));
    if (url.length > MAX_SHARE_URL) {
      error = tl('This beat is too big for a link: use Export file instead.');
      return;
    }
    const lost = tracksWithSamples(project);
    const r = await shareLink(navigator, {
      title: tl('A beat made in Groove'),
      text: tl('Open it to play and remix: {name}', { name: library.current?.name ?? '' }),
      url,
    });
    if (r === 'failed') link = url;
    note = (r === 'copied' ? tl('Link copied') : r === 'failed' ? tl('Could not share: copy the link below') : '')
      + (lost.length ? ' ' + tl('Samples stay on this device: {names}.', { names: lost.join(', ') }) : '');
  }
</script>

<div class="card" data-tour="projects">
  <h3>{tl('Projects')}</h3>
  <ul class="list">
    {#each list as m (m.id)}
      <li class:cur={m.id === currentId}>
        {#if renaming === m.id}
          <input class="name-in" bind:value={newName} aria-label={tl('Project name')}
            onkeydown={(e) => { if (e.key === 'Enter') void commitRename(); if (e.key === 'Escape') renaming = null; }} />
          <button onclick={commitRename}>{tl('OK')}</button>
        {:else}
          <button class="open" aria-current={m.id === currentId} onclick={() => void library.open(m.id)}>
            <span class="nm">{m.name}</span><span class="dt">{date(m.updated)}</span>
          </button>
          <button class="ic" aria-label={tl('Rename {name}', { name: m.name })} onclick={() => startRename(m)}><Icon name="pencil" /></button>
          <button class="ic danger" aria-label={tl('Delete {name}', { name: m.name })} onclick={() => void remove(m)}><Icon name="close" /></button>
        {/if}
      </li>
    {:else}
      <li class="dim">{tl('Projects are not saved in this browser (private mode?).')}</li>
    {/each}
  </ul>
  <div class="row">
    <button onclick={() => void library.create(nextName())}>{tl('+ New')}</button>
    <button onclick={() => void library.duplicate(tl('{name} copy', { name: library.current?.name ?? '' }))}>{tl('Duplicate')}</button>
  </div>
  <div class="row" role="group" aria-label={tl('Start from a style')}>
    <span class="dim">{tl('Start from a style')}</span>
    {#each GENRES as g (g.id)}
      <button onclick={() => void library.create(tl(g.label), starterProject(g))}>{tl(g.label)}</button>
    {/each}
  </div>
  <div class="row">
    <button onclick={shareBeat}>{tl('Share this beat')}</button>
    <button onclick={exportFile}>{tl('Export file')}</button>
    <button onclick={() => fileInput?.click()}>{tl('Import file')}</button>
    <input bind:this={fileInput} type="file" accept=".groove,application/json" hidden onchange={importFile} />
  </div>
  <Help text={tl('A link carries the whole beat; a .groove file also keeps your samples.')} />
  {#if note}<p class="note" role="status">{note}</p>{/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if link}<input class="url" readonly value={link} aria-label={tl('Link')} onfocus={(e) => e.currentTarget.select()} />{/if}
</div>

<style>
  .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
  h3 { margin: 0; font-size: var(--fs-body); }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow: auto; }
  .list li { display: flex; gap: 4px; align-items: center; }
  .open { flex: 1; display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: left; min-width: 0; }
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dt { color: var(--text-2); font-size: var(--fs-caption); white-space: nowrap; }
  .cur .open { border-color: var(--on); color: var(--on); }
  .ic { min-width: var(--ctl); }
  .name-in, .url { flex: 1; min-height: var(--ctl); font: inherit; font-size: var(--fs-body); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; }
  .url { user-select: text; -webkit-user-select: text; }
  .row { display: flex; gap: 4px; flex-wrap: wrap; }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .note { color: var(--on); }
  .err { color: var(--danger); }
  .dim { color: var(--text-2); font-size: var(--fs-body); }
</style>
