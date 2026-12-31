<script lang="ts">
  /** On the projects screen: what became of the beats one shared. Nothing at all until there is something to tell. */
  import { tl } from '../i18n.svelte';
  import { account } from '../connect/account.svelte';
  import { myShared, seenRemixes, seeRemixes, sharedUrl, type MyShared, type Remix } from '../connect/shared.svelte';

  let beats = $state<MyShared[]>([]);
  let remixes = $state<Remix[]>([]);
  let fresh = $state<string[]>([]);
  const heard = $derived(beats.filter((b) => b.plays || b.takes));

  $effect(() => {
    const who = account.email;
    beats = [];
    remixes = [];
    if (!who) return;
    void myShared().then((r) => {
      if (!r || who !== account.email) return;
      ({ beats, remixes } = r);
      const seen = seenRemixes();
      fresh = r.remixes.map((x) => x.id).filter((id) => !seen.includes(id));
      // new once: next time they are in the list like the others
      seeRemixes(r.remixes.map((x) => x.id));
    }).catch(() => {}); // the projects are what this screen is for
  });
</script>

{#if heard.length || remixes.length}
  <section aria-labelledby="shared-news">
    <h2 id="shared-news">{tl('Your beats out there')}</h2>
    {#if remixes.length}
      <ul>
        {#each remixes as r (r.id)}
          <li>
            <span class="what">{#if fresh.includes(r.id)}<b class="new">{tl('New')}</b>{/if}<span>{r.author ? tl('“{name}” by {author}', { name: r.name, author: r.author }) : `“${r.name}”`}</span><small>{tl('a remix of “{name}”', { name: r.of_name })}</small></span>
            <a href={sharedUrl(r.id)}>{tl('Listen')}</a>
          </li>
        {/each}
      </ul>
    {/if}
    {#if heard.length}
      <ul>
        {#each heard as b (b.id)}
          <li><span class="what"><span>{b.name}</span><small>{tl('Plays: {plays} · Taken for a remix: {takes}', { plays: b.plays, takes: b.takes })}</small></span></li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  section { display: flex; flex-direction: column; gap: 6px; }
  h2 { margin: 0; font-size: var(--fs-value); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow: auto; }
  li { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: var(--surface-1); border-radius: var(--r-panel); }
  .what { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
  .new { align-self: flex-start; padding: 1px 6px; font-size: var(--fs-caption); background: var(--on); color: var(--on-text); border-radius: var(--r-ctl); }
  small { color: var(--text-2); font-size: var(--fs-label); }
  a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; color: var(--text-1); }
</style>
