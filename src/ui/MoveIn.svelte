<script lang="ts">
  /** One tap brings over what this browser saved at the old address (move.ts). */
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { hideMoveOffer, moveIn, MoveError, type Moved } from '../move';
  import { APP_HASH } from './site/route';

  /** `onClose`: the offer can be put away */
  let { onClose }: { onClose?: () => void } = $props();

  let busy = $state(false);
  let moved = $state<Moved | null>(null);
  let error = $state('');
  const some = $derived(!!moved && moved.projects + moved.presets + moved.ideas > 0);

  function words(e: unknown): string {
    switch (e instanceof MoveError ? e.problem : 'failed') {
      case 'blocked': return tl('The browser blocked the window. Allow pop-ups for this site and try again.');
      case 'closed': return tl('The window was closed before everything moved. Try again.');
      case 'silent': return tl('The old address did not answer. Try again later.');
      default: return tl('Could not move everything: there may be no space left in this browser. Nothing was lost.');
    }
  }
  async function go() {
    error = '';
    busy = true;
    try {
      moved = await moveIn();
      hideMoveOffer();
    } catch (e) {
      error = words(e);
    }
    busy = false;
  }
  function close() {
    hideMoveOffer();
    onClose?.();
  }
  /** Loaded afresh: the lists, the settings and the open project are all read at the start. */
  function show() {
    history.replaceState(null, '', location.pathname + APP_HASH);
    location.reload();
  }
</script>

<section aria-label={tl('Did you make beats at the old address?')}>
  <div class="top">
    <b>{tl('Did you make beats at the old address?')}</b>
    {#if onClose && !busy}<button class="x" aria-label={tl('Close')} onclick={close}><Icon name="close" /></button>{/if}
  </div>
  <div role="status">
    {#if moved}
      <p>{some ? tl('Moved: projects {p}, sounds {s}, ideas {i}.', { p: moved.projects, s: moved.presets, i: moved.ideas }) : tl('Nothing new was found at the old address in this browser.')}</p>
    {:else if busy}
      <p>{tl('Moving… Keep the small window open.')}</p>
    {:else}
      <p>{tl('Groove now lives at groovebox.online. Projects, samples, sounds and ideas from this browser move here in one tap; the old ones stay where they are.')}</p>
    {/if}
  </div>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if some}<button class="go" onclick={show}>{tl('Open my projects')}</button>
  {:else if !moved}<button class="go" disabled={busy} onclick={() => void go()}>{tl('Move my beats')}</button>{/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--surface-1); border: 1px solid var(--accent); border-radius: var(--r-panel); }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  p { margin: 0; color: var(--text-2); font-size: var(--fs-body); line-height: 1.4; }
  .err { color: var(--danger); }
  .go { min-height: 44px; font-weight: 700; background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .x { min-width: var(--ctl); min-height: var(--ctl); display: inline-flex; align-items: center; justify-content: center; background: transparent; border-color: transparent; }
</style>
