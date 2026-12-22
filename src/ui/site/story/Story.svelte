<script lang="ts">
  /**
   * The landing page's scroll story: the text and Groove's window stand still together, and scrolling only turns the
   * chapters. A chapter's scene then plays by itself, so whatever is on screen always has its own words beside it.
   * With reduced motion, or on a screen too low to hold both, every chapter has a still picture of its own.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../../i18n.svelte';
  import { features, story } from '../content';
  import { featureHash } from '../route';
  import { advance, chapterAt, REST, rushTo, storyProgress } from './progress';
  import StoryWindow from './StoryWindow.svelte';

  const chapters = $derived(story());
  const n = $derived(chapters.length);
  const all = $derived(features());
  const title = (id: string) => all.find((f) => f.id === id)?.title ?? id;

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 540px), (min-width: 640px) and (min-height: 320px) and (orientation: landscape)', true);
  const calm = $derived(reduced.current || !roomy.current || typeof IntersectionObserver === 'undefined');

  /** the scroll's place, in chapters */
  let at = $state(0);
  /** a chapter picked by hand: the ones scrolled past on the way there are not shown */
  let picked: number | null = $state(null);
  const cur = $derived(picked ?? chapterAt(at, n));
  /** the picture's own place */
  let p = $state(0);
  let seen = $state(false);

  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let win: HTMLElement | undefined = $state();

  const top = () => (pin ? parseFloat(getComputedStyle(pin).top) || 0 : 0);
  const room = () => (track && pin ? track.offsetHeight - pin.offsetHeight : 0);
  function read() {
    if (!track) return;
    at = storyProgress(track.getBoundingClientRect().top, room(), top(), n);
    if (picked === chapterAt(at, n)) picked = null;
  }
  $effect(() => {
    if (calm || !win) return;
    read();
    const free = () => (picked = null);
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.35 });
    io.observe(win);
    addEventListener('scroll', read, { passive: true });
    addEventListener('resize', read);
    addEventListener('wheel', free, { passive: true });
    addEventListener('touchmove', free, { passive: true });
    return () => {
      io.disconnect();
      removeEventListener('scroll', read);
      removeEventListener('resize', read);
      removeEventListener('wheel', free);
      removeEventListener('touchmove', free);
    };
  });

  $effect(() => {
    const to = cur;
    if (calm) return;
    // out of sight there is nothing to travel through: the story waits at its nearer end
    if (!seen) { p = to === 0 ? 0 : to + REST; return; }
    let now = untrack(() => p);
    const rush = rushTo(now, to);
    let last = performance.now();
    let raf = requestAnimationFrame(function frame(t) {
      now = advance(now, to, rush, Math.min(0.1, Math.max(0, t - last) / 1000));
      last = t;
      p = now;
      if (now !== to + REST) raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  });

  function go(i: number) {
    if (!track) return;
    if (i !== chapterAt(at, n)) picked = i;
    scrollTo({ top: scrollY + track.getBoundingClientRect().top - top() + ((i + 0.3) / n) * room(), behavior: 'smooth' });
  }
  const filled = (i: number) => (i < cur ? 1 : i > cur ? 0 : picked === null ? Math.min(1, at - i) : 0);
  // the light behind the window takes the colour of the chapter
  const LIGHT = [0, 4, 3, 1, 5, 0, 2, 4];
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

<section class="story" id="story" aria-labelledby="story-title">
  <h2 id="story-title">{tl('One beat, from an idea to a file')}</h2>
  {#if calm}
    <ol class="stills">
      {#each chapters as _, i}
        <li><div>{@render text(i)}</div><StoryWindow p={i + 0.66} /></li>
      {/each}
    </ol>
  {:else}
    <div class="track" style:--n={n} bind:this={track}>
      <div class="pin" bind:this={pin}>
        <nav class="steps" aria-label={tl('Chapters')}>
          {#each chapters as c, i}
            <button class:cur={i === cur} aria-current={i === cur ? 'step' : undefined} aria-label={c.title} onclick={() => go(i)}>
              <i><b style:transform="scaleX({filled(i).toFixed(3)})"></b></i>
              <span><small>{String(i + 1).padStart(2, '0')}</small> {c.kicker}</span>
            </button>
          {/each}
        </nav>
        <div class="stage">
          <ol class="texts">
            {#each chapters as _, i}
              <!-- a link reached with the keyboard brings its chapter -->
              <li class:cur={i === cur} class:past={i < cur} onfocusin={() => { if (i !== cur) go(i); }}>{@render text(i)}</li>
            {/each}
          </ol>
          <div class="fit">
            <div class="win" bind:this={win}>
              <div class="light" style:background-color="var(--track-{LIGHT[cur]})"></div>
              <StoryWindow {p} />
            </div>
          </div>
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .story { position: relative; padding-top: 32px; scroll-margin-top: 56px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  ol { list-style: none; margin: 0; padding: 0; }
  .n { margin: 0 0 var(--s-2); font: 600 12px var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--accent); }
  h3 { margin: 0; font: 700 clamp(22px, 2.5vw, 32px)/1.14 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  .t { margin: var(--s-3) 0 0; font-size: 16px; line-height: 1.55; color: var(--text-2); }
  .links { display: flex; flex-wrap: wrap; gap: 0 var(--s-6); margin: var(--s-3) 0 0; }
  .links a { padding: 6px 0; font: 600 14px var(--mono); color: var(--text-1); text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 5px; }
  .links a:hover { color: var(--accent); }

  /* the pinned screen, and 60% of a screen of scrolling for each chapter */
  .track { --bar: 65px; height: calc(100svh - var(--bar) + var(--n) * 60svh); }
  .pin { position: sticky; top: var(--bar); height: calc(100svh - var(--bar)); display: flex; flex-direction: column; justify-content: center; gap: var(--s-4); padding: var(--s-3) 0; box-sizing: border-box; }

  /* eight chapters, eight steps */
  .steps { flex: none; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 6px; }
  .steps button { display: grid; gap: var(--s-2); align-content: center; min-width: 0; min-height: 28px; padding: 0; text-align: left; background: none; border: 0; border-radius: 0; color: var(--text-2); }
  .steps i { display: block; height: 5px; border-radius: 2px; overflow: hidden; background: var(--surface-3); }
  .steps b { display: block; height: 100%; background: var(--accent); transform-origin: 0 50%; }
  .steps span { display: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 13px var(--mono); transition: color .2s ease; }
  .steps small { font-size: 11px; opacity: .7; }
  .steps .cur, .steps button:hover { color: var(--text-1); }
  .steps button:hover i { background: var(--text-3); }

  /* one column: the window takes the height the longest text leaves it */
  .stage { min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, calc((100vw - 2 * var(--pad)) / 1.5 + 40px)) auto; gap: var(--s-4); }
  .fit { grid-row: 1; container-type: size; display: grid; justify-content: center; align-content: end; }
  .win { position: relative; width: min(100cqw, 150cqh - 60px); }
  .light { position: absolute; inset: -14% -12%; z-index: -1; opacity: .2; pointer-events: none; mask: radial-gradient(closest-side, #000, transparent); -webkit-mask: radial-gradient(closest-side, #000, transparent); transition: background-color .8s ease; }

  /* every text stands in the same place, and changes as the blocks take off */
  .texts { grid-row: 2; display: grid; }
  .texts li { grid-area: 1 / 1; opacity: 0; transform: translateY(16px); pointer-events: none; transition: opacity .16s ease-in, transform .16s ease-in; }
  .texts .past { transform: translateY(-16px); }
  .texts .cur { opacity: 1; transform: none; pointer-events: auto; transition: opacity .35s ease-out .16s, transform .45s cubic-bezier(.2, .7, .3, 1) .16s; }

  .stills { display: grid; gap: 56px; padding-top: var(--s-6); }
  .stills li { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); align-items: center; }

  @media (max-width: 899px) and (max-height: 640px) { .t { font-size: 15px; line-height: 1.45; } .texts .links { display: none; } }

  /* side by side from a small laptop up, and on a phone turned sideways */
  @media (min-width: 900px), (orientation: landscape) and (max-height: 500px) {
    .stage { --w: min(760px, 62vw, (100svh - 230px) * 1.5); grid-template-columns: minmax(0, 1fr) var(--w); grid-template-rows: auto; gap: clamp(24px, 4vw, 56px); align-items: center; }
    .fit { grid-area: 1 / 2; container-type: normal; display: block; }
    .win { width: auto; }
    .texts { grid-area: 1 / 1; }
    .stills li { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 40px; }
  }
  @media (min-width: 900px) and (min-height: 501px) {
    .pin { gap: var(--s-8); }
    .steps { gap: var(--s-3); }
    .steps button { min-height: 44px; }
    .steps span { display: block; }
    .t { margin-top: var(--s-4); font-size: 17px; line-height: 1.6; }
    .links { margin-top: var(--s-4); }
    /* the steps already name the chapter */
    .texts .n { display: none; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .pin { gap: var(--s-2); padding: var(--s-1) 0; }
    .stage { --w: min(55vw, (100svh - 125px) * 1.5 - 60px); }
    h3 { font-size: 19px; } .t { font-size: 13px; line-height: 1.4; margin-top: var(--s-2); } .n { margin-bottom: var(--s-1); }
    .links { margin-top: var(--s-1); }
  }
</style>
