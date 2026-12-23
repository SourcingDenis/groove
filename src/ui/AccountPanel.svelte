<script lang="ts">
  // Sign in with Google or with a one-time code by email; once signed in, who it is and the way out.
  import { tl } from '../i18n.svelte';
  import { account, enterCode, sendCode, signInWithGoogle, signOut } from '../connect/account.svelte';
  import { inApp } from './site/inapp';
  import { cloud, syncNow } from '../connect/cloud.svelte';

  /** `emailOnly`: opened from the site, where the Google button is already on the page */
  let { emailOnly = false }: { emailOnly?: boolean } = $props();
  let email = $state('');
  let code = $state('');
  let busy = $state(false);
  let error = $state('');
  const site = location.origin + location.pathname;
  let copied = $state(false);
  async function copy() {
    try { await navigator.clipboard.writeText(site); copied = true; } catch { copied = false; } // the address itself is there to select
  }

  async function go(ask: () => Promise<string>, leaves = false) {
    if (busy) return;
    busy = true;
    error = await ask();
    // the page is on its way to Google: the buttons stay off until it is gone
    if (!leaves || error) busy = false;
  }
  function submitEmail(e: SubmitEvent) {
    e.preventDefault();
    void go(() => sendCode(email.trim()));
  }
  function submitCode(e: SubmitEvent) {
    e.preventDefault();
    void go(async () => {
      const err = await enterCode(code);
      if (!err) code = '';
      return err;
    });
  }
</script>

<!-- back from Google's page with the browser's Back: the page may be restored as it was left -->
<svelte:window onpageshow={(e) => { if (e.persisted) busy = false; }} />

<div class="panel">
  {#if account.email}
    <p>{tl('Signed in as {email}', { email: account.email })}</p>
    <p role="status">
      {#if cloud.error}<span class="err">{cloud.error}</span>
      {:else if cloud.at}{tl('Projects synced at {time}', { time: new Date(cloud.at).toLocaleTimeString(undefined, { timeStyle: 'short' }) })}
      {:else}{tl('Syncing projects…')}{/if}
      {#if cloud.refused}<br />{tl('Samples too large to sync: {n}. They stay on this device.', { n: cloud.refused })}{/if}
    </p>
    <div class="row">
      <button onclick={syncNow} disabled={cloud.busy}>{tl('Sync now')}</button>
      <button onclick={() => void go(signOut)} disabled={busy}>{tl('Sign out')}</button>
    </div>
    <p>{tl('After signing out the projects also stay in this browser.')}</p>
  {:else if account.codeFor}
    <p>{tl('We sent a letter to {email}. Type the code from it, or open the link in this browser.', { email: account.codeFor })}</p>
    <form onsubmit={submitCode}>
      <input bind:value={code} required inputmode="numeric" autocomplete="one-time-code" placeholder={tl('Code')} aria-label={tl('Code')} />
      <button class="main" disabled={busy}>{tl('Sign in')}</button>
    </form>
    <button onclick={() => { account.codeFor = null; code = ''; error = ''; }} disabled={busy}>{tl('Another email')}</button>
  {:else}
    {#if inApp}
      <div class="hint">
        <p>{tl('Google does not sign in inside this app. Get a code by email, or open Groove in your browser: the ⋯ menu above, then “Open in browser”.')}</p>
        <div class="row"><span class="url">{site}</span><button class="copy" onclick={copy}>{copied ? tl('Copied') : tl('Copy link')}</button></div>
      </div>
    {/if}
    {#if emailOnly}
      <p>{tl('We will send a letter with a code or a link. No password needed.')}</p>
    {:else}
      <p>{tl('An account is optional. With it your projects are on every device you sign in on.')}</p>
      {#if !inApp}<button class="main" onclick={() => void go(signInWithGoogle, true)} disabled={busy}>{tl('Sign in with Google')}</button>{/if}
    {/if}
    <form onsubmit={submitEmail}>
      <input bind:value={email} required type="email" autocomplete="email" placeholder={tl('Email')} aria-label={tl('Email')} />
      <button disabled={busy}>{tl('Get a code')}</button>
    </form>
  {/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</div>

<style>
  .panel { width: 100%; display: flex; flex-direction: column; gap: 8px; }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); overflow-wrap: anywhere; }
  .hint { display: grid; gap: 8px; padding: 10px 12px; background: var(--surface-2); border-left: 3px solid var(--accent); border-radius: var(--r-ctl); }
  .hint p { color: var(--text-1); }
  .url { flex: 1; min-width: 0; align-self: center; font-size: var(--fs-label); color: var(--text-2); overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
  .row .copy { flex: none; }
  .err { color: var(--danger); }
  form, .row { display: flex; gap: 6px; }
  .row button { flex: 1; }
  input { flex: 1; min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .main { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
