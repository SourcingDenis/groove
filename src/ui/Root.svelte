<script lang="ts">
  import { onMount, tick, type Component } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { account, signInFirst, signInWithGoogle } from '../connect/account.svelte';
  import { FEATURE_IDS, features } from './site/content';
  import { APP_HASH, BEAT_HASH, beatsPath, GO_HASH, makePath, parseRoute, LINK_HASH, REMIX_HASH, sharedPath, SOUND_HASH, START_HASH, TAKE_HASH, TRACK_HASH, WALK_HASH } from './site/route';
  import { page } from '../analytics';
  import { waitForSignIn } from './site/made';
  import Consent from './Consent.svelte';
  import PrivacyPage from './site/PrivacyPage.svelte';
  import { byEmail } from './site/email.svelte';
  import { inApp } from './site/inapp';
  import { celebrate, opensApp } from './site/confetti';
  import './site/fx.css';
  import Home from './site/Home.svelte';
  import Feature from './site/Feature.svelte';
  import HowPage from './site/HowPage.svelte';
  import DevicesPage from './site/DevicesPage.svelte';
  import { ARTICLE_IDS } from '../help';
  import SiteBar from './site/SiteBar.svelte';
  import SiteFooter from './site/SiteFooter.svelte';

  // an installed app opens straight into the groovebox; the web opens the feature map
  const standalone = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  /** a page of the library of beats is an address of its own; any `#/…` link there leads to the site's root (its <base>) */
  const own = beatsPath(location.pathname) ?? makePath(location.pathname) ?? sharedPath(location.pathname, location.search);
  // a `#/…` link on such a page leads to the site's root: only the bare address is the page's own
  const read = () => own ?? parseRoute(location.hash, standalone, FEATURE_IDS, ARTICLE_IDS);
  let route = $state(read());

  /** Every link into the app goes through Google first; it comes back into the app (account.svelte.ts). Inside another app Google refuses: by email there. */
  let leaving = false;
  let signInError = $state('');
  async function signIn(to: string) {
    if (leaving) return;
    if (to === TRACK_HASH) waitForSignIn(); // also for the way by email
    if (inApp) { byEmail.to = to; byEmail.open = true; return; }
    leaving = true;
    signInError = await signInWithGoogle(to);
    if (signInError) leaving = false; // else the page is on its way
  }

  // the form comes with the sync code behind it: loaded only when asked for
  const emailForm = () => Promise.all([import('./Sheet.svelte'), import('./AccountPanel.svelte')]);
  $effect(() => {
    if (!byEmail.open || !account.email) return;
    byEmail.open = false;
    location.href = new URL(byEmail.to, document.baseURI).href; // signed in with the code: on into the app
  });

  let site: HTMLElement | undefined = $state();
  $effect(() => {
    const el = site;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      // what was made on the start page opens at once: nobody signs in before hearing what for
      const beat = (e.target as Element).closest?.('a')?.getAttribute('href');
      if (beat && [BEAT_HASH, WALK_HASH, SOUND_HASH, TAKE_HASH, REMIX_HASH, LINK_HASH, GO_HASH].some((h) => beat.startsWith(h))) return celebrate(e, beat);
      const to = [APP_HASH, START_HASH, TRACK_HASH].find((h) => opensApp(e, h));
      if (!to) return;
      if (signInFirst()) {
        e.preventDefault();
        void signIn(to);
      } else celebrate(e, to);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  });

  // the app (Tone.js, the engine) loads only when it is opened, so the map stays light
  let App = $state<Component | null>(null);
  $effect(() => {
    if (route.name === 'app' && !App) void import('./App.svelte').then((m) => (App = m.default));
  });

  // and the visuals alone, for a second screen
  let Show = $state<Component | null>(null);
  $effect(() => { if (route.name === 'show' && !Show) void import('./Show.svelte').then((m) => (Show = m.default)); });

  // so does the knowledge base, with everything its articles are built from
  let HelpPage = $state<Component<{ id: string | null }> | null>(null);
  let helpFailed = $state(false);
  function loadHelp() {
    helpFailed = false;
    import('./help/HelpPage.svelte').then((m) => (HelpPage = m.default), () => (helpFailed = true));
  }
  $effect(() => { if (route.name === 'help' && !HelpPage) loadHelp(); });

  // and the library of beats with its catalogue
  let BeatsPage = $state<Component<{ slug: string | null }> | null>(null);
  let beatsFailed = $state(false);
  function loadBeats() {
    beatsFailed = false;
    import('./site/BeatsPage.svelte').then((m) => (BeatsPage = m.default), () => (beatsFailed = true));
  }
  $effect(() => { if (route.name === 'beats' && !BeatsPage) loadBeats(); });

  function onHash() {
    const next = read();
    // leaving the running app: reload, so its audio engine and timers stop cleanly
    if ((route.name === 'app' || route.name === 'show') && next.name !== route.name) { location.reload(); return; }
    route = next;
    void toSection();
  }

  /** To the part of the page the link names, or to its top. */
  async function toSection() {
    await tick();
    const part = route.name === 'how' && route.section ? document.getElementById(route.section) : null;
    if (part) part.scrollIntoView();
    else window.scrollTo(0, 0);
  }
  onMount(() => { if (route.name === 'how' && route.section) void toSection(); });

  $effect(() => page(route.name));

  // a beat someone shared
  let SharedPage = $state<Component<{ id: string | null; code?: string }> | null>(null);
  let sharedFailed = $state(false);
  function loadShared() {
    sharedFailed = false;
    import('./site/SharedPage.svelte').then((m) => (SharedPage = m.default), () => (sharedFailed = true));
  }
  $effect(() => { if (route.name === 'shared' && !SharedPage) loadShared(); });

  // the page that makes a track, with the generator behind it: its own chunk
  let MakePage = $state<Component | null>(null);
  let makeFailed = $state(false);
  function loadMake() {
    makeFailed = false;
    import('./site/MakePage.svelte').then((m) => (MakePage = m.default), () => (makeFailed = true));
  }
  $effect(() => { if (route.name === 'make' && !MakePage) loadMake(); });

  // two melodies heard blind
  let ComparePage = $state<Component | null>(null);
  let compareFailed = $state(false);
  function loadCompare() {
    compareFailed = false;
    import('./site/ComparePage.svelte').then((m) => (ComparePage = m.default), () => (compareFailed = true));
  }
  $effect(() => { if (route.name === 'compare' && !ComparePage) loadCompare(); });

  $effect(() => {
    const base = tl('Groove — groovebox for jamming');
    if (route.name === 'feature') {
      const id = route.id;
      const f = features().find((x) => x.id === id);
      document.title = f ? `${f.title} · Groove` : base;
    } else if (route.name === 'show') document.title = `${tl('Visuals')} · Groove`;
    else if (route.name === 'how') document.title = `${tl('How it works')} · Groove`;
    else if (route.name === 'privacy') document.title = `${tl('Privacy')} · Groove`;
    else if (route.name === 'make') document.title = `${tl('Make a track in your browser')} · Groove`;
    else if (route.name === 'compare') document.title = `${tl('Which melody is better?')} · Groove`;
    else if (route.name === 'devices') document.title = `${tl('Devices for Ableton Live')} · Groove`;
    else if (route.name === 'help') { if (!route.id) document.title = `${tl('Knowledge base')} · Groove`; } // an article sets its own (HelpBrowser)
    else if (route.name !== 'beats' && route.name !== 'shared') document.title = base; // a beat sets its own (BeatsPage)
  });
</script>

<!-- back from Google with the browser's Back: the page may be restored as it was left -->
<svelte:window onhashchange={onHash} onpageshow={(e) => { if (e.persisted) leaving = false; }} />

{#if route.name === 'app'}
  {#if App}<App />{:else}<div class="loading" role="status">Groove…</div>{/if}
{:else if route.name === 'show'}
  {#if Show}<Show />{:else}<div class="loading" role="status">Groove…</div>{/if}
{:else}
  <!-- every link into the app throws confetti; for who is not signed in it leads to Google -->
  <div class="site" bind:this={site}>
    {#if route.name === 'feature'}<Feature id={route.id} />{:else if route.name === 'how'}<HowPage />{:else if route.name === 'devices'}<DevicesPage />{:else if route.name === 'beats'}
      {#if BeatsPage}<BeatsPage slug={route.slug ?? null} />
      {:else if beatsFailed}<div class="loading" role="alert"><p>{tl('The beats did not load. Check the connection.')}</p><button onclick={loadBeats}>{tl('Try again')}</button></div>
      {:else}<div class="loading" role="status">Groove…</div>{/if}
    {:else if route.name === 'privacy'}<PrivacyPage />
    {:else if route.name === 'shared'}
      {#if SharedPage}{#key route.code ?? route.id}<SharedPage id={route.id} code={route.code} />{/key}
      {:else if sharedFailed}<div class="loading" role="alert"><p>{tl('The page did not load. Check the connection.')}</p><button onclick={loadShared}>{tl('Try again')}</button></div>
      {:else}<div class="loading" role="status">Groove…</div>{/if}
    {:else if route.name === 'make'}
      {#if MakePage}<MakePage />
      {:else if makeFailed}<div class="loading" role="alert"><p>{tl('The page did not load. Check the connection.')}</p><button onclick={loadMake}>{tl('Try again')}</button></div>
      {:else}<div class="loading" role="status">Groove…</div>{/if}
    {:else if route.name === 'compare'}
      {#if ComparePage}<ComparePage />
      {:else if compareFailed}<div class="loading" role="alert"><p>{tl('The page did not load. Check the connection.')}</p><button onclick={loadCompare}>{tl('Try again')}</button></div>
      {:else}<div class="loading" role="status">Groove…</div>{/if}
    {:else if route.name === 'help'}
      {#if HelpPage}<HelpPage id={route.id ?? null} />
      {:else if helpFailed}<div class="loading" role="alert"><p>{tl('The articles did not load. Check the connection.')}</p><button onclick={loadHelp}>{tl('Try again')}</button></div>
      {:else}<div class="loading" role="status">Groove…</div>{/if}
    {:else}<Home />{/if}
    <SiteFooter onSame={() => void toSection()} docked={route.name === 'home'} />
    {#if route.name === 'home'}<SiteBar float onSame={() => void toSection()} />{/if}
    {#if byEmail.open}
      {#await emailForm() then [{ default: Sheet }, { default: AccountPanel }]}
        <Sheet title={tl('Sign in by email')} onClose={() => (byEmail.open = false)}><AccountPanel emailOnly /></Sheet>
      {:catch}
        <div class="error" role="alert"><span>{tl('No connection. Check the internet and try again.')}</span><button onclick={() => (byEmail.open = false)}>{tl('OK')}</button></div>
      {/await}
    {/if}
    {#if signInError}
      <div class="error" role="alert"><span>{signInError}</span><button onclick={() => (signInError = '')}>{tl('OK')}</button></div>
    {/if}
  </div>
{/if}

<Consent />

<style>
  .error { position: fixed; z-index: 20; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: var(--s-3); width: max-content; max-width: calc(100vw - 24px); box-sizing: border-box; padding: var(--s-3); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--danger); border-radius: var(--r-panel); }
  .loading { display: grid; place-items: center; min-height: 100dvh; font: 700 var(--fs-display) var(--font); color: var(--text-2); }
  .site {
    --pad: 20px;
    min-height: 100dvh;
    overflow-x: clip; /* the blurred lights reach past the edges; clip, not hidden, keeps position: sticky working */
    user-select: text;
    -webkit-user-select: text;
    background:
      radial-gradient(ellipse 70% 40% at 15% -5%, color-mix(in srgb, var(--now) 8%, transparent), transparent),
      radial-gradient(circle, color-mix(in srgb, var(--text-3) 35%, transparent) 1px, transparent 1px) 0 0 / 24px 24px,
      var(--surface-0);
  }
  @media (min-width: 700px) { .site { --pad: 40px; } }
  .site :global(.btn) { display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: 40px; padding: 0 var(--s-4); font: 600 var(--fs-body) var(--font); color: var(--text-1); text-decoration: none; background: var(--surface-2); border-radius: var(--r-panel); cursor: pointer; transition: transform .12s ease, background .15s ease, border-color .15s ease; }
  .site :global(.btn:hover) { transform: translateY(-1px); border-color: var(--text-2); }
  .site :global(.btn:active) { transform: none; }
  .site :global(.btn.primary:hover) { filter: brightness(1.08); }
  .site :global(.btn.big) { min-height: 52px; padding: 0 var(--s-6); font-size: var(--fs-title); }
</style>
