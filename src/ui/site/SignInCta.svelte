<script lang="ts">
  /**
   * The way into the app: "Sign in with Google" until someone is signed in, then (or where accounts are not set up) a plain
   * link. Either way it is a link to the app; Root.svelte sends the click to Google first, or to the email form where Google
   * does not sign in (inapp.ts).
   */
  import { tl } from '../../i18n.svelte';
  import { signInFirst } from '../../connect/account.svelte';
  import { byEmail } from './email.svelte';
  import { inApp } from './inapp';
  import { APP_HASH, TRACK_HASH } from './route';
  import { waitForSignIn } from './made';

  /** `note`: with a line on what signing in is good for. `small`: for the header. `quiet`: another button is the main one on this screen */
  /** `to`: where in the app it leads. `open`: what the plain link says */
  let { note = false, small = false, quiet = false, to = APP_HASH, open }: { note?: boolean; small?: boolean; quiet?: boolean; to?: string; open?: string } = $props();

  function mail() {
    if (to === TRACK_HASH) waitForSignIn();
    byEmail.to = to;
    byEmail.open = true;
  }
</script>

{#if signInFirst()}
  <span class="signin">
    {#if inApp}
    <a class="btn" class:primary={!quiet} class:big={!small} href={to}>{tl(small ? 'Sign in' : 'Sign in by email')}</a>
    {:else}
    <!-- colours and mark by Google's rules for this button -->
    <a class="btn google" class:big={!small} class:small href={to}>
      <svg viewBox="0 0 48 48" width={small ? 18 : 20} height={small ? 18 : 20} aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span class="long">{tl('Sign in with Google')}</span>
      {#if small}<span class="short">{tl('Sign in')}</span>{/if}
    </a>
    {#if !small}<button class="mail" onclick={mail}>{tl('or by email')}</button>{/if}
    {/if}
    {#if note}<span class="note">{tl('Free. Your beats on every device you sign in on.')}</span>{/if}
  </span>
{:else}
  <a class="btn" class:primary={!quiet} class:big={!small} href={to}>{open ?? tl('Open Groove')}{small ? '' : ' →'}</a>
{/if}

<style>
  .signin { display: inline-grid; max-width: 100%; gap: var(--s-2); justify-items: center; }
  .signin .btn.google { gap: 12px; white-space: nowrap; background: #fff; color: #1f1f1f; border-color: #747775; }
  .signin .btn.google.small { gap: 10px; padding: 0 12px; }
  .signin .btn.google:hover { background: #f2f2f2; border-color: #747775; }
  .short { display: none; }
  @media (max-width: 519px) { .small .long { display: none; } .small .short { display: inline; } }
  .mail { min-height: 32px; padding: 0 var(--s-3); font-size: var(--fs-body); color: var(--text-1); background: none; border: 0; text-decoration: underline; text-underline-offset: 4px; }
  .mail:hover { text-decoration: underline; text-underline-offset: 4px; }
  .note { font-size: var(--fs-body); color: var(--text-2); text-align: center; }
</style>
