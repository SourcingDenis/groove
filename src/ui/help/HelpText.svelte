<script lang="ts">
  /** A text of an article: controls as the interface names them, bold words, links to other articles. */
  import { tl } from '../../i18n.svelte';
  import { screenOf } from '../../help/screens';
  import { inline, labelOf } from '../../help/text';
  import { helpHash } from '../site/route';
  import { screenHref } from './screenHref';
  import { openScreen } from './state.svelte';

  interface Props { text: string; go: (e: MouseEvent, id: string) => void }
  let { text, go }: Props = $props();
</script>

{#each inline(text) as x}{#if x.k === 'label'}{@const to = screenOf(x.s)}{#if to}<a class="ui" href={screenHref(to)} onclick={(e) => openScreen(e, to)}>{labelOf(x.s, tl)} ↗</a>{:else}<span class="ui">{labelOf(x.s, tl)}</span>{/if}{:else if x.k === 'b'}<b>{x.s}</b>{:else if x.k === 'link'}<a href={helpHash(x.to)} onclick={(e) => go(e, x.to)}>{x.s}</a>{:else}{x.s}{/if}{/each}

<style>
  .ui { padding: 1px 6px; font-weight: 600; background: var(--surface-3); border-radius: 4px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  a { color: var(--text-1); text-underline-offset: 3px; }
  a.ui { text-decoration: none; }
  a.ui:hover { background: var(--on); color: var(--on-text); }
</style>
