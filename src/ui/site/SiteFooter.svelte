<script lang="ts">
  /** The site's footer: the way to a first beat on top (the step-by-step guide in the app), where to start, the knowledge base, a page per feature, and the project itself. */
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import Logo from '../Logo.svelte';
  import { signInFirst } from '../../connect/account.svelte';
  import MoveIn from '../MoveIn.svelte';
  import { NEW_SITE } from '../../move';
  import SignInCta from './SignInCta.svelte';
  import { features, stages } from './content';
  import { groups as helpGroups, ARTICLES } from '../../help';
  import { APP_HASH, BEATS_HREF, DEVICES_HASH, featureHash, HELP_HASH, helpHash, HOW_HASH, howHash, MAKE_HASH, PRIVACY_HASH, START_HASH } from './route';

  const REPO = 'https://github.com/SourcingDenis/groove';
  /** `onSame`: a link to the page that is already open changes no hash, so the site has to be told to scroll */
  let { onSame, docked = false }: { onSame: () => void; /** the glass bar is the last line */ docked?: boolean } = $props();

  const all = $derived(features());
  const groups = $derived(stages().map((s) => ({ ...s, items: all.filter((f) => f.stage === s.id) })));
  function click(e: MouseEvent) {
    const a = (e.target as Element).closest('a');
    if (a?.getAttribute('href') === location.hash) onSame();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<footer onclick={click}>
  <div class="first">
    <a href={START_HASH}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
      <span>{tl('Your first beat in five minutes')}</span>
      <span class="go" aria-hidden="true">→</span>
    </a>
    <a href={MAKE_HASH}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 5h5v5H4zM10 9h5v5h-5zM16 13h4v5h-4z" /></svg>
      <span>{tl('A track that writes itself')}</span>
      <span class="go" aria-hidden="true">→</span>
    </a>
  </div>
  {#if signInFirst()}<div class="signin"><SignInCta note /></div>{/if}
  {#if location.origin === NEW_SITE}<div class="move"><MoveIn /></div>{/if}
  <div class="daws">
    <p>{tl('Goes on into Ableton Live, FL Studio, Cubase, Logic Pro and Pro Tools.')}</p>
    <ul>{#each ['Ableton Live', 'FL Studio', 'Cubase', 'Logic Pro', 'Pro Tools'] as daw, i (daw)}<li style:--c="var(--track-{i})">{daw}</li>{/each}</ul>
    <small>{tl('Names are trademarks of their owners. Groove is not affiliated with them.')}</small>
  </div>
  <div class="in">
    <nav class="start" aria-labelledby="ft-start">
      <h2 id="ft-start">{tl('Get started')}</h2>
      <ul>
        {#if !signInFirst()}<li><a href={APP_HASH}>{tl('Open Groove')}</a></li>{/if}
        <li><a href={BEATS_HREF}>{tl('Beats to play and change')}</a></li>
        <li><a href={HOW_HASH}>{tl('How it works')}</a></li>
        <li><a href={howHash('keys')}>{tl('Keyboard shortcuts')}</a></li>
      </ul>
    </nav>
    <nav class="kb" aria-labelledby="ft-kb">
      <h2 id="ft-kb"><a href={HELP_HASH}>{tl('Knowledge base')} <span aria-hidden="true">→</span></a></h2>
      <ul class="topics">
        {#each helpGroups() as g (g.id)}<li><a href={helpHash(ARTICLES.find((a) => a.group === g.id)!.id)}>{g.title}</a></li>{/each}
      </ul>
    </nav>
    <nav class="kb" aria-labelledby="ft-map">
      <h2 id="ft-map">{tl('What Groove can do')}</h2>
      <div class="groups">
        {#each groups as g (g.id)}
          <div>
            <h3>{g.title}</h3>
            <ul>{#each g.items as f (f.id)}<li><a href={featureHash(f.id)}>{f.title}</a></li>{/each}</ul>
          </div>
        {/each}
      </div>
    </nav>
    <nav class="proj" aria-labelledby="ft-proj">
      <h2 id="ft-proj">{tl('Project')}</h2>
      <ul>
        <li><a href={PRIVACY_HASH}>{tl('Privacy')}</a></li>
        <li><a href={DEVICES_HASH}>{tl('Devices for Ableton Live')}</a></li>
        <li><a href={REPO} target="_blank" rel="noopener">{tl('Source code on GitHub')} <span aria-hidden="true">↗</span></a></li>
        <li><a href="{REPO}/issues" target="_blank" rel="noopener">{tl('Report a problem')} <span aria-hidden="true">↗</span></a></li>
      </ul>
    </nav>
  </div>
  {#if docked}
    <!-- the glass bar comes to rest here (SiteBar) -->
    <div class="dock"><p>{tl('Free, works offline, nothing to install.')}</p></div>
  {:else}
    <div class="base">
      <a class="brand" href="#/" aria-label={tl('Groove — start page')}><Logo size={24} /> Groove</a>
      <p>{tl('Free, works offline, nothing to install.')}</p>
      <button onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')}>{i18n.lang === 'uk' ? 'English' : 'Українська'}</button>
    </div>
  {/if}
</footer>

<style>
  footer { border-top: 1px solid var(--divider); background: var(--surface-1); }
  .in, .base { max-width: 1200px; margin: 0 auto; padding: 48px var(--pad) 32px; }
  .in { display: grid; gap: 40px; }
  .move { max-width: 640px; margin: 0 auto; padding: 28px var(--pad) 0; }
  .signin { padding: 28px var(--pad) 0; text-align: center; }

  /* the way in, above everything else: a light runs round its edge and glows on what is behind */
  @property --run { syntax: '<angle>'; inherits: true; initial-value: 40deg; }
  .first { --light: conic-gradient(from var(--run), var(--now), var(--track-1) 12%, transparent 30%, transparent 48%, var(--track-3) 60%, var(--track-0) 70%, transparent 84%, var(--now)); position: relative; isolation: isolate; max-width: 640px; margin: 0 auto; padding: 48px var(--pad) 0; animation: run 5s linear infinite; }
  .first::before { content: ''; position: absolute; z-index: -1; inset: 48px var(--pad) 0; border-radius: 18px; background: var(--light); filter: blur(22px); animation: glow 2.5s ease-in-out infinite alternate; }
  .first a { display: flex; align-items: center; gap: var(--s-3); min-height: 72px; padding: var(--s-3) var(--s-6); box-sizing: border-box; font: 700 clamp(16px, 2.4vw, 22px)/1.25 var(--font); color: var(--text-1); text-decoration: none; border: 2px solid transparent; border-radius: 16px; background: linear-gradient(var(--surface-0), var(--surface-0)) padding-box, var(--light) border-box, linear-gradient(var(--divider), var(--divider)) border-box; }
  .first svg { flex: none; fill: var(--now); }
  .first .go { margin-left: auto; color: var(--now); transition: transform .2s ease; }
  .first a:hover { background: linear-gradient(var(--surface-2), var(--surface-2)) padding-box, var(--light) border-box, linear-gradient(var(--divider), var(--divider)) border-box; }
  .first a:hover .go { transform: translateX(4px); }
  @keyframes run { to { --run: 400deg; } }
  @keyframes glow { from { opacity: .4; } to { opacity: .85; } }
  @media (prefers-reduced-motion: reduce) { .first, .first::before { animation: none; } }
  .daws { max-width: 1200px; margin: 0 auto; padding: 40px var(--pad) 0; text-align: center; }
  .daws p { margin: 0 0 var(--s-3); font: 600 var(--fs-title) var(--font); }
  .daws ul { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s-3); margin-bottom: var(--s-3); }
  .daws li { padding: 10px 18px; font: 700 var(--fs-title) var(--font); border: 1px solid var(--divider); border-bottom: 3px solid var(--c); border-radius: 10px; }
  .daws small { font-size: var(--fs-label); color: var(--text-2); }
  h2 { margin: 0 0 var(--s-3); font: 700 var(--fs-title) var(--font); }
  h3 { margin: 0 0 var(--s-1); font: 600 var(--fs-label) var(--font); color: var(--now); }
  ul { list-style: none; margin: 0; padding: 0; }
  li a { display: inline-block; padding: 6px 0; font-size: var(--fs-title); line-height: 1.35; color: var(--text-2); text-decoration: none; }
  li a:hover { color: var(--text-1); text-decoration: underline; text-underline-offset: 4px; }
  h2 a { color: inherit; text-decoration: none; }
  h2 a:hover { text-decoration: underline; text-underline-offset: 4px; }
  .groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--s-6); }
  .base { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3) var(--s-6); padding-block: var(--s-4); border-top: 1px solid var(--divider); }
  .brand { display: flex; align-items: center; gap: var(--s-2); font: 700 var(--fs-title) var(--font); color: var(--text-1); text-decoration: none; }
  .dock { padding: 0 var(--pad) calc(72px + max(12px, env(safe-area-inset-bottom))); }
  .dock p { margin: 0; font-size: var(--fs-body); color: var(--text-2); text-align: center; }
  /* with room for it the bar says this itself */
  @media (min-width: 700px) { .dock p { display: none; } }
  .base p { margin: 0; flex: 1 1 200px; font-size: var(--fs-body); color: var(--text-2); }
  .base button { min-height: 40px; padding: 0 var(--s-3); }
  @media (min-width: 900px) { .in { grid-template-columns: 1fr 1fr 2.4fr 1fr; } }
</style>
