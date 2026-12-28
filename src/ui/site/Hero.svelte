<script lang="ts">
  /**
   * The first screen is a small groovebox: four tracks of pads that can be played and changed on the spot, with the app's
   * own sounds, and a link that opens the very beat in the app. The word GROOVE comes first and flies apart into the pads;
   * nothing waits for it. With reduced motion the pads are simply there.
   */
  import { MAKE_HASH } from './route';
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { i18n, setLang, tl } from '../../i18n.svelte';
  import { encodeGrid, ROWS } from '../../lab/firstgrid';
  import Logo from '../Logo.svelte';
  import { cellOf, flown, INTRO, laid, mix, wall, word, type Box } from './hero';
  import type { HeroPlayer } from './heroplayer';
  import { audio, closeAudio, mine, myBeat } from './mine.svelte';
  import SignInCta from './SignInCta.svelte';
  import { BEAT_HASH } from './route';

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const touch = new MediaQuery('(pointer: coarse)');

  const grid = mine.grid;
  const shown = $derived(myBeat());
  const steps = $derived(shown[0].length);
  /** something was played or pressed: from here the way on is the main button */
  let started = $state(false);
  let playing = $state(false);
  /** the step that is heard, -1 while nothing plays */
  let head = $state(-1);
  let failed = $state(false);
  let intro = $state(!matchMedia('(prefers-reduced-motion: reduce)').matches);

  // --- sound: made by the first press, as browsers allow it nowhere else ---
  let player: HeroPlayer | null = null;
  let gone = false;
  const load = () => import('./heroplayer');
  async function sound(): Promise<HeroPlayer | null> {
    failed = false;
    try {
      const ctx = audio();
      const { HeroPlayer } = await load();
      if (gone) return null;
      player ??= new HeroPlayer(ctx, () => shown);
      return player;
    } catch {
      failed = true;
      return null;
    }
  }
  async function toggle() {
    started = true;
    intro = false;
    if (playing) return stop();
    playing = true;
    const p = await sound();
    // stopped again while the sound was loading
    if (!p) playing = false;
    else if (playing) { p.play(); wake(); }
  }
  function stop() {
    playing = false;
    player?.stop();
    head = -1;
  }

  // --- the pads ---
  function set(row: number, step: number, on: boolean) {
    if (grid[row][step] === on) return;
    grid[row][step] = on;
    started = true;
    intro = false;
    ripple(row, step);
    // while the beat plays, the pad is heard when its turn comes
    if (on && !playing) void sound().then((p) => { if (!playing) p?.hit(row, step); });
  }
  /** a mouse paints: what the first pad became, the ones it is dragged over become too */
  let paint: boolean | null = null;
  let pressed = false;
  function down(e: PointerEvent, row: number, step: number) {
    if (e.pointerType !== 'mouse' || e.button) return;
    pressed = true;
    paint = !grid[row][step];
    set(row, step, paint);
  }
  function click(row: number, step: number) {
    if (!pressed) set(row, step, !grid[row][step]); // a finger or a key; the mouse has done it already
  }
  const up = () => { paint = null; setTimeout(() => (pressed = false)); };

  /** one stop for Tab, arrows inside */
  let focus = $state({ row: 0, step: 0 });
  let pads: HTMLElement | undefined = $state();
  function keys(e: KeyboardEvent) {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // the page's own arrows turn its screens
    focus = { row: Math.min(ROWS.length - 1, Math.max(0, focus.row + d[0])), step: Math.min(steps - 1, Math.max(0, focus.step + d[1])) };
    void tick().then(() => pads?.querySelector<HTMLElement>('[tabindex="0"]')?.focus());
  }
  $effect(() => { if (focus.step >= steps) focus.step = steps - 1; });

  // --- the picture ---
  let box: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let wake = () => {};
  let ripple = (_row: number, _step: number) => {};

  $effect(() => {
    const g = canvas?.getContext('2d');
    if (!canvas || !box || !pads || !g) return;
    const cv = canvas, el = box, board = pads;
    const still = reduced.current;
    const count = steps;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const LETTERS = [0, 1, 2, 4, 5, 3].map((c) => v(`--track-${c}`));
    const TRACK = ROWS.map((r) => v(`--track-${r.c}`));
    const INK = v('--text-1'), ACCENT = v('--now');

    let w = 0, h = 0;
    let back = wall(1, 1);
    let area: Box = { x: 0, y: 0, w: 1, h: 1 };
    /** the pads on the page, column by column */
    let cells: (Box & { row: number; step: number })[] = [];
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
        const t = (now - t0) / 1000;
        const from = word(area);
        from.forEach((p, i) => {
          const k = flown(i, from.length, t);
          const to = cells[cellOf(i, from.length, cells.length)];
          const come = laid(i, from.length, t);
          const b = mix(p, to, k);
          const at = { x: b.x + (b.w * (1 - come)) / 2, y: b.y + (b.h * (1 - come)) / 2, w: b.w * come, h: b.h * come };
          pad(at, LETTERS[p.letter], 1 - k);
          if (shown[to.row][to.step]) pad(at, TRACK[to.row], k);
          else pad(at, INK, k * 0.05);
        });
      }
      g.globalAlpha = 1;
    }

    const wave = (x: number, y: number, c: string, a: number) => { if (!still) waves = [...waves.slice(-6), { x, y, t: performance.now(), c, a }]; };
    const frame = (now: number) => {
      raf = 0;
      if (intro && now - t0 > INTRO * 1000) intro = false;
      if (playing && player) {
        const at = player.step();
        if (at !== seen) {
          seen = head = at;
          if (at >= 0 && shown[0][at]) wave(area.x + area.w / 2, area.y + area.h / 2, ACCENT, 0.2);
        }
      } else seen = -1;
      waves = waves.filter((q) => now - q.t < 1600);
      draw(now);
      // nothing moves: nothing is drawn, and the battery rests
      if (intro || playing || waves.length) run();
    };
    const run = () => { raf ||= requestAnimationFrame(frame); };
    const size = () => {
      const o = el.getBoundingClientRect();
      w = o.width;
      h = o.height;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      back = wall(w, h);
      const at = (e: Element): Box => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };
      area = at(board);
      const all = [...board.querySelectorAll('.pad')].map((e, i) => ({ ...at(e), row: Math.floor(i / count), step: i % count }));
      cells = all.sort((a, b) => a.step - b.step || a.row - b.row);
      if (cells.length) draw(performance.now());
    };
    wake = run;
    ripple = (row, step) => {
      const c = cells.find((b) => b.row === row && b.step === step);
      if (c) wave(c.x + c.w / 2, c.y + c.h / 2, TRACK[row], 0.45);
      run();
    };
    size();
    run();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    ro.observe(board);
    const move = (e: PointerEvent) => {
      if (still || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      run();
    };
    const out = () => { mouse = null; run(); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', out);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', out);
    };
  });

  onMount(() => {
    // the sounds are fetched before they are asked for, so that Play answers at once
    const early = setTimeout(() => void load().catch(() => {}), 1200);
    // the stop button leaves the screen with the pads: the beat goes with it
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting && playing) stop(); });
    if (pads) io.observe(pads);
    const hide = () => { if (document.hidden && playing) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      gone = true;
      clearTimeout(early);
      io.disconnect();
      document.removeEventListener('visibilitychange', hide);
      player?.stop();
      closeAudio();
    };
  });
</script>

<svelte:window onpointerup={up} onpointercancel={up} />

<section class="hero" class:intro bind:this={box}>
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
    <p class="lead">{tl('Tap the pads and press Play. Like it? Open it in Groove and turn it into a track.')}</p>

    <div class="board" style:--n={steps}>
      <div class="names" aria-hidden="true">{#each ROWS as r (r.track)}<span>{tl(r.label)}</span>{/each}</div>
      <!-- the arrows bubble up from the pads -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="pads" role="group" aria-label={tl('Beat pads')} bind:this={pads} onkeydown={keys}>
        {#each shown as row, r (r)}
          {#each row as on, s (s)}
            <button class="pad" class:on class:now={head === s} class:beat={s % 4 === 0} style:--c="var(--track-{ROWS[r].c})"
              aria-pressed={on} aria-label={tl('{track}, step {n}', { track: tl(ROWS[r].label), n: s + 1 })}
              tabindex={focus.row === r && focus.step === s ? 0 : -1}
              onfocus={() => (focus = { row: r, step: s })}
              onpointerdown={(e) => down(e, r, s)}
              onpointerenter={() => { if (paint !== null) set(r, s, paint); }}
              onclick={() => click(r, s)}></button>
          {/each}
        {/each}
      </div>
    </div>

    <div class="cta">
      <button class="btn big play" class:primary={!started} onclick={toggle}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={playing ? 'M3 3h10v10H3z' : 'M4 2l10 6-10 6z'} /></svg>
        {playing ? tl('Stop') : tl('Play')}
      </button>
      <a class="btn big" class:primary={started} href={BEAT_HASH + encodeGrid(shown)}>{tl('Finish this beat')} →</a>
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

  .board { display: grid; grid-template-columns: auto 1fr; gap: var(--s-3); width: 100%; margin: var(--s-3) 0; }
  .names, .pads { display: grid; grid-template-rows: repeat(4, 1fr); gap: var(--gap); }
  .board { --gap: 8px; }
  .names { font: 600 var(--fs-label) var(--font); color: var(--text-2); text-align: left; transition: opacity .3s ease; }
  .names span { align-self: center; }
  .pads { grid-template-columns: repeat(var(--n), 1fr); }
  .pad { min-width: 0; min-height: 0; width: 100%; height: clamp(32px, 6.4svh, 52px); padding: 0; border: 0; border-radius: 7px; background: color-mix(in srgb, var(--text-1) 9%, var(--surface-0)); cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; transition: background .12s ease, transform .18s ease, box-shadow .18s ease; }
  .pad.beat { background: color-mix(in srgb, var(--text-1) 15%, var(--surface-0)); }
  .pad.on { background: var(--c); }
  .pad.now { background: color-mix(in srgb, var(--text-1) 24%, var(--surface-0)); }
  .pad.on.now { background: color-mix(in srgb, var(--c) 55%, #fff); transform: scale(1.07); box-shadow: 0 0 22px color-mix(in srgb, var(--c) 60%, transparent); transition-duration: 0s; }
  @media (hover: hover) { .pad:hover { box-shadow: inset 0 0 0 2px var(--c); } }
  /* the word is flying in: the canvas draws the pads until they land, a press lands them at once */
  .intro .pad { opacity: 0; }
  .intro .names { opacity: 0; }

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
    .board { --gap: 6px; gap: var(--s-2); }
    .names { font-size: var(--fs-caption); }
    .cta { width: 100%; gap: var(--s-2); }
    .cta .btn.big { flex: 1 1 auto; min-width: 0; padding: 0 var(--s-3); font-size: var(--fs-title); }
  }
  @media (max-width: 370px) { .cta .btn.big { padding: 0 var(--s-2); gap: 6px; font-size: var(--fs-label); } .note { font-size: var(--fs-caption); } }
  @media (max-height: 640px) { .mid { gap: var(--s-2); } .board { margin: var(--s-1) 0; } h1 { font-size: clamp(24px, 4vw, 40px); } .cta .btn.big { min-height: 44px; } }
  /* a phone on its side: the pads and the buttons fit, the explanation gives way */
  @media (max-height: 460px) { .lead, .note { display: none; } .hero { gap: var(--s-1); padding-bottom: 0; } .board { --gap: 5px; } .top { padding-top: var(--s-1); } .down { min-height: 36px; } }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
  @media (prefers-reduced-motion: reduce) { .down svg { animation: none; } .pad, .names { transition: none; } .pad.on.now { transform: none; } }
</style>
