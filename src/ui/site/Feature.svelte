<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { features, stages } from './content';
  import { i18n } from '../../i18n.svelte';
  import { FEATURE_ARTICLES, loadArticles, type Articles } from '../../help';
  import { APP_HASH, featureHash, helpHash, MAKE_HASH } from './route';
  import Glyph from './Glyph.svelte';
  import { signInFirst } from '../../connect/account.svelte';
  import { inApp } from './inapp';
  import SignInCta from './SignInCta.svelte';
  import SiteBar from './SiteBar.svelte';
  import { reveal } from './fx';

  interface Props { id: string }
  let { id }: Props = $props();

  const all = $derived(features());
  const idx = $derived(Math.max(0, all.findIndex((f) => f.id === id)));
  const f = $derived(all[idx]);
  const stage = $derived(stages().find((s) => s.id === f.stage)!);
  const prev = $derived(idx > 0 ? all[idx - 1] : null);
  const next = $derived(idx < all.length - 1 ? all[idx + 1] : null);
  // the texts of the knowledge base are a file of their own; without them the page is whole, only shorter
  let articles = $state.raw<Articles | null>(null);
  $effect(() => { loadArticles(i18n.lang).then((a) => (articles = a), () => {}); });
  const colour = $derived(`var(--track-${idx % 8})`);
</script>

<SiteBar />

<main class="page" style="--c:{colour}">
  <nav class="crumbs" aria-label={tl('Breadcrumbs')}>
    <a href="#/">← {tl('Feature map')}</a>
    <span aria-hidden="true">/</span>
    <span>{stage.n} {stage.title}</span>
  </nav>

  {#key f.id}
  <header class="fhead">
    <div class="text">
      <p class="kicker">{stage.n} · {stage.title} · {stage.text}</p>
      <h1>{f.title}</h1>
      <p class="lead">{f.lead}</p>
      <div class="ways">
        <SignInCta />
        {#if f.id === 'generate'}<a class="btn big" href={MAKE_HASH}>{tl('Try it right here')} →</a>{/if}
      </div>
    </div>
    <div class="art"><Glyph id={f.id} big /></div>
  </header>

  <section aria-labelledby="can">
    <h2 id="can">{tl('What you can do')}</h2>
    <ul class="items">
      {#each f.items as it, i}
        <li use:reveal={i * 90}><span class="ix">{String(i + 1).padStart(2, '0')}</span><h3>{it.t}</h3><p>{it.d}</p></li>
      {/each}
    </ul>
  </section>

  <section class="how">
    <div>
      <h2>{tl('Where to find it')}</h2>
      <dl class="paths">
        <dt>{tl('Computer')}</dt>
        <dd class="path">{#each f.where as w, i}{#if i}<span class="sep" aria-hidden="true">›</span>{/if}<span class="chip">{w}</span>{/each}</dd>
        <dt>{tl('Phone and tablet')}</dt>
        <dd class="path">{#each f.phone as w, i}{#if i}<span class="sep" aria-hidden="true">›</span>{/if}<span class="chip">{w}</span>{/each}</dd>
      </dl>
    </div>
    <div>
      <h2>{tl('Try it')}</h2>
      <ol class="recipe">
        {#each f.steps as s, i}<li use:reveal={i * 90}>{s}</li>{/each}
      </ol>
    </div>
  </section>

  {#if articles}
    <section class="deep" aria-labelledby="deep">
      <h2 id="deep">{tl('In detail')}</h2>
      <ul>
        {#each FEATURE_ARTICLES[f.id] ?? [] as a (a)}
          <li><a href={helpHash(a)}><b>{articles[a].title}</b><span>{articles[a].summary}</span></a></li>
        {/each}
      </ul>
    </section>
  {/if}
  {/key}

  <nav class="pager" aria-label={tl('More features')}>
    {#if prev}<a class="pg" href={featureHash(prev.id)}><small>← {tl('Previous')}</small><span>{prev.title}</span></a>{:else}<span></span>{/if}
    {#if next}<a class="pg nx" href={featureHash(next.id)}><small>{tl('Next')} →</small><span>{next.title}</span></a>
    {:else}<a class="pg nx" href={APP_HASH}><small>{tl('That is everything')} →</small><span>{tl(!signInFirst() ? 'Open Groove' : inApp ? 'Sign in by email' : 'Sign in with Google')}</span></a>{/if}
  </nav>

  <ol class="strip" aria-label={tl('All features')}>
    {#each all as g, i}
      <li><a href={featureHash(g.id)} class:cur={g.id === f.id} aria-current={g.id === f.id ? 'page' : undefined} style="--d:var(--track-{i % 8})">{g.title}</a></li>
    {/each}
  </ol>
</main>

<style>
  .page { max-width: 1080px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { display: flex; gap: var(--s-2); align-items: center; padding: var(--s-4) 0; font: var(--fs-label) var(--font); color: var(--text-2); }
  /* a finger needs more than the line of text */
  .crumbs a { padding: 14px 0; margin: -14px 0; color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { text-decoration: underline; text-underline-offset: 4px; }

  .fhead { display: grid; gap: var(--s-8); padding: var(--s-6) 0 56px; animation: up .35s ease-out both; }
  .ways { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--s-3); }
  .kicker { margin: 0 0 var(--s-3); font: 600 var(--fs-caption) var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--c); }
  h1 { margin: 0; font: 700 clamp(32px, 5vw, 56px)/1.05 var(--font); letter-spacing: -0.03em; }
  .lead { margin: var(--s-6) 0 var(--s-8); font-size: var(--fs-value); line-height: 1.65; color: var(--text-2); max-width: 620px; }
  .art { padding: var(--s-6); background: var(--surface-1); border-radius: var(--r-panel); align-self: start; }

  h2 { margin: 0 0 var(--s-4); font: 600 var(--fs-caption) var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--text-2); }
  .items { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); border-radius: var(--r-panel); overflow: hidden; }
  .items li { padding: var(--s-6); background: var(--surface-1); display: grid; gap: var(--s-2); align-content: start; }
  .ix { font: 700 var(--fs-caption) var(--mono); color: var(--c); }
  h3 { margin: 0; font: 700 var(--fs-value)/1.25 var(--font); }
  .items p { margin: 0; color: var(--text-2); line-height: 1.6; font-size: var(--fs-title); }

  .how { display: grid; gap: var(--s-8); margin-top: 56px; }
  .paths { margin: 0; display: grid; gap: var(--s-2); }
  .paths dt { font: 600 var(--fs-caption) var(--mono); color: var(--text-2); letter-spacing: .06em; text-transform: uppercase; }
  .paths dd + dt { margin-top: var(--s-3); }
  .path { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); margin: 0; }
  .chip { padding: 6px 12px; font: 600 var(--fs-body) var(--font); background: var(--surface-2); border-radius: 4px; }
  .sep { color: var(--text-3); }
  .recipe { margin: 0; padding: 0; list-style: none; counter-reset: s; display: grid; gap: var(--s-3); }
  .recipe li { counter-increment: s; display: grid; grid-template-columns: 32px 1fr; align-items: baseline; font-size: var(--fs-title); line-height: 1.5; }
  .recipe li::before { content: counter(s); display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--c); color: var(--on-track); font: 700 var(--fs-caption) var(--mono); }

  .deep { margin-top: 56px; }
  .deep ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); }
  .deep a { display: grid; gap: 4px; height: 100%; box-sizing: border-box; padding: var(--s-4); color: var(--text-1); text-decoration: none; background: var(--surface-1); border-radius: var(--r-panel); }
  .deep a:hover { background: var(--surface-2); }
  .deep b { font: 700 var(--fs-title)/1.3 var(--font); }
  .deep span { font-size: var(--fs-body); line-height: 1.5; color: var(--text-2); }

  .pager { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-3); margin-top: 72px; }
  .pg { display: grid; gap: 4px; padding: var(--s-4); color: var(--text-1); text-decoration: none; background: var(--surface-1); border-radius: var(--r-panel); transition: transform .15s ease; }
  .pg:hover { background: var(--surface-2); transform: translateY(-2px); }
  .pg small { color: var(--text-2); font: var(--fs-caption) var(--font); }
  .pg span { font: 700 var(--fs-title) var(--font); }
  .nx { text-align: right; }

  .strip { list-style: none; display: flex; flex-wrap: wrap; gap: var(--s-2); margin: var(--s-8) 0 0; padding: var(--s-4) 0 0; border-top: 1px solid var(--divider); }
  .strip a { display: inline-block; padding: 4px 10px; font: var(--fs-caption) var(--font); color: var(--text-2); text-decoration: none; border-left: 3px solid var(--d); background: var(--surface-1); border-radius: 2px; }
  .strip a:hover { color: var(--text-1); }
  .strip a.cur { color: var(--text-1); background: var(--surface-3); font-weight: 700; }

  @media (min-width: 860px) {
    .fhead { grid-template-columns: 1.4fr 1fr; align-items: center; }
    .how { grid-template-columns: 1fr 1fr; }
  }
  @keyframes up { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .fhead { animation: none; } }
</style>
