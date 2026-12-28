<script lang="ts">
  /**
   * The knowledge base: search, contents and one article. The same on the site (a page) and in the app (a sheet).
   * With `go` a link calls it and leaves the address alone, as the app needs; without it links are plain links.
   */
  import { untrack } from 'svelte';
  import { i18n, tl } from '../../i18n.svelte';
  import { ARTICLES, type ArticleId, type Articles, groups, loadArticles, metaOf } from '../../help';
  import { search } from '../../help/text';
  import { HELP_HASH, helpHash } from '../site/route';
  import HelpArticle from './HelpArticle.svelte';

  interface Props { id: string | null; go?: (id: string | null) => void }
  let { id, go }: Props = $props();

  let all = $state.raw<Articles | null>(null);
  let failed = $state(false);
  let tries = $state(0);
  $effect(() => {
    void tries;
    let current = true;
    failed = false;
    loadArticles(i18n.lang).then((a) => { if (current) all = a; }, () => { if (current) failed = true; });
    return () => { current = false; };
  });

  let query = $state('');
  const hits = $derived(all && query.trim() ? search(all, query, tl) : null);
  const at = $derived(ARTICLES.findIndex((a) => a.id === id));
  const meta = $derived(id ? metaOf(id) : undefined);
  const article = $derived(all && meta ? all[meta.id as ArticleId] : null);
  const prev = $derived(at > 0 ? ARTICLES[at - 1].id : null);
  const next = $derived(at >= 0 && at < ARTICLES.length - 1 ? ARTICLES[at + 1].id : null);
  const listed = $derived(groups().map((g) => ({ ...g, items: ARTICLES.filter((a) => a.group === g.id).map((a) => a.id) })));

  let root = $state<HTMLElement>();
  function open(e: MouseEvent, to: string | null) {
    // a new tab stays a new tab
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    query = '';
    if (!go) return;
    e.preventDefault();
    go(to);
  }
  // another article: from its top, and a screen reader starts at its title. The page of the site scrolls by itself (Root).
  let shown = untrack(() => id);
  $effect(() => {
    if (id === shown) return;
    shown = id;
    if (go) root?.scrollIntoView({ block: 'start' });
    root?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  });
  $effect(() => { if (!go && article) document.title = `${article.title} · Groove`; });
</script>

{#snippet toc()}
  {#each listed as g (g.id)}
    <div class="tgroup">
      <b>{g.title}</b>
      <ul>{#each g.items as a (a)}<li><a href={helpHash(a)} aria-current={a === id ? 'page' : undefined} onclick={(e) => open(e, a)}>{all?.[a].title}</a></li>{/each}</ul>
    </div>
  {/each}
{/snippet}

<div class="help" class:app={!!go} bind:this={root}>
  {#if failed}
    <p role="alert">{tl('The articles did not load. Check the connection.')}</p>
    <button onclick={() => tries++}>{tl('Try again')}</button>
  {:else if all}
    <div class="cols" class:reading={!!article}>
      <div class="side">
        <input type="search" bind:value={query} placeholder={tl('Search: LFO, sidechain, export…')} aria-label={tl('Search the knowledge base')} autocomplete="off" />
        {#if article}<nav class="toc" aria-label={tl('Knowledge base')}>{@render toc()}</nav>{/if}
      </div>

      <div class="main">
        {#if hits}
          <h1 class="found" role="status" tabindex="-1">{hits.length ? tl('Found: {n}', { n: hits.length }) : tl('Nothing found')}</h1>
          <ul class="cards one">
            {#each hits as x (x.id)}<li><a href={helpHash(x.id)} onclick={(e) => open(e, x.id)}><b>{x.title}</b><span>{x.snippet}</span></a></li>{/each}
          </ul>
          {#if !hits.length}<p>{tl('Try one word, or look through the contents.')}</p><button onclick={() => (query = '')}>{tl('Contents')}</button>{/if}
        {:else if article && meta}
          <a class="back" href={HELP_HASH} onclick={(e) => open(e, null)}>← {tl('All articles')}</a>
          {#key meta.id}<HelpArticle {meta} {article} go={open} />{/key}
          <nav class="next" aria-label={tl('What next')}>
            <h2>{tl('What next')}</h2>
            <ul class="cards">
              {#each meta.next as n (n)}<li><a href={helpHash(n)} onclick={(e) => open(e, n)}><b>{all[n as ArticleId].title}</b><span>{all[n as ArticleId].summary}</span></a></li>{/each}
            </ul>
            <div class="pager">
              {#if prev}<a href={helpHash(prev)} onclick={(e) => open(e, prev)}>← {all[prev].title}</a>{:else}<span></span>{/if}
              {#if next}<a class="nx" href={helpHash(next)} onclick={(e) => open(e, next)}>{all[next].title} →</a>{/if}
            </div>
          </nav>
        {:else}
          {#if !go}<h1 tabindex="-1">{tl('Knowledge base')}</h1>{/if}
          <p class="lead">{tl('Everything Groove can do, step by step. Start with the first beat, or search for what you need right now.')}</p>
          {#each listed as g (g.id)}
            <section aria-labelledby="hg-{g.id}">
              <h2 id="hg-{g.id}">{g.title}</h2>
              <p class="gt">{g.text}</p>
              <ul class="cards">
                {#each g.items as a (a)}<li><a href={helpHash(a)} onclick={(e) => open(e, a)}><b>{all[a].title}</b><span>{all[a].summary}</span></a></li>{/each}
              </ul>
            </section>
          {/each}
        {/if}
      </div>
    </div>
  {:else}<p class="wait" role="status">{tl('Loading…')}</p>{/if}
</div>

<style>
  .help { container: help / inline-size; user-select: text; -webkit-user-select: text; font-size: var(--fs-title); line-height: 1.55; color: var(--text-1); }
  .app { padding: var(--s-2) var(--s-2) var(--s-8); }
  h1, h2, p, ul { margin: 0; }
  h1:focus { outline: none; }
  h1 { font: 700 clamp(28px, 6cqi, 48px)/1.1 var(--font); letter-spacing: -0.03em; }
  h1.found { font-size: var(--fs-value); letter-spacing: 0; }
  h2 { font: 700 var(--fs-display)/1.25 var(--font); }
  .lead { max-width: 620px; font-size: var(--fs-value); color: var(--text-2); }
  .app .lead { font-size: var(--fs-title); }
  .gt { margin-top: 2px; color: var(--text-2); }
  .wait { min-height: 60vh; color: var(--text-2); }

  .cols, .main { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-6); align-content: start; }
  .main section { margin-top: var(--s-2); }
  input { width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 var(--s-4); background: var(--surface-1); border-radius: 8px; }
  .toc { display: none; }
  .back { justify-self: start; padding: 6px 0; font-size: var(--fs-body); color: var(--text-1); }

  ul { padding: 0; list-style: none; }
  .cards { display: grid; gap: var(--s-3); grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); margin-top: var(--s-3); }
  .cards.one { grid-template-columns: minmax(0, 1fr); max-width: 720px; margin: 0; }
  .cards a { display: grid; gap: 4px; align-content: start; height: 100%; box-sizing: border-box; padding: var(--s-4); color: var(--text-1); text-decoration: none; background: var(--surface-1); border-radius: 8px; }
  .cards a:hover { filter: var(--hover); }
  .cards b { font: 700 var(--fs-title)/1.3 var(--font); }
  .cards span { font-size: var(--fs-body); line-height: 1.5; color: var(--text-2); }

  .next { max-width: 720px; margin-top: var(--s-6); padding-top: var(--s-6); border-top: 1px solid var(--divider); }
  .pager { display: flex; justify-content: space-between; gap: var(--s-4); margin-top: var(--s-6); font-size: var(--fs-body); }
  .pager a { color: var(--text-1); padding: 6px 0; text-underline-offset: 3px; }
  .nx { text-align: right; }

  /* room for the contents beside the article */
  @container help (min-width: 940px) {
    .cols.reading { grid-template-columns: 270px minmax(0, 1fr); gap: 48px; }
    .reading .side { position: sticky; top: 72px; align-self: start; max-height: calc(100dvh - 88px); overflow: auto; padding-right: var(--s-2); }
    .reading .toc { display: grid; gap: var(--s-4); margin-top: var(--s-4); }
    .reading .back { display: none; }
  }
  .tgroup b { font: 600 var(--fs-label) var(--font); color: var(--text-2); }
  .tgroup a { display: block; padding: 5px 10px; font-size: var(--fs-body); line-height: 1.35; color: var(--text-1); text-decoration: none; border-radius: 6px; }
  .tgroup a:hover { background: var(--surface-2); }
  .tgroup a[aria-current] { background: var(--surface-3); font-weight: 600; }
</style>
