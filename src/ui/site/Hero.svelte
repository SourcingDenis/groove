<script lang="ts">
  /**
   * The first screen is a small map: the beat and four places around it, and an amber dot to drag between them while the beat flows
   * from one to another, with the app's own walk and sounds (heromap.ts). A link opens the very map in the app. On a phone it is only
   * a picture of that: the dot goes round by itself, silently, and a swipe over it turns the page. The word GROOVE comes first and
   * flies apart into the places; nothing waits for it. With reduced motion they are simply there.
   */
  import { MAKE_HASH, WALK_HASH } from './route';
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import { encodeGrid } from '../../lab/firstgrid';
  import { PHONE_QUERY } from '../layout';
  import Cover from '../Cover.svelte';
  import Logo from '../Logo.svelte';
  import { neighbourNames } from '../map/names';
  import { cellOf, FLY, flown, INTRO, laid, mix, tour, wall, word, type Box } from './hero';
  import type { HeroMap, MapPlayer } from './heromap';
  import { audio, closeAudio, mine } from './mine.svelte';
  import SignInCta from './SignInCta.svelte';

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const touch = new MediaQuery('(pointer: coarse)');
  const phone = new MediaQuery(PHONE_QUERY);

  /** something was played or touched: from here the way on is the main button */
  let started = $state(false);
  let playing = $state(false);
  let failed = $state(false);
  let intro = $state(!matchMedia('(prefers-reduced-motion: reduce)').matches);

  // --- the map: its code comes after the page is there ---
  let lib = $state.raw<typeof import('./heromap') | null>(null);
  let map = $state.raw<HeroMap | null>(null);
  /** where the dot is */
  let at = $state.raw<[number, number]>([0.5, 0.5]);
  let field = $state.raw<[number, number]>([0, 0]);
  const size = $derived(map && lib ? lib.placeSize(map.places, ...field) : [0, 0]);
  const shares = $derived(map && lib ? lib.sharesAt(map.places, ...at) : []);
  /** what is heard, the loudest first */
  const heard = $derived(shares.map((w, i) => ({ w, name: map!.places[i].name })).filter((x) => x.w >= 0.05).sort((a, b) => b.w - a.w));

  let player: MapPlayer | null = null;
  let gone = false;
  const load = () => import('./heromap');
  async function build() {
    try {
      lib = await load();
      if (gone) return;
      player?.stop();
      player = null;
      playing = false;
      map = lib.heroMap(neighbourNames());
      at = [map.roam.x, map.roam.y];
    } catch {
      failed = true;
    }
  }
  // the places are named in the language of the page
  $effect(() => { void i18n.lang; untrack(() => void build()); });

  /** Call it from a press: browsers let nothing sound before one. */
  function play() {
    if (!map || !lib) return;
    failed = false;
    const ctx = audio();
    player ??= new lib.MapPlayer(ctx, map);
    if (playing) return;
    playing = true;
    player.play();
    wake();
  }
  function stop() {
    playing = false;
    player?.stop();
    map?.roam.rest();
    if (map) at = [map.roam.x, map.roam.y];
  }
  function toggle() {
    started = true;
    intro = false;
    if (playing) stop();
    else play();
  }

  /** `steps`: how long the way there takes while the music runs */
  function walk(x: number, y: number, steps = 0) {
    if (!map) return;
    started = true;
    intro = false;
    map.roam.go(x, y, playing ? steps : 0);
    if (!playing || !steps) at = [map.roam.x, map.roam.y];
    play();
    wake();
  }

  // --- the finger ---
  let area: HTMLElement | undefined = $state();
  let dragging = $state(false);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  function point(e: PointerEvent) {
    const r = area!.getBoundingClientRect();
    walk(clamp((e.clientX - r.left) / r.width), clamp(1 - (e.clientY - r.top) / r.height));
  }
  /** where a press on a place landed: moved from there it is a drag, lifted there a tap */
  let press: { x: number; y: number } | null = null;
  function take(e: PointerEvent) {
    press = null;
    dragging = true;
    area!.setPointerCapture(e.pointerId);
    point(e);
  }
  function down(e: PointerEvent) {
    if (e.button > 0 || !map) return;
    if ((e.target as Element).closest('.place')) press = { x: e.clientX, y: e.clientY };
    else take(e);
  }
  function move(e: PointerEvent) {
    if (dragging) point(e);
    else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) take(e);
  }
  // a finger unlocks the sound when it is lifted, not when it lands
  function up() {
    if (dragging && playing) audio();
    press = null;
    dragging = false;
  }
  function keys(e: KeyboardEvent) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // the page's own arrows turn its screens
    walk(clamp(at[0] + d[0] * 0.05), clamp(at[1] + d[1] * 0.05));
  }

  // --- the demonstration on a phone: the dot goes round by itself, while it is looked at ---
  $effect(() => {
    if (!phone.current) return;
    untrack(() => { if (playing) stop(); });
    const built = map, el = area;
    if (!built || !el || reduced.current) return;
    // from the beat itself, as the places are listed
    const round = built.places;
    let raf = 0, t = 0, last = 0;
    const frame = (now: number) => {
      // a hidden page gets no frames, and the dot goes on from where it was
      t += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      at = tour(round, t);
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (e.isIntersecting) raf = requestAnimationFrame(frame);
    });
    io.observe(el);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  });

  // --- the picture behind ---
  let box: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let wake = () => {};

  $effect(() => {
    const g = canvas?.getContext('2d');
    if (!canvas || !box || !area || !g) return;
    const cv = canvas, el = box, board = area;
    const still = reduced.current;
    const built = map;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const LETTERS = [0, 1, 2, 4, 5, 3].map((c) => v(`--track-${c}`));
    const INK = v('--text-1'), ACCENT = v('--now');

    let w = 0, h = 0;
    let back = wall(1, 1);
    let inside: Box = { x: 0, y: 0, w: 1, h: 1 };
    /** sixteen pads in every place: where the word comes down */
    let cells: Box[] = [];
    let waves: { x: number; y: number; t: number; c: string; a: number }[] = [];
    let mouse: { x: number; y: number } | null = null;
    let t0 = performance.now();
    let raf = 0;
    let seen = -1;

    const pad = (b: Box, c: string, a: number) => {
      if (a <= 0.004 || b.w < 0.5) return;
      g.globalAlpha = a;
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(b.x, b.y, b.w, b.h, Math.min(b.w, b.h) * 0.18);
      g.fill();
    };

    function draw(now: number) {
      if (!g) return;
      g.clearRect(0, 0, w, h);
      const { cell, cols, rows, left, top } = back;
      const s = cell * 0.76;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const b = { x: left + x * cell + (cell - s) / 2, y: top + y * cell + (cell - s) / 2, w: s, h: s };
        const mx = b.x + s / 2, my = b.y + s / 2;
        pad(b, INK, 0.035);
        let glow = mouse ? 0.16 * Math.exp(-(((mx - mouse.x) ** 2 + (my - mouse.y) ** 2) / (cell * cell * 5))) : 0;
        let tint = ACCENT;
        for (const q of waves) {
          const a = (now - q.t) / 1000;
          const k = q.a * Math.exp(-a * 3) * Math.exp(-(((Math.hypot(mx - q.x, my - q.y) - a * 900) / (cell * 1.6)) ** 2));
          if (k > glow) { glow = k; tint = q.c; }
        }
        pad(b, tint, glow);
      }
      if (intro) {
        // the word waits until there is somewhere to fly
        if (!cells.length) t0 = Math.max(t0, now - FLY * 1000);
        const t = (now - t0) / 1000;
        const from = word(inside);
        from.forEach((p, i) => {
          const k = cells.length ? flown(i, from.length, t) : 0;
          const come = laid(i, from.length, t);
          const b = cells.length ? mix(p, cells[cellOf(i, from.length, cells.length)], k) : p;
          pad({ x: b.x + (b.w * (1 - come)) / 2, y: b.y + (b.h * (1 - come)) / 2, w: b.w * come, h: b.h * come }, LETTERS[p.letter], 1 - k * 0.85);
        });
      }
      g.globalAlpha = 1;
    }

    const frame = (now: number) => {
      raf = 0;
      if (intro && cells.length && now - t0 > INTRO * 1000) intro = false;
      if (playing && player && built) {
        const { x, y } = built.roam;
        if (x !== at[0] || y !== at[1]) at = [x, y];
        const step = player.step();
        if (step !== seen) {
          seen = step;
          if (!still && step >= 0 && step % 4 === 0) waves = [...waves.slice(-6), { x: inside.x + inside.w * at[0], y: inside.y + inside.h * (1 - at[1]), t: performance.now(), c: ACCENT, a: 0.25 }];
        }
      } else seen = -1;
      waves = waves.filter((q) => now - q.t < 1600);
      draw(now);
      // nothing moves: nothing is drawn, and the battery rests
      if (intro || playing || waves.length) run();
    };
    const run = () => { raf ||= requestAnimationFrame(frame); };
    const measure = () => {
      const o = el.getBoundingClientRect();
      w = o.width;
      h = o.height;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      back = wall(w, h);
      const r = board.getBoundingClientRect();
      inside = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
      field = [r.width, r.height];
      cells = [];
      if (built && lib) {
        const [pw, ph] = lib.placeSize(built.places, r.width, r.height);
        for (const q of built.places) for (let i = 0; i < 16; i++) {
          cells.push({ x: inside.x + q.x * r.width - pw / 2 + ((i % 4) * pw) / 4 + 1, y: inside.y + (1 - q.y) * r.height - ph / 2 + (Math.floor(i / 4) * ph) / 4 + 1, w: pw / 4 - 2, h: ph / 4 - 2 });
        }
        cells.sort((a, b) => a.x - b.x || a.y - b.y);
      }
      draw(performance.now());
    };
    wake = run;
    measure();
    run();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(board);
    const over = (e: PointerEvent) => {
      if (still || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      run();
    };
    const out = () => { mouse = null; run(); };
    el.addEventListener('pointermove', over);
    el.addEventListener('pointerleave', out);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointermove', over);
      el.removeEventListener('pointerleave', out);
    };
  });

  onMount(() => {
    // the stop button leaves the screen with the map: the beat goes with it
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting && playing) stop(); });
    if (area) io.observe(area);
    const hide = () => { if (document.hidden && playing) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      gone = true;
      io.disconnect();
      document.removeEventListener('visibilitychange', hide);
      player?.stop();
      closeAudio();
    };
  });
</script>

<section class="hero" class:intro class:demo={phone.current} bind:this={box}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <div class="top">
    <span class="brand"><Logo size={28} /><span>Groove</span></span>
    <div class="end">
      <button class="lang" onclick={() => setLang(i18n.lang === 'uk' ? 'en' : 'uk')} aria-label={tl('Switch language')}>{i18n.lang === 'uk' ? 'EN' : 'UA'}</button>
      <SignInCta small quiet />
    </div>
  </div>

  <div class="mid">
    <h1>{tl('Make a beat right in your browser')}</h1>
    <p class="lead">{phone.current ? tl('Your beat as a map: as the dot goes from place to place, the music changes with it. Open it in Groove and try.') : tl('Drag the dot from one place to another and hear the beat change. Like it? Open it in Groove and turn it into a track.')}</p>

    <div class="map">
      <span class="axis top" aria-hidden="true">{tl('brighter')}</span>
      <span class="axis bottom" aria-hidden="true">{tl('darker')}</span>
      <span class="axis left" aria-hidden="true">{tl('sparse')}</span>
      <span class="axis right" aria-hidden="true">{tl('dense')}</span>
      <!-- the arrows bubble up from the places and the dot -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="field" role={phone.current ? 'img' : 'group'} inert={phone.current} aria-label={tl('Map of the beat')} bind:this={area} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={keys}>
        {#if map}
          <svg class="roads" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {#each map.roads as [a, b]}<line x1={map.places[a].x * 100} y1={(1 - map.places[a].y) * 100} x2={map.places[b].x * 100} y2={(1 - map.places[b].y) * 100} />{/each}
          </svg>
          {#each map.places as q, i (i)}
            <button class="place" class:here={shares[i] === 1} style:left="{q.x * 100}%" style:top="{(1 - q.y) * 100}%" style:width="{size[0]}px" style:--share={shares[i] ?? 0}
              onclick={() => walk(q.x, q.y, 16)}>
              <span class="cover" style:height="{Math.max(20, size[1] - 8)}px"><Cover marks={map.covers[i]} /></span>
              <span class="name">{q.name}</span>
            </button>
          {/each}
          <button class="dot" class:dragging style:left="{at[0] * 100}%" style:top="{(1 - at[1]) * 100}%" aria-label={tl('Drag the dot, or use the arrow keys')}></button>
        {/if}
      </div>
    </div>
    <p class="heard">{#each heard as x, i (x.name)}{i ? ' · ' : ''}{x.name}{heard.length > 1 ? ` ${Math.round(x.w * 100)}%` : ''}{/each}</p>

    <div class="cta">
      {#if !phone.current}
        <button class="btn big play" class:primary={!started} onclick={toggle} disabled={!map}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={playing ? 'M3 3h10v10H3z' : 'M4 2l10 6-10 6z'} /></svg>
          {playing ? tl('Stop') : tl('Play')}
        </button>
      {/if}
      <a class="btn big" class:primary={started || phone.current} href={WALK_HASH + encodeGrid(mine.grid)}>{tl('Open this map')} →</a>
    </div>
    <p class="note" role="status">{failed ? tl('The sound did not load. Check the connection.') : tl('Free. No account needed. Works offline.')}</p>
    <a class="make" href={MAKE_HASH}>{tl('Or let a track write itself')} <span aria-hidden="true">→</span></a>
  </div>

  <button class="down" onclick={() => document.getElementById('story')?.scrollIntoView({ behavior: reduced.current ? 'auto' : 'smooth', block: 'start' })}>
    {touch.current ? tl('Swipe up') : tl('Scroll on')}
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={touch.current ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} /></svg>
  </button>
</section>

<style>
  /* the whole first screen, edge to edge; taller than a low one rather than cut */
  .hero { position: relative; width: 100vw; margin-inline: calc(50% - 50vw); min-height: 100svh; display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: var(--s-3); padding: 0 var(--pad) max(12px, env(safe-area-inset-bottom)); box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .hero > :not(canvas) { position: relative; }

  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); width: 100%; max-width: 1200px; padding: max(var(--s-3), env(safe-area-inset-top)) 0 0; }
  .brand { display: flex; align-items: center; gap: var(--s-2); font: 700 var(--fs-value) var(--font); }
  .brand :global(.logo) { border-radius: 6px; }
  .end { display: flex; align-items: center; gap: var(--s-2); }
  .end :global(.btn) { white-space: nowrap; }
  @media (max-width: 350px) { .top, .top .end { gap: var(--s-1); } .top .end :global(.btn) { padding: 0 10px; font-size: var(--fs-label); } }
  .lang { min-height: 40px; min-width: 44px; padding: 0 var(--s-2); font: 600 var(--fs-label) var(--font); }

  .mid { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: var(--s-4); width: 100%; max-width: 960px; text-align: center; }
  h1 { margin: 0; font-size: clamp(28px, 5.2vw, 60px); line-height: 1.05; letter-spacing: -0.03em; font-weight: 800; text-wrap: balance; }
  .lead { margin: 0; max-width: 34em; font-size: clamp(15px, 1.5vw, 19px); line-height: 1.45; color: var(--text-2); text-wrap: balance; }

  .map { position: relative; width: 100%; height: clamp(250px, 42svh, 420px); padding: 34px 22px; box-sizing: border-box; border-radius: var(--radius, 12px); background: color-mix(in srgb, var(--surface-1) 72%, transparent); }
  .axis { position: absolute; font: 600 var(--fs-caption) var(--font); color: var(--text-2); pointer-events: none; }
  .axis.top, .axis.bottom { left: 50%; transform: translateX(-50%); }
  .axis.top { top: 5px; }
  .axis.bottom { bottom: 5px; }
  .axis.left, .axis.right { top: 50%; writing-mode: vertical-rl; transform: translateY(-50%); }
  .axis.left { left: 4px; transform: translateY(-50%) rotate(180deg); }
  .axis.right { right: 4px; }
  .field { position: relative; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
  .roads { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  .roads line { stroke: var(--divider); stroke-width: 2; vector-effect: non-scaling-stroke; }
  .place { position: absolute; transform: translate(-50%, -50%); display: grid; gap: 2px; padding: 3px; box-sizing: content-box; border: 2px solid color-mix(in srgb, var(--now) calc(var(--share) * 100%), var(--divider)); border-radius: 10px; background: var(--surface-1); color: var(--text-1); cursor: pointer; }
  .cover { display: block; }
  .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 600 var(--fs-caption) var(--font); }
  .dot { position: absolute; width: 30px; height: 30px; padding: 0; transform: translate(-50%, -50%); border: 3px solid var(--on-now); border-radius: 50%; background: var(--now); box-shadow: 0 0 22px color-mix(in srgb, var(--now) 70%, transparent); cursor: grab; }
  .dot.dragging { cursor: grabbing; }
  /* the word is flying in: the places show once it has landed, a press shows them at once */
  .intro .field { opacity: 0; }
  .intro .axis { opacity: 0; }
  .field, .axis { transition: opacity .3s ease; }
  /* only a picture: a finger over it turns the page */
  .demo .field { touch-action: auto; cursor: default; }
  .heard { margin: calc(-1 * var(--s-3)) 0; min-height: 1.4em; font-size: var(--fs-label); color: var(--text-2); }

  .cta { display: flex; justify-content: center; gap: var(--s-3); }
  .cta .btn { white-space: nowrap; }
  .play { min-width: 140px; }
  .play svg { flex: none; fill: currentColor; }
  .make { display: inline-flex; align-items: center; gap: var(--s-2); min-height: 44px; margin-top: calc(-1 * var(--s-3)); font: 600 var(--fs-body) var(--font); color: var(--now); text-decoration: none; }
  .make:hover { text-decoration: underline; text-underline-offset: 4px; }
  .note { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .down { display: inline-flex; align-items: center; gap: var(--s-2); min-height: 44px; padding: 0 var(--s-4); font: 600 var(--fs-label) var(--font); color: var(--text-1); background: none; border: 0; }
  .down svg { fill: none; stroke: var(--now); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.4s ease-in-out infinite; }

  @media (max-width: 640px) {
    .cta { width: 100%; gap: var(--s-2); }
    .cta .btn.big { flex: 1 1 auto; min-width: 0; padding: 0 var(--s-3); font-size: var(--fs-title); }
  }
  @media (max-width: 370px) { .cta .btn.big { padding: 0 var(--s-2); gap: 6px; font-size: var(--fs-label); } .note { font-size: var(--fs-caption); } }
  @media (max-height: 640px) { .mid { gap: var(--s-2); } .map { height: clamp(240px, 40svh, 320px); } .heard { margin: 0; } h1 { font-size: clamp(24px, 4vw, 40px); } .cta .btn.big { min-height: 44px; } }
  /* a phone on its side: the map and the buttons fit, the explanation gives way */
  @media (max-height: 460px) { .lead, .note, .heard, .make { display: none; } .hero { gap: var(--s-1); padding-bottom: 0; } .map { height: 48svh; min-height: 170px; padding: 20px 18px; } .axis { display: none; } .top { padding-top: var(--s-1); } .down { min-height: 36px; } }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
  @media (prefers-reduced-motion: reduce) { .down svg { animation: none; } .field, .axis { transition: none; } }
</style>
