<script lang="ts">
  /** Gives the open beat a short link with its audio (store/shared.ts), or a link that carries only its notes. */
  import { tl } from '../i18n.svelte';
  import { track } from '../analytics';
  import { account } from '../connect/account.svelte';
  import { notSetUp, sharedUrl, shelf, tooMany } from '../connect/shared.svelte';
  import type { Project } from '../model';
  import { shareLink } from '../share';
  import { loadSample } from '../store/persist';
  import { MAX_AUTHOR, publish, PublishError, unpublish, type Published } from '../store/shared';
  import AccountPanel from './AccountPanel.svelte';
  import Sheet from './Sheet.svelte';
  import Sign from './Sign.svelte';

  interface Props {
    /** the project's id; null when this browser keeps no projects */
    id: string | null;
    name: string;
    project: Project;
    /** the beat now has this version behind its link */
    onSent: () => void;
    /** the other way: everything in the address, no audio, no account */
    onPlainLink: () => void;
    onClose: () => void;
  }
  let { id, name, project, onSent, onPlainLink, onClose }: Props = $props();

  const AUTHOR = 'groove.author';
  const remembered = () => { try { return localStorage.getItem(AUTHOR) ?? ''; } catch { return ''; } };
  let author = $state(remembered());
  let now = $state<Published | null>(null);
  let status = $state<'asking' | 'ready' | 'unasked' | 'none'>('asking');
  let busy = $state<'' | 'send' | 'remove'>('');
  let error = $state('');
  let note = $state('');
  let sure = $state(false);
  const url = $derived(now?.ready ? sharedUrl(now.id) : '');

  async function look() {
    status = 'asking';
    try {
      now = id ? await (await shelf()).mine(id) : null;
      if (now?.author) author = now.author;
      status = id ? 'ready' : 'none';
    } catch (e) {
      status = notSetUp(e) ? 'none' : 'unasked';
    }
  }
  $effect(() => { if (account.email) void look(); });

  function words(e: unknown): string {
    if (e instanceof PublishError) {
      const names = e.names.join(', ');
      if (e.problem === 'missing') return tl('The audio of these tracks is not on this device: {names}. Share the beat from the device where it was made.', { names });
      if (e.problem === 'bigfile') return tl('The audio of these tracks is larger than 20 MB: {names}. Use a shorter one.', { names });
      return tl('This beat is too big for a link: use Export file instead.');
    }
    if (tooMany(e)) return tl('You have 100 shared beats, which is the most there can be. Take one back first.');
    return tl('Could not share the beat. Check the connection and try again.');
  }

  async function send() {
    if (busy || !id) return;
    const again = !!now?.ready;
    const beat = { projectId: id, name, author, project: $state.snapshot(project) as Project };
    busy = 'send';
    error = note = '';
    try { localStorage.setItem(AUTHOR, author.trim()); } catch { /* asked again next time */ }
    try {
      const s = await shelf();
      await publish(s, beat, loadSample);
      now = await s.mine(id);
      note = again ? tl('The link now opens this version.') : '';
      track('share_publish', { again: again ? 'yes' : 'no' });
      if (beat.project.from && !again) track('remix_publish', {});
      onSent();
    } catch (e) { error = words(e); }
    busy = '';
  }
  async function takeBack() {
    if (busy || !now) return;
    busy = 'remove';
    error = note = '';
    try {
      await unpublish(await shelf(), now.id);
      now = null;
      note = tl('The link no longer works. Remixes made of it stay with their authors.');
    } catch { error = tl('Could not take the beat back. Check the connection and try again.'); }
    sure = false;
    busy = '';
  }
  async function pass() {
    const r = await shareLink(navigator, { title: tl('A beat made in Groove'), text: tl('Hear it and make your own version: {name}', { name }), url });
    note = r === 'copied' ? tl('Link copied') : r === 'failed' ? tl('Could not share: copy the link below') : '';
  }
</script>

{#snippet plain()}
  <div class="card">
    <p>{tl('Or a link without recordings and samples: it needs no account and stays as the beat is now.')}</p>
    <button onclick={onPlainLink} disabled={!!busy}>{tl('Link without audio')}</button>
  </div>
{/snippet}

<Sheet title={tl('Share a link to this beat')} {onClose}>
  {#if !account.email}
    <div class="card">
      <b>{tl('A short link with your recordings and samples')}</b>
      <p>{tl('Whoever opens it hears the beat as you do and can make a remix, without signing in. Sign in to get such a link: then you can change it or take it back.')}</p>
      <AccountPanel />
    </div>
    {@render plain()}
  {:else if status === 'asking'}
    <p class="wait" role="status"><Sign name="radio" /> {tl('Looking for the link…')}</p>
  {:else if status === 'unasked'}
    <p class="err" role="alert">{tl('No connection. Check the internet and try again.')}</p>
    <button onclick={() => void look()}>{tl('Try again')}</button>
  {:else}
    {#if status === 'ready'}
      <div class="card">
        {#if now?.hidden}
          <p class="err" role="alert">{tl('This beat was hidden after a complaint. Its link does not open.')}</p>
        {:else if url}
          <input class="url" readonly value={url} aria-label={tl('Link')} onfocus={(e) => e.currentTarget.select()} />
          <button class="main" onclick={() => void pass()} disabled={!!busy}>{tl('Share the link')}</button>
          <p>{tl('Plays: {plays} · Taken for a remix: {takes}', { plays: now!.plays, takes: now!.takes })}</p>
        {:else}
          <p>{tl('Whoever has the link will hear the whole beat with your voice and samples, and can make a remix of it. It is not listed anywhere.')}</p>
        {/if}
        {#if !now?.hidden}
          <label>{tl('Your name on the page (optional)')}
            <input bind:value={author} maxlength={MAX_AUTHOR} autocomplete="nickname" />
          </label>
          {#if project.from}<p>{tl('The page will say it is a remix of “{name}”, and the author of that beat will see your link.', { name: project.from.name })}</p>{/if}
          <button class:main={!url} onclick={() => void send()} disabled={!!busy} aria-busy={busy === 'send'}>
            {#if busy === 'send'}<Sign name="radio" size={18} plain />&nbsp;{/if}{busy === 'send' ? tl('Sending the beat…') : url ? tl('Put the current version behind the link') : tl('Create the link')}
          </button>
        {/if}
        {#if now}
          {#if sure}
            <p>{tl('The link will stop working for everyone.')}</p>
            <div class="row"><button class="danger" onclick={() => void takeBack()} disabled={!!busy}>{tl('Take it back')}</button><button onclick={() => (sure = false)} disabled={!!busy}>{tl('Cancel')}</button></div>
          {:else}
            <button onclick={() => (sure = true)} disabled={!!busy}>{tl('Take the beat back…')}</button>
          {/if}
        {/if}
      </div>
    {/if}
    {@render plain()}
  {/if}
  {#if note}<p class="note" role="status">{note}</p>{/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</Sheet>

<style>
  .card { display: flex; flex-direction: column; gap: 10px; padding: 12px; background: var(--surface-1); border-radius: var(--r-panel); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); overflow-wrap: anywhere; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: var(--fs-body); color: var(--text-2); }
  input { padding: 0 10px; min-width: 0; user-select: text; -webkit-user-select: text; }
  .row { display: flex; gap: 6px; }
  .row button { flex: 1; }
  .main { background: var(--on); color: var(--on-text); }
  .note { color: var(--on); }
</style>
