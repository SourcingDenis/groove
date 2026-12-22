<script lang="ts">
  /**
   * The landing page's scroll story: Groove's window stays put while the chapters scroll past it and one beat grows into a
   * song. The chapters are plain text in the page's flow, so nothing takes the scroll over. With reduced motion there is
   * no travelling: every chapter has a still picture of its own.
   */
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../../i18n.svelte';
  import { features, story } from '../content';
  import { featureHash } from '../route';
  import { chapterAt, scrub } from './progress';
  import StoryWindow from './StoryWindow.svelte';

  const chapters = $derived(story());
  const all = $derived(features());
  const title = (id: string) => all.find((f) => f.id === id)?.title ?? id;

  const calmQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let calm = $state(!calmQuery || calmQuery.matches || typeof IntersectionObserver === 'undefined');
  $effect(() => {
    const on = () => (calm = !!calmQuery?.matches);
    calmQuery?.addEventListener('change', on);
    return () => calmQuery?.removeEventListener('change', on);
  });

  // the window stands beside the text (the same query as in the styles below)
  const side = new MediaQuery('(min-width: 900px), (orientation: landscape) and (max-height: 500px)');

  let p = $state(0);
  const cur = $derived(chapterAt(p, chapters.length));
  let pin: HTMLElement | undefined = $state();
  let list: HTMLElement | undefined = $state();

  /** Where the eyes are: the middle of the space the text has, which on a phone is under the window. */
  function line(): number {
    const vh = document.documentElement.clientHeight;
    if (!pin || side.current) return vh / 2 + 32;
    const top = parseFloat(getComputedStyle(pin).top) || 0;
    return (top + pin.offsetHeight + vh) / 2;
  }
  function go(i: number) {
    if (!list) return;
    const r = list.getBoundingClientRect();
    scrollTo({ top: scrollY + r.top + ((i + 0.5) / chapters.length) * r.height - line(), behavior: 'smooth' });
  }

  // far layer: lights that lag behind the page, [chapter where it is at home, px per chapter]
  const FAR = [[0, 90], [3, 110], [6, 100]];
  // near layer: loose notes that pass by faster than the page, [chapter, side %, colour, width, speed]
  const LOOSE: [number, number, number, number, number][] = [
    [0.7, 97, 0, 46, 190], [1.5, -5, 1, 30, 130], [2.3, 95, 3, 62, 240], [3.4, -4, 5, 40, 160],
    [4.2, 98, 2, 34, 210], [5.3, -6, 4, 54, 150], [6.2, 96, 1, 40, 230], [7.1, -4, 0, 34, 170],
  ];
</script>

{#snippet text(i: number)}
  {@const c = chapters[i]}
  <p class="n">{String(i + 1).padStart(2, '0')} · {c.kicker}</p>
  <h3>{c.title}</h3>
  <p class="t">{c.text}</p>
  <p class="links">
    {#each c.links as id}<a href={featureHash(id)}>{title(id)} <span aria-hidden="true">→</span></a>{/each}
  </p>
{/snippet}

<section class="story" class:calm id="story" aria-labelledby="story-title">
  <h2 id="story-title">{tl('One beat, from an idea to a file')}</h2>
  {#if calm}
    <ol class="stills">
      {#each chapters as _, i}
        <li><div>{@render text(i)}</div><StoryWindow p={i + 0.66} /></li>
      {/each}
    </ol>
  {:else}
    <!-- moved one by one: a variable on the section would restyle everything inside it on every frame -->
    <div class="far" aria-hidden="true">
      {#each FAR as [from, v]}<i style:transform="translateY({((p - from) * v).toFixed(1)}px)"></i>{/each}
    </div>
    <div class="cols">
      <div class="pin" bind:this={pin}>
        <div class="tilt" style:transform={side.current ? `rotateY(${(p * 0.9 - 4).toFixed(2)}deg) rotateX(${(3 - p * 0.7).toFixed(2)}deg)` : undefined}><StoryWindow {p} /></div>
        <nav class="dots" aria-label={tl('Chapters')}>
          {#each chapters as c, i}
            <button class:cur={i === cur} aria-current={i === cur ? 'step' : undefined} aria-label={c.title} title={c.title} onclick={() => go(i)}><i style:--f={Math.min(1, Math.max(0, p - i))}></i></button>
          {/each}
        </nav>
      </div>
      <ol class="chapters" bind:this={list} use:scrub={{ n: chapters.length, line, onProgress: (v) => (p = v) }}>
        {#each chapters as _, i}
          <li class:cur={i === cur}><div>{@render text(i)}</div></li>
        {/each}
      </ol>
    </div>
    <div class="near" aria-hidden="true">
      {#each LOOSE as [at, x, c, w, v]}
        <i style="top:{(at / 8) * 100}%; left:{x}%; width:{w}px; background:var(--track-{c}); transform:translate(-50%, {((at - p) * v).toFixed(1)}px) rotate({((at - p) * 9).toFixed(1)}deg)"></i>
      {/each}
    </div>
  {/if}
</section>

<style>
  .story { position: relative; padding-top: 40px; scroll-margin-top: 56px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  ol { list-style: none; margin: 0; padding: 0; }
  .n { margin: 0 0 var(--s-3); font: 600 12px var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--accent); }
  h3 { margin: 0; font: 700 clamp(22px, 2.6vw, 34px)/1.12 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  .t { margin: var(--s-4) 0 0; font-size: 17px; line-height: 1.6; color: var(--text-2); }
  .links { display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-6); margin: var(--s-4) 0 0; }
  .links a { padding: 6px 0; font: 600 14px var(--mono); color: var(--text-1); text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 5px; }
  .links a:hover { color: var(--accent); }

  /* one column: the window sticks under the site's bar and the text passes beneath it */
  .pin { position: sticky; top: 64px; z-index: 2; padding: var(--s-3) 0 var(--s-2); margin: 0 calc(-1 * var(--pad)); padding-inline: var(--pad); background: linear-gradient(var(--surface-0) 92%, transparent); }
  .tilt { max-width: calc((46svh - 34px) * 1.5); margin: 0 auto; }
  .chapters li { display: flex; align-items: center; min-height: 78svh; }
  .chapters li > div { transition: opacity .35s ease; }
  .chapters li:not(.cur):not(:focus-within) > div { opacity: .45; }

  .dots { display: flex; justify-content: center; gap: 4px; margin-top: var(--s-2); }
  .dots button { display: grid; align-items: center; min-width: 0; min-height: 24px; width: 32px; padding: 0 2px; background: none; border: 0; }
  .dots i { display: block; height: 4px; border-radius: 2px; background: linear-gradient(var(--accent), var(--accent)) no-repeat 0 / calc(var(--f) * 100%) 100%, var(--surface-3); transition: transform .2s ease; }
  .dots .cur i, .dots button:hover i { transform: scaleY(1.6); }

  /* far lights drift slower than the page, near notes faster */
  .far { position: absolute; inset: 0 calc(50% - 50vw); z-index: -1; overflow: clip; pointer-events: none; }
  .far i { position: absolute; width: min(760px, 90vw); aspect-ratio: 1; border-radius: 50%; will-change: transform; }
  .far i:nth-child(1) { top: 8%; left: -8%; background: radial-gradient(closest-side, color-mix(in srgb, var(--track-0) 15%, transparent), transparent); }
  .far i:nth-child(2) { top: 38%; right: -10%; background: radial-gradient(closest-side, color-mix(in srgb, var(--track-3) 15%, transparent), transparent); }
  .far i:nth-child(3) { top: 68%; left: 0; background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 13%, transparent), transparent); }
  .near { position: absolute; inset: 0 calc(var(--pad) * -.5); pointer-events: none; display: none; }
  .near i { position: absolute; height: 16px; border-radius: 4px; opacity: .75; }

  .stills { display: grid; gap: 56px; padding-top: var(--s-6); }
  .stills li { display: grid; gap: var(--s-4); align-items: center; }

  /* side by side from a small laptop up, and on a phone turned sideways */
  @media (min-width: 900px), (orientation: landscape) and (max-height: 500px) {
    .cols { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: clamp(24px, 4vw, 56px); }
    .pin { grid-area: 1 / 2; align-self: start; top: 64px; height: calc(100svh - 64px); margin: 0; padding: 0; background: none; display: flex; flex-direction: column; justify-content: center; perspective: 1400px; }
    .tilt { width: 100%; max-width: calc((100svh - 160px) * 1.55); will-change: transform; }
    .chapters { grid-area: 1 / 1; }
    .chapters li { min-height: 100svh; }
    .dots { margin-top: var(--s-4); }
    .stills li { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 40px; }
  }
  /* only where there is a margin for them: never over the text */
  @media (min-width: 1360px) { .near { display: block; } }
  @media (orientation: landscape) and (max-height: 500px) {
    h3 { font-size: 20px; } .t { font-size: 14px; line-height: 1.45; margin-top: var(--s-2); } .n { margin-bottom: var(--s-1); }
    .links { margin-top: var(--s-2); } .dots { margin-top: 0; }
    .tilt { max-width: calc((100svh - 130px) * 1.4); }
  }
</style>
