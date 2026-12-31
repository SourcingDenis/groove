<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { answer, measuring, statistics } from '../consent.svelte';
  import { ACCOUNTS } from '../../connect/account.svelte';
  import SiteBar from './SiteBar.svelte';
</script>

<SiteBar />

<main class="page">
  <h1>{tl('Privacy')}</h1>
  <p>{ACCOUNTS ? tl('Your beats stay in this browser. If you sign in, they are also kept in your account, where only you can reach them.') : tl('Your beats and recordings stay in this browser. A link you share has the notes of the beat in it, and nothing is kept on a server.')}</p>
  {#if ACCOUNTS}<p>{tl('A beat you share by a short link is different: whoever has the link can hear it with your recordings and make a remix of it. It shows the name you typed, never your email. You can take it back at any time; remixes already made stay with their authors.')}</p>{/if}
  <h2>{tl('Statistics')}</h2>
  <p>{tl('We use Google Analytics to see which pages and features get used and whether people sign up. It gets the names of screens and buttons, the style picked on a page, and how you signed in (Google or email).')}</p>
  <p>{tl('It never gets your email, the names of your projects, your notes, your recordings or a shared beat from the address.')}</p>
  <p>{tl('Until you allow it, Google Analytics stores no cookies and gets only anonymous signals. It is never used for advertising.')}</p>
  {#if measuring()}
    <p role="status">{statistics.answer === 'granted' ? tl('You allowed statistics cookies.') : tl('Statistics cookies are off.')}</p>
    <p><button onclick={() => answer(statistics.answer === 'granted' ? 'denied' : 'granted')}>{statistics.answer === 'granted' ? tl('Turn off') : tl('Allow')}</button></p>
  {/if}
</main>

<style>
  .page { max-width: 640px; margin: 0 auto; padding: var(--s-6) var(--pad) 96px; line-height: 1.6; }
  h1 { font: 700 clamp(28px, 5vw, 44px)/1.1 var(--font); letter-spacing: -0.03em; }
  h2 { margin-top: var(--s-8); font-size: var(--fs-display); }
  p { color: var(--text-2); font-size: var(--fs-title); }
</style>
