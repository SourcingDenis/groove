<script lang="ts">
  /** The library of beats (`/b/`) and the page of one (`/b/<slug>/`). A chunk of its own, with the catalogue in it. */
  import { onMount } from 'svelte';
  import { i18n, tl } from '../../i18n.svelte';
  import { GENRE_IDS, GENRE_NAMES, lanes, rootName, stepsOf, type Beat, type GenreId } from '../../beats/beat';
  import { BEATS, beatBy } from '../../beats/catalogue';
  import { SCALES } from '../../notes';
  import BeatCover from './BeatCover.svelte';
  import { leaveBeats, sound, stopBeat, toggleBeat } from './beatsound.svelte';
  import { beatHref, BEATS_HREF, TAKE_HASH } from './route';
  import SiteBar from './SiteBar.svelte';

  let { slug }: { slug: string | null } = $props();
  const beat = $derived(slug ? beatBy(slug) : undefined);
  let genre = $state<GenreId | null>(null);
  const shown = $derived(genre ? BEATS.filter((b) => b.genre === genre) : BEATS);
  const more = $derived(beat ? BEATS.filter((b) => b.genre === beat.genre && b.slug !== beat.slug) : []);
  const rows = $derived(beat ? lanes(beat) : []);
  const bars = $derived(beat ? Array.from({ length: stepsOf(beat) / 16 }, (_, i) => i) : []);

  /** What makes the genre, in two lines. */
  const about = $derived<Record<GenreId, string>>({
    house: tl('The kick on every beat, the clap on two and four, and an open hat between the kicks. A little swing does the rest.'),
    techno: tl('A straight kick and small changes round it. The bass sits between the kicks, so nothing gets in their way.'),
    garage: tl('Two-step leaves out the kick on the second and fourth beat. Heavy swing and ghost notes fill the hole.'),
    breaks: tl('A drummer’s bar: two kicks close together, a late one, and quiet snares between the loud ones.'),
    dnb: tl('A breakbeat at double speed: the kick on one, a late second kick, the snare on two and four. The bass moves at half the pace.'),
    boombap: tl('Kick and snare up front, a lot of swing, and a snare a hair late. That lateness is the groove.'),
    trap: tl('Half time: one snare in the middle of the bar. The hats run fast and break into rolls.'),
    drill: tl('Hats in threes over a four-beat bar, and a snare that comes late in every second one.'),
    lofi: tl('Slow and swung, with a snare behind the beat and soft hats. Mistakes are welcome.'),
    dembow: tl('The kick keeps four, the snare plays three-three-two over it. Those two rows are the whole style.'),
    amapiano: tl('A soft kick, a shaker on every step, and a bass that plays like a drum around the beat, seldom on it.'),
    electro: tl('A broken kick, a hard snare on two and four, and straight sixteenths on the hats: a machine and proud of it.'),
  });

  const scale = (b: Beat) => tl(SCALES[b.key.scale].label).toLocaleLowerCase(i18n.lang);

  let said = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function share(b: Beat) {
    const url = new URL(beatHref(b.slug), document.baseURI).href;
    if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: `${b.name} · Groove`, url }).catch(() => {});
      return;
    }
    try { await navigator.clipboard.writeText(url); said = tl('Link copied'); } catch { said = url; }
    clearTimeout(timer);
    timer = setTimeout(() => (said = ''), 4000);
  }

  $effect(() => {
    document.title = beat ? `${beat.name}: ${GENRE_NAMES[beat.genre]}, ${beat.bpm} BPM · Groove` : `${tl('Beats to play and change')} · Groove`;
  });
  // another page of the library, another beat
  $effect(() => { void slug; return stopBeat; });
  onMount(() => () => { clearTimeout(timer); leaveBeats(); });
</script>

<svelte:document onvisibilitychange={() => { if (document.visibilityState === 'hidden') stopBeat(); }} />

{#snippet play(b: Beat, big: boolean)}
  {@const on = sound.slug === b.slug}
  <button class="play" class:big class:on onclick={() => void toggleBeat(b)} aria-pressed={on} aria-label={big ? undefined : tl('Play {name}', { name: b.name })}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={on ? 'M6 6h12v12H6z' : 'M8 5.5v13l10.5-6.5z'} /></svg>
    {#if big}<span>{on ? tl('Stop') : tl('Play')}</span>{/if}
  </button>
{/snippet}

{#snippet card(b: Beat)}
  <li class="tile" class:on={sound.slug === b.slug}>
    <a href={beatHref(b.slug)} aria-label={b.name}><BeatCover beat={b} head={sound.slug === b.slug ? sound.head : -1} /></a>
    <div class="line">
      {@render play(b, false)}
      <p><a href={beatHref(b.slug)}>{b.name}</a><small>{GENRE_NAMES[b.genre]} · {b.bpm} BPM</small></p>
    </div>
  </li>
{/snippet}

<SiteBar />

<main class="page">
  {#if beat}
    <nav class="crumbs" aria-label={tl('Breadcrumbs')}><a href={BEATS_HREF}>← {tl('All beats')}</a></nav>
    <div class="art"><BeatCover {beat} head={sound.slug === beat.slug ? sound.head : -1} /></div>
    <div class="top">
      <div>
        <h1>{beat.name}</h1>
        <p class="facts">{GENRE_NAMES[beat.genre]} · {beat.bpm} BPM · {rootName(beat.key)} {scale(beat)}{beat.swing ? ` · ${tl('swing {n}%', { n: Math.round(beat.swing * 100) })}` : ''}</p>
      </div>
      <div class="acts">
        {@render play(beat, true)}
        <a class="btn big primary" href={TAKE_HASH + beat.slug}>{tl('Open in Groove')} →</a>
        <button class="btn big" onclick={() => void share(beat)}>{tl('Share')}</button>
      </div>
      <p class="said" role="status">{sound.failed ? tl('The sound did not load. Check the connection and press Play again.') : said}</p>
    </div>

    <section aria-labelledby="steps">
      <h2 id="steps">{tl('Every step')}</h2>
      <p class="about">{about[beat.genre]}</p>
      <div class="bars">
        {#each bars as bar (bar)}
          <div class="bar" role="img" aria-label={tl('Bar {n}', { n: bar + 1 }) + '. ' + rows.map((l) => `${tl(l.label)}: ${l.hits.filter((h) => h.step >> 4 === bar).map((h) => (h.step % 16) + 1).join(', ') || '–'}`).join('. ')}>
            {#each rows as l (l.id)}
              <span class="name">{tl(l.label)}</span>
              <span class="row" style="--c:var(--track-{l.c})">
                {#each { length: 16 } as _, s (s)}
                  {@const h = l.hits.find((x) => x.step === bar * 16 + s)}
                  <i class:beat={s % 4 === 0} class:hit={h} class:now={sound.slug === beat.slug && sound.head === bar * 16 + s} style:--v={h ? 0.35 + h.vel * 0.65 : null}>{h && h.ratchet > 1 ? h.ratchet : ''}</i>
                {/each}
              </span>
            {/each}
          </div>
        {/each}
      </div>
      <p class="fine">{tl('Brighter is louder. A number is a roll: so many hits in one step.')}</p>
    </section>

    <section aria-labelledby="more">
      <h2 id="more">{tl('More in this style')}</h2>
      <ul class="cards">{#each more as b (b.slug)}{@render card(b)}{/each}</ul>
    </section>
  {:else}
    <header>
      <h1>{tl('Beats to play and change')}</h1>
      <p class="lead">{tl('Press Play, look at the steps, and open the one you like in Groove. It becomes your project: change anything in it.')}</p>
    </header>
    <div class="genres" role="group" aria-label={tl('Style')}>
      <button aria-pressed={!genre} class:sel={!genre} onclick={() => (genre = null)}>{tl('All')}</button>
      {#each GENRE_IDS as g (g)}<button aria-pressed={genre === g} class:sel={genre === g} onclick={() => (genre = g)}>{GENRE_NAMES[g]}</button>{/each}
    </div>
    {#if genre}<p class="about">{about[genre]}</p>{/if}
    {#if sound.failed}<p class="said" role="alert">{tl('The sound did not load. Check the connection and press Play again.')}</p>{/if}
    <ul class="cards">{#each shown as b (b.slug)}{@render card(b)}{/each}</ul>
  {/if}
</main>

<style>
  .page { max-width: 1080px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { padding: var(--s-4) 0; font: var(--fs-label) var(--font); }
  /* a finger needs more than the line of text */
  .crumbs a { padding: 14px 0; margin: -14px 0; color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { text-decoration: underline; text-underline-offset: 4px; }
  header { padding: 56px 0 var(--s-6); }
  h1 { margin: 0; font: 700 clamp(30px, 5vw, 52px)/1.05 var(--font); letter-spacing: -0.03em; }
  h2 { margin: 0 0 var(--s-3); font: 700 clamp(20px, 2.6vw, 26px)/1.15 var(--font); letter-spacing: -0.02em; }
  .lead { margin: var(--s-4) 0 0; max-width: 620px; font-size: var(--fs-value); line-height: 1.6; color: var(--text-2); }
  .about { margin: 0 0 var(--s-6); max-width: 620px; font-size: var(--fs-title); line-height: 1.6; color: var(--text-2); }
  .fine { margin: var(--s-4) 0 0; font-size: var(--fs-body); color: var(--text-2); }
  section { padding-top: 56px; }

  .art { margin: 0 calc(-1 * var(--pad)); }
  .top { display: grid; gap: var(--s-6); padding-top: var(--s-6); }
  .facts { margin: var(--s-3) 0 0; font: var(--fs-title) var(--mono); color: var(--text-2); }
  .acts { display: flex; flex-wrap: wrap; gap: var(--s-3); }
  .said { margin: 0; min-height: 20px; font-size: var(--fs-body); color: var(--text-2); overflow-wrap: anywhere; }

  .play { display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); flex: none; width: 44px; height: 44px; padding: 0; border-radius: 50%; background: var(--surface-2); color: var(--text-1); }
  .play svg { fill: currentColor; }
  .play.big { width: auto; height: 52px; min-width: 124px; padding: 0 var(--s-6) 0 var(--s-4); border-radius: var(--r-panel); font: 600 var(--fs-title) var(--font); }

  .genres { display: flex; flex-wrap: wrap; gap: var(--s-2); margin-bottom: var(--s-6); }
  .genres button { min-height: 40px; padding: 0 var(--s-3); font: 600 var(--fs-body) var(--font); }

  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); gap: 32px var(--s-6); margin: 0; padding: 0; list-style: none; }
  .tile > a { display: block; outline-offset: 3px; }
  .line { display: flex; align-items: center; gap: var(--s-3); padding-top: var(--s-3); }
  .line p { margin: 0; min-width: 0; }
  .line a { display: block; font: 700 var(--fs-title)/1.3 var(--font); color: var(--text-1); text-decoration: none; }
  .line a:hover { text-decoration: underline; text-underline-offset: 4px; }
  .line small { display: block; margin-top: 2px; font-size: var(--fs-body); color: var(--text-2); }

  .bars { display: grid; gap: var(--s-6); }
  .bar { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px var(--s-3); align-items: center; }
  .name { font: var(--fs-label) var(--font); color: var(--text-2); }
  .row { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px; }
  .row i { display: grid; place-items: center; height: 30px; border-radius: 3px; background: var(--surface-1); font: 700 var(--fs-caption) var(--mono); color: var(--on-track); }
  .row i.beat { background: var(--surface-3); }
  .row i.hit { background: color-mix(in srgb, var(--c) calc(var(--v) * 100%), var(--surface-1)); }
  .row i.now { box-shadow: 0 0 0 2px var(--text-1); }

  @media (min-width: 700px) {
    /* Play stays on the first screen of a laptop */
    .art { margin: 0; max-width: max(420px, 95vh); }
    .top { grid-template-columns: 1fr auto; align-items: end; }
    .said { grid-column: 1 / -1; }
  }
  @media (max-width: 480px) { .acts .btn, .play.big { padding: 0 var(--s-4); } .play.big { min-width: 0; } .row { gap: 2px; } .row i { height: 26px; } .name { font-size: var(--fs-caption); } .bar { column-gap: var(--s-2); } }
</style>
