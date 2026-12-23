<script lang="ts">
  /** The site's footer: where to start, a page per feature as a knowledge base, and the project itself. */
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import Logo from '../Logo.svelte';
  import { features, stages } from './content';
  import { APP_HASH, featureHash, HOW_HASH, howHash } from './route';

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
  <div class="in">
    <nav class="start" aria-labelledby="ft-start">
      <h2 id="ft-start">{tl('Get started')}</h2>
      <ul>
        <li><a href={APP_HASH}>{tl('Open Groove')}</a></li>
        <li><a href={howHash('first-beat')}>{tl('Your first beat in five minutes')}</a></li>
        <li><a href={HOW_HASH}>{tl('How it works')}</a></li>
        <li><a href={howHash('keys')}>{tl('Keyboard shortcuts')}</a></li>
      </ul>
    </nav>
    <nav class="kb" aria-labelledby="ft-kb">
      <h2 id="ft-kb">{tl('Knowledge base')}</h2>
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
  h2 { margin: 0 0 var(--s-3); font: 700 16px var(--mono); }
  h3 { margin: 0 0 var(--s-1); font: 600 13px var(--mono); color: var(--accent); }
  ul { list-style: none; margin: 0; padding: 0; }
  li a { display: inline-block; padding: 6px 0; font-size: 15px; line-height: 1.35; color: var(--text-2); text-decoration: none; }
  li a:hover { color: var(--text-1); text-decoration: underline; text-underline-offset: 4px; }
  .groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--s-6); }
  .base { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3) var(--s-6); padding-block: var(--s-4); border-top: 1px solid var(--divider); }
  .brand { display: flex; align-items: center; gap: var(--s-2); font: 700 16px var(--mono); color: var(--text-1); text-decoration: none; }
  .dock { padding: 0 var(--pad) calc(72px + max(12px, env(safe-area-inset-bottom))); }
  .dock p { margin: 0; font-size: 14px; color: var(--text-2); text-align: center; }
  /* with room for it the bar says this itself */
  @media (min-width: 700px) { .dock p { display: none; } }
  .base p { margin: 0; flex: 1 1 200px; font-size: 14px; color: var(--text-2); }
  .base button { min-height: 40px; padding: 0 var(--s-3); }
  @media (min-width: 900px) { .in { grid-template-columns: 1.1fr 2.6fr 1fr; } }
</style>
