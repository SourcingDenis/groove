<script lang="ts">
  /**
   * The start page's first picture: the story's window going through all its chapters by itself, round and round.
   * It stands still while it is off the screen, and with reduced motion it is one picture of a finished song.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { CHAPTERS } from './place';
  import { advance, REST, rushTo } from './progress';
  import StoryWindow from './StoryWindow.svelte';

  /** seconds a finished scene stays, and the picture takes to go dark before the first one starts again */
  const HOLD = 1.2;
  const DARK = 0.35;
  const STILL = 4.66;

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const calm = $derived(reduced.current || typeof IntersectionObserver === 'undefined');
  let p = $state(0);
  let dim = $state(false);
  let seen = $state(false);
  let box: HTMLElement | undefined = $state();

  $effect(() => {
    if (calm || !box) return;
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.2 });
    io.observe(box);
    return () => io.disconnect();
  });
  $effect(() => {
    if (calm || !seen) return;
    let now = untrack(() => p);
    let chapter = Math.floor(now);
    let rush = rushTo(now, chapter);
    let held = 0;
    let last = performance.now();
    let raf = requestAnimationFrame(function frame(t) {
      const dt = Math.min(0.1, Math.max(0, t - last) / 1000);
      last = t;
      raf = requestAnimationFrame(frame);
      if (now !== chapter + REST) {
        now = advance(now, chapter, rush, dt);
        p = now;
        return;
      }
      held += dt;
      const end = chapter === CHAPTERS.length - 1;
      dim = end && held >= HOLD;
      if (held < HOLD + (end ? DARK : 0)) return;
      held = 0;
      dim = false;
      if (end) p = now = 0;
      chapter = end ? 0 : chapter + 1;
      rush = rushTo(now, chapter);
    });
    return () => cancelAnimationFrame(raf);
  });
</script>

<div class="hero-win" bind:this={box}><StoryWindow p={calm ? STILL : p} {dim} /></div>
