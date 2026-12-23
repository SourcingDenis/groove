<script lang="ts">
  /**
   * The landing page's scroll story: the text and Groove's window stand still together, and one scroll or swipe turns
   * one chapter. The page is then held where it is until the chapter's scene has played out; after that a hint asks for
   * the next gesture. The first screen above the story is one more stop: a gesture glides between the two. Past the last
   * chapter the page scrolls on as usual.
   * With reduced motion, or on a screen too low to hold both, every chapter has a still picture of its own.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../../i18n.svelte';
  import { features, story } from '../content';
  import { featureHash } from '../route';
  import { anchorOf, keyStep, nearest, SWIPE, WheelGesture } from './gesture';
  import { advance, REST, rushTo } from './progress';
  import StoryWindow from './StoryWindow.svelte';

  const chapters = $derived(story());
  const n = $derived(chapters.length);
  const all = $derived(features());
  const title = (id: string) => all.find((f) => f.id === id)?.title ?? id;

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 540px), (min-width: 640px) and (min-height: 320px) and (orientation: landscape)', true);
  const calm = $derived(reduced.current || !roomy.current || typeof IntersectionObserver === 'undefined');

  const touch = new MediaQuery('(pointer: coarse)');

  let cur = $state(0);
  /** the picture's own place */
  let p = $state(0);
  let seen = $state(false);
  /** the scene has played out: the next gesture counts */
  const ready = $derived(p === cur + REST);

  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let win: HTMLElement | undefined = $state();

  /** the page is held at the chapter's anchor */
  let held = false;
  /** on the way out over this end (-1 top, 1 bottom): not to be caught again before it is out */
  let exit = 0;
  /** the end the page was last seen beyond; null before that */
  let side: -1 | 1 | null = null;
  /** a wheel or a finger moves the page, not a key or the scrollbar */
  let pushed = false;
  /** Home or End was pressed: the page goes past the story without a stop */
  let passing = false;
  /** until when the page glides by itself between the first screen and the story */
  let gliding = 0;
  /** a chapter picked by hand while the story was not held yet */
  let aim: number | null = null;

  const room = () => (track && pin ? track.offsetHeight - pin.offsetHeight : 0);
  /** how far the page is into the track, in px */
  const place = () => (track && pin ? (parseFloat(getComputedStyle(pin).top) || 0) - track.getBoundingClientRect().top : -1);
  /** The window and the text are pinned, so moving the page inside the track cannot be seen. */
  function anchor() {
    const by = anchorOf(cur, n, room()) - place();
    if (Math.abs(by) > 1) scrollTo({ top: scrollY + by, behavior: 'instant' });
  }

  function onScroll() {
    const pos = place();
    const max = room();
    if (pos < 0 || pos > max) {
      // a busy browser scrolls without asking the handlers: a gesture that was not let out is brought back
      if (held && pushed && Math.max(-pos, pos - max) < innerHeight / 2) return anchor();
      side = pos < 0 ? -1 : 1;
      held = false;
      exit = 0;
      if (aim === null) cur = side < 0 ? 0 : n - 1;
      return;
    }
    if (passing) return;
    if (!held) {
      if (exit && (exit < 0 ? pos : max - pos) < 12) return;
      held = true;
      exit = 0;
      cur = aim ?? (side === null ? nearest(pos, n, max) : side < 0 ? 0 : n - 1);
      aim = null;
    }
    // whatever still moves the page (the tail of a fling, a dragged scrollbar) does not turn chapters
    anchor();
  }

  const leaves = (dir: number) => ready && (dir < 0 ? cur === 0 : cur === n - 1);
  function release(dir: number) {
    held = false;
    exit = dir;
  }
  function turn(dir: number) {
    if (!ready) return;
    if (dir < 0 && cur === 0) return glide(-1);
    cur = Math.min(n - 1, Math.max(0, cur + dir));
    anchor();
  }

  /** above the story: only the first screen is there */
  const above = () => !held && place() < 0;
  const busy = () => performance.now() < gliding;
  function glide(dir: number) {
    if (busy()) return;
    if (dir > 0) go(0);
    else {
      release(-1);
      scrollTo({ top: 0, behavior: 'smooth' });
    }
    gliding = performance.now() + 900;
  }

  $effect(() => {
    if (calm || !win) return;
    untrack(onScroll);
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.35 });
    io.observe(win);

    const wheel = new WheelGesture();
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      aim = null;
      passing = false;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      const dir = wheel.push(d, e.timeStamp, busy() || (held ? !ready : !above()));
      if (busy() || above()) {
        if (e.cancelable) e.preventDefault();
        if (dir) glide(dir);
        return;
      }
      if (!held) {
        if (exit && d * exit < 0) exit = 0;
        return;
      }
      if (dir > 0 && leaves(dir)) return release(dir);
      pushed = true;
      if (e.cancelable) e.preventDefault();
      if (dir) turn(dir);
    };

    let y0 = 0;
    let spent = true;
    const onStart = (e: TouchEvent) => {
      aim = null;
      passing = false;
      y0 = e.touches[0].clientY;
      // a finger that brings the story in does not turn it as well
      spent = !(held || above()) || busy() || e.touches.length > 1;
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length > 1) return;
      if (busy() || (!spent && above())) {
        if (e.cancelable) e.preventDefault();
        const up = y0 - e.touches[0].clientY;
        if (spent || Math.abs(up) < SWIPE) return;
        spent = true;
        return glide(Math.sign(up));
      }
      if (!held) return;
      const d = y0 - e.touches[0].clientY;
      // the browser takes the whole touch or none of it, so the way out is decided on the first move
      if (!spent && d > 0 && leaves(1)) return release(Math.sign(d));
      pushed = true;
      if (e.cancelable) e.preventDefault();
      if (spent || Math.abs(d) < SWIPE) return;
      spent = true;
      turn(Math.sign(d));
    };

    const onMouse = () => (pushed = false);
    const onKey = (e: KeyboardEvent) => {
      pushed = false;
      if (e.key === 'Home' || e.key === 'End') {
        passing = true;
        held = false;
        aim = null;
        return;
      }
      const dir = keyStep(e.key, e.shiftKey);
      if (dir) passing = false;
      if (!(held || above()) || !dir || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && (e.target as Element).closest?.('a, button')) return;
      if (dir > 0 && held && !e.repeat && leaves(dir)) return release(dir);
      e.preventDefault();
      if (!e.repeat) held ? turn(dir) : glide(dir);
    };

    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    addEventListener('wheel', onWheel, { passive: false });
    addEventListener('touchstart', onStart, { passive: true });
    addEventListener('touchmove', onMove, { passive: false });
    addEventListener('keydown', onKey);
    addEventListener('mousedown', onMouse);
    return () => {
      io.disconnect();
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      removeEventListener('wheel', onWheel);
      removeEventListener('touchstart', onStart);
      removeEventListener('touchmove', onMove);
      removeEventListener('keydown', onKey);
      removeEventListener('mousedown', onMouse);
    };
  });

  $effect(() => {
    const to = cur;
    if (calm) return;
    // out of sight there is nothing to travel through: the story waits at its nearer end, or where it was sent
    if (!seen) { p = to === 0 || aim !== null ? to : to + REST; return; }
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

  /** a chapter picked by hand does not wait for the scene */
  function go(i: number) {
    cur = i;
    passing = false;
    if (held) return anchor();
    aim = i;
    exit = 0;
    scrollTo({ top: scrollY + anchorOf(i, n, room()) - place(), behavior: 'smooth' });
  }
  function next() {
    if (!ready) return;
    if (cur < n - 1) return go(cur + 1);
    release(1);
    scrollTo({ top: scrollY + room() - place() + (pin?.offsetHeight ?? 0), behavior: 'smooth' });
  }
  /** a step fills up as its scene plays */
  const filled = (i: number) => (i < cur ? 1 : i > cur ? 0 : Math.min(1, Math.max(0, (p - i) / REST)));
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

<section class="story" class:calm id="story" aria-labelledby="story-title">
  <h2 id="story-title" class:sr={!calm}>{tl('One beat, from an idea to a file')}</h2>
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
        <button class="next" class:on={ready} aria-disabled={!ready} onclick={next}>
          {cur === n - 1 ? tl('Further down the page') : touch.current ? tl('Swipe up') : tl('Scroll on')}
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={touch.current ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} /></svg>
        </button>
      </div>
    </div>
  {/if}
</section>

<style>
  .story { position: relative; }
  .story.calm { padding-top: 32px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  ol { list-style: none; margin: 0; padding: 0; }
  .n { margin: 0 0 var(--s-2); font: 600 12px var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--accent); }
  h3 { margin: 0; font: 700 clamp(22px, 2.5vw, 32px)/1.14 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  .t { margin: var(--s-3) 0 0; font-size: 16px; line-height: 1.55; color: var(--text-2); }
  .links { display: flex; flex-wrap: wrap; gap: 0 var(--s-6); margin: var(--s-3) 0 0; }
  .links a { padding: 6px 0; font: 600 14px var(--mono); color: var(--text-1); text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 5px; }
  .links a:hover { color: var(--accent); }

  /* the pinned screen, and below it enough track to catch any fling before it runs past the story */
  /* --bar: the room the site's glass bar takes at the bottom */
  .track { --bar: calc(60px + max(12px, env(safe-area-inset-bottom))); height: calc(100svh + var(--n) * 60svh); }
  .pin { position: sticky; top: 0; height: 100svh; display: flex; flex-direction: column; justify-content: center; gap: var(--s-4); padding: var(--s-3) 0 var(--bar); box-sizing: border-box; }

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

  /* its place is kept while the scene plays, so nothing moves when it comes */
  .next { flex: none; align-self: center; display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: 40px; padding: 0 var(--s-4); font: 600 13px var(--mono); color: var(--text-1); background: none; border: 0; opacity: 0; pointer-events: none; transition: opacity .15s ease; }
  .next.on { opacity: 1; pointer-events: auto; transition: opacity .4s ease; }
  .next svg { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .next.on svg { animation: nudge 1.4s ease-in-out infinite; }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }

  .stills { display: grid; gap: 56px; padding-top: var(--s-6); }
  .stills li { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); align-items: center; }

  @media (max-width: 899px) and (max-height: 720px) {
    .pin { gap: var(--s-2); }
    h3 { font-size: 20px; }
    .t { margin-top: var(--s-2); font-size: 15px; line-height: 1.45; }
    .texts .links { display: none; }
  }

  /* side by side from a small laptop up, and on a phone turned sideways */
  @media (min-width: 900px), (orientation: landscape) and (max-height: 500px) {
    .stage { --w: min(760px, 62vw, (100svh - 270px) * 1.5); grid-template-columns: minmax(0, 1fr) var(--w); grid-template-rows: auto; gap: clamp(24px, 4vw, 56px); align-items: center; }
    .fit { grid-area: 1 / 2; container-type: normal; display: block; }
    .win { width: auto; }
    .texts { grid-area: 1 / 1; }
    .stills li { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 40px; }
  }
  @media (min-width: 900px) and (min-height: 501px) {
    .pin { gap: var(--s-6); }
    .steps { gap: var(--s-3); }
    .steps button { min-height: 44px; }
    .steps span { display: block; }
    .t { margin-top: var(--s-4); font-size: 17px; line-height: 1.6; }
    .links { margin-top: var(--s-4); }
    /* the steps already name the chapter */
    .texts .n { display: none; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .pin { gap: var(--s-2); padding-top: var(--s-2); }
    .next { align-self: flex-start; padding-left: 0; }
    .stage { --w: min(55vw, (100svh - 125px) * 1.5 - 60px); }
    h3 { font-size: 19px; } .t { font-size: 13px; line-height: 1.4; margin-top: var(--s-2); } .n { margin-bottom: var(--s-1); }
    .links { margin-top: var(--s-1); }
  }
</style>
