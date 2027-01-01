<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { DEVICE_DEFS, explained, formatParam, type ParamDef } from '../../devices';
  import type { ArticleMeta } from '../../help';
  import { ARTICLE_SCREENS, SCREENS } from '../../help/screens';
  import { optionsOf } from '../../help/sets';
  import { labelOf } from '../../help/text';
  import type { ArticleText } from '../../help/types';
  import { START_HASH } from '../site/route';
  import HelpArt from './HelpArt.svelte';
  import HelpText from './HelpText.svelte';
  import { screenHref } from './screenHref';
  import { openScreen } from './state.svelte';

  interface Props { meta: ArticleMeta; article: ArticleText; go: (e: MouseEvent, id: string) => void }
  let { meta, article, go }: Props = $props();

  let root = $state<HTMLElement>();
  const heads = $derived(article.blocks.flatMap((b, i) => (b.t === 'h' ? [{ i, text: b.text }] : [])));
  // buttons, not links: inside the app the address must stay as it is
  const jump = (i: number) => {
    const h = root?.querySelector<HTMLElement>(`[data-h="${i}"]`);
    h?.scrollIntoView({ block: 'start' });
    h?.focus({ preventScroll: true });
  };
  const defOf = (kind: string) => DEVICE_DEFS.find((d) => d.kind === kind)!;
  /** What a setting can be, and what a new device starts with. */
  const range = (q: ParamDef) => (q.options ? q.options.map((o) => tl(o)).join(', ') : `${formatParam(q, q.min)} … ${formatParam(q, q.max)}`);
  const start = (q: ParamDef) => (q.options ? tl(q.options[q.fresh ?? q.def]) : formatParam(q, q.fresh ?? q.def));
</script>

{#snippet way(name: string, path: string[], none: string)}
  <dt>{name}</dt>
  <dd>
    {#if path.length}
      {#each path as w, i}{#if i}<span class="sep" aria-hidden="true">›</span>{/if}<span class="chip">{labelOf(w, tl)}</span>{/each}
    {:else}{none}{/if}
  </dd>
{/snippet}

<article bind:this={root}>
  <h1 tabindex="-1">{article.title}</h1>
  <p class="lead">{article.summary}</p>
  {#if meta.id === 'first-beat' || meta.id === 'guide'}<a class="begin" href={START_HASH}>{tl('Make it step by step')} →</a>{/if}

  <nav class="open" aria-label={tl('Open in Groove')}>
    <span>{tl('Open in Groove')}</span>
    {#each ARTICLE_SCREENS[meta.id as keyof typeof ARTICLE_SCREENS] as s (s)}<a href={screenHref(s)} onclick={(e) => openScreen(e, s)}>{tl(SCREENS[s])} →</a>{/each}
  </nav>

  <dl class="ways">
    {@render way(tl('Computer'), meta.where, tl('Only on a phone or tablet'))}
    {@render way(tl('Phone and tablet'), meta.phone, tl('Only on a computer'))}
  </dl>

  {#if heads.length > 2}
    <nav class="toc" aria-label={tl('On this page')}>
      <span>{tl('On this page')}</span>
      {#each heads as h (h.i)}<button type="button" onclick={() => jump(h.i)}>{h.text}</button>{/each}
    </nav>
  {/if}

  {#each article.blocks as b, i}
    {#if b.t === 'p'}<p><HelpText text={b.text} {go} /></p>
    {:else if b.t === 'h'}<h2 tabindex="-1" data-h={i}>{b.text}</h2>
    {:else if b.t === 'steps'}<ol>{#each b.items as s}<li><span><HelpText text={s} {go} /></span></li>{/each}</ol>
    {:else if b.t === 'list'}<ul>{#each b.items as s}<li><HelpText text={s} {go} /></li>{/each}</ul>
    {:else if b.t === 'table'}
      <dl class="rows">{#each b.rows as [k, v]}<div><dt><HelpText text={k} {go} /></dt><dd><HelpText text={v} {go} /></dd></div>{/each}</dl>
    {:else if b.t === 'tip'}<p class="tip"><b>{tl('Tip')}</b> <HelpText text={b.text} {go} /></p>
    {:else if b.t === 'fix'}
      <section class="fix" aria-label={tl('If something goes wrong')}>
        <h2 class="small">{tl('If something goes wrong')}</h2>
        {#each b.rows as [k, v]}<details><summary><HelpText text={k} {go} /></summary><p><HelpText text={v} {go} /></p></details>{/each}
      </section>
    {:else if b.t === 'set'}
      <dl class="rows">
        {#each optionsOf(b.of) as o (o.id)}
          <div><dt>{tl(o.label)}</dt><dd>{#if o.hint}<span class="hint">{tl(o.hint)}</span>{/if}<HelpText text={b.notes[o.id] ?? ''} {go} /></dd></div>
        {/each}
      </dl>
    {:else if b.t === 'device'}
      {@const def = defOf(b.kind)}
      <section class="device" aria-label={def.name}>
        <h3>{def.name}</h3>
        <p><HelpText text={b.lead} {go} /></p>
        <dl class="rows">
          {#each explained(def) as q (q.key)}
            <div>
              <dt>{tl(q.label)}<small>{range(q)}{#if !q.band}<br />{tl('at the start: {v}', { v: start(q) })}{/if}</small></dt>
              <dd><HelpText text={b.notes[q.key] ?? ''} {go} /></dd>
            </div>
          {/each}
        </dl>
      </section>
    {:else if b.t === 'art'}<HelpArt id={b.id} />{/if}
  {/each}
</article>

<style>
  article { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); max-width: 720px; font-size: var(--fs-title); line-height: 1.6; overflow-wrap: break-word; }
  h1, h2, h3, p, ol, ul, dl, dd { margin: 0; }
  h1:focus, h2:focus { outline: none; }
  h1 { font: 700 clamp(28px, 5cqi, 40px)/1.12 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
  h2 { margin-top: var(--s-6); font: 700 var(--fs-display)/1.25 var(--font); scroll-margin-top: 80px; }
  h3 { font: 700 var(--fs-value) var(--font); }
  h2.small { margin: 0 0 var(--s-2); font-size: var(--fs-title); }
  .lead { font-size: var(--fs-value); color: var(--text-2); }

  .begin { justify-self: start; display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--s-4); font-weight: 600; color: var(--on-text); background: var(--on); border-radius: 6px; text-decoration: none; }

  .open { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: var(--fs-body); }
  .open span { color: var(--text-2); margin-right: 4px; }
  .open a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--s-4); font-weight: 600; color: var(--text-1); background: var(--surface-3); border-radius: 6px; text-decoration: none; }
  .open a:hover { background: var(--on); color: var(--on-text); }

  .ways { display: grid; gap: 4px var(--s-4); padding: var(--s-4); background: var(--surface-1); border-radius: 8px; font-size: var(--fs-body); }
  .ways dt { color: var(--text-2); }
  .ways dd { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-bottom: var(--s-2); }
  .ways dd:last-child { margin-bottom: 0; }
  .chip { padding: 2px 8px; font-weight: 600; background: var(--surface-3); border-radius: 4px; }
  .sep { color: var(--text-2); }

  .toc { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: var(--fs-body); }
  .toc span { color: var(--text-2); margin-right: 4px; }
  .toc button { min-height: 32px; padding: 2px 10px; text-align: left; background: transparent; border-radius: 16px; color: var(--text-1); }
  .toc button:hover { background: var(--surface-2); }

  ol { padding: 0; list-style: none; counter-reset: s; display: grid; gap: var(--s-3); }
  ol li { counter-increment: s; display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: var(--s-3); }
  ol li::before { content: counter(s); display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--on); color: var(--on-text); font: 700 var(--fs-caption) var(--mono); }
  ul { padding-left: 20px; display: grid; gap: var(--s-2); }
  ul li::marker { color: var(--text-2); }

  .rows { border-top: 1px solid var(--divider); }
  .rows > div { display: grid; gap: 2px var(--s-4); padding: 10px 0; border-bottom: 1px solid var(--divider); }
  .rows dt { font-weight: 600; }
  .rows dt small { display: block; font-weight: 400; font-size: var(--fs-label); line-height: 1.45; color: var(--text-2); }
  .hint { display: block; }
  @container help (min-width: 560px) {
    .rows > div { grid-template-columns: minmax(0, 13em) minmax(0, 1fr); }
    .ways { grid-template-columns: auto minmax(0, 1fr); }
    .ways dd { margin: 0; }
  }

  .device { display: grid; gap: var(--s-2); padding: var(--s-4); background: var(--surface-1); border-radius: 8px; }
  .tip { padding: var(--s-3) var(--s-4); background: var(--surface-1); border-left: 3px solid var(--now); border-radius: 0 8px 8px 0; }
  .fix { margin-top: var(--s-4); }
  details { border-top: 1px solid var(--divider); }
  details:last-child { border-bottom: 1px solid var(--divider); }
  summary { padding: 10px 0; min-height: 24px; font-weight: 600; cursor: pointer; }
  summary:hover { color: var(--text-1); }
  details p { padding: 0 0 var(--s-3) 18px; }
</style>
