<script lang="ts">
  /**
   * A part of its own after the tour of the app: a sound made by hand. One wave goes through four steps — drawn, built of harmonics, sent through a
   * wavetable, shaken by FM — and is heard all the way, alone under the finger or as a lead over the beat of the first
   * screen. The link opens both in the app. One gesture turns one step (hold.ts); a finger on the pad only draws. With
   * reduced motion or on a low screen the steps are plain buttons and nothing holds the page.
   */
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { encodeWave, decodeWave, fitted, partials, plainWave, smooth, steadyStart, strength, stroke, withPartial } from '../../engine/drawn';
  import { synthSpec, TABLE_IDS } from '../../engine/synth';
  import { tl } from '../../i18n.svelte';
  import { encodeGrid } from '../../lab/firstgrid';
  import { encodeSound, soundPatch, type FirstSound } from '../../lab/firstsound';
  import { reading, turned, waveFrames } from '../../synthpanel';
  import { addStop, go, next, type Stop } from './hold';
  import type { LabPlayer } from './labplayer';
  import { audible, audio, closeAudio, mine, myBeat } from './mine.svelte';
  import { SOUND_HASH } from './route';

  type Mode = 'draw' | 'bars' | 'table' | 'fm';
  const steps = $derived<{ id: Mode; name: string; title: string; text: string; hint: string; c: number }[]>([
    { id: 'draw', name: tl('Draw'), c: 1, hint: tl('Draw here'), title: tl('Draw a sound with your finger'), text: tl('One cycle of a wave is a whole sound. Draw any line and the synth sings it on every note.') },
    { id: 'bars', name: tl('Harmonics'), c: 2, hint: tl('Pull the bars'), title: tl('Or build it from pure tones'), text: tl('Every bar is one harmonic: body on the left, edge on the right. Sweep across them and your wave follows.') },
    { id: 'table', name: tl('Wavetables'), c: 5, hint: tl('Drag the dot'), title: tl('Send it through a wavetable'), text: tl('Each note sets out from a growl, a vowel or glass and travels home to your wave. Drag up, and the wave folds over itself.') },
    { id: 'fm', name: tl('FM'), c: 3, hint: tl('Drag the dot'), title: tl('Shake it with FM'), text: tl('A second wave bends the first hundreds of times a second: bells, metal, electric pianos. In the app there is more: layers, ring modulation, an acid filter, and Evolve to breed new sounds.') },
  ]);
  const n = 4;
  const TABLES = ['Growl', 'Vowel', 'Glass', 'Organ', 'Metal', 'Hollow'];
  const PLAIN = [['sine', 'Sine'], ['triangle', 'Triangle'], ['square', 'Square'], ['sawtooth', 'Saw']] as const;
  const RATIOS = [1, 2, 3.5, 7];
  const AXES = { table: ['morph', 'fold'], fm: ['fm', 'ratio'] } as const;

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 540px), (min-width: 640px) and (min-height: 340px) and (orientation: landscape)', true);
  const touch = new MediaQuery('(pointer: coarse)');
  const calm = $derived(reduced.current || !roomy.current);

  let cur = $state(0);
  const step = $derived(steps[cur]);
  const mode = $derived(step.id);
  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let stop: Stop | undefined = $state.raw();
  $effect(() => {
    if (calm || !track || !pin) return;
    const s: Stop = { track, pin, get n() { return n; }, get cur() { return cur; }, set cur(i) { cur = i; } };
    const drop = untrack(() => addStop(s));
    stop = s;
    return () => { drop(); stop = undefined; };
  });
  const pick = (i: number) => { if (stop) go(stop, i); else cur = i; };

  // --- the sound ---
  const sound = $derived(mine.sound);
  const patch = $derived(soundPatch(sound));
  let points = $state.raw(decodeWave(mine.sound.drawn));
  const frames = $derived(waveFrames(synthSpec(patch), 18));
  const set = (s: Partial<FirstSound>) => { mine.sound = { ...mine.sound, ...s }; };
  function wave(p: number[]) {
    points = p;
    set({ drawn: encodeWave(p) });
    player?.rewave();
  }
  /** a step brings its effect the first time it is seen, so that there is something to hear and to pull at */
  const met = new Set<Mode>();
  $effect(() => {
    const m = mode;
    if (met.has(m)) return;
    met.add(m);
    untrack(() => {
      if (m === 'table' && !sound.morph) set({ morph: 0.85 });
      if (m === 'fm' && !sound.fm) set({ fm: 0.45 });
    });
  });

  let player: LabPlayer | null = null;
  let gone = false;
  let playing = $state(false);
  let failed = $state(false);
  const load = () => import('./labplayer');
  async function ready(): Promise<LabPlayer | null> {
    failed = false;
    try {
      const ctx = audio();
      const { LabPlayer } = await load();
      if (gone) return null;
      return (player ??= new LabPlayer(ctx, myBeat, () => mine.sound));
    } catch {
      failed = true;
      return null;
    }
  }
  async function toggle() {
    if (playing) return hush();
    playing = true;
    const p = await ready();
    if (!p) playing = false;
    else if (playing) p.play();
  }
  function hush() {
    playing = false;
    player?.stop();
  }
  /** a button changed the sound: it is heard, unless it plays anyway */
  const hear = () => { if (!playing) void ready().then((p) => { if (!playing) p?.tap(); }); };

  // --- the finger ---
  const BARS = 24, RANGE = 48;
  let canvas: HTMLCanvasElement | undefined = $state();
  let finger = -1;
  let last = { x: 0, y: 0 };
  let top = 1;
  let struck = 0;
  /** it went down before the browser let anything sound */
  let mute = false;
  let under = $state.raw<{ x: number; y: number } | null>(null);
  /** the steps whose pad has been touched need no hint */
  let used = $state<Record<string, boolean>>({});
  const at = (e: PointerEvent) => {
    const r = canvas!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const level = (y: number) => (0.5 - y) * 2.3; // a little beyond the edge is the top
  function down(e: PointerEvent) {
    if (finger >= 0 || e.button > 0) return;
    finger = e.pointerId;
    canvas!.setPointerCapture(finger);
    demo = 1;
    used[mode] = true;
    last = at(e);
    top = Math.max(1e-3, ...strength(partials(points)));
    follow(last);
    if (playing) return;
    mute = !audible();
    void ready().then((p) => { if (finger >= 0 && !playing) { p?.hold(); struck = performance.now(); } });
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [e]) follow(at(one));
    // these are taken by a note at its start
    if (!playing && player && (mode === 'table' || mode === 'fm') && performance.now() - struck > 240) { player.hold(); struck = performance.now(); }
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    finger = -1;
    under = null;
    player?.lift();
    if (mute && !playing) hear();
    mute = false;
  }
  function follow(p: { x: number; y: number }) {
    if (mode === 'draw') wave(stroke(points, { x: last.x, y: level(last.y) }, { x: p.x, y: level(p.y) }));
    else if (mode === 'bars') {
      const bar = (x: number) => Math.min(BARS, 1 + Math.floor(x * BARS));
      const [a, b] = [bar(last.x), bar(p.x)];
      let w = points;
      for (let k = 0; k <= Math.abs(b - a); k++) {
        const y = a === b ? p.y : last.y + ((p.y - last.y) * k) / Math.abs(b - a);
        w = withPartial(w, a + Math.sign(b - a) * k, y > 0.96 ? 0 : top * 10 ** ((-y * RANGE) / 20));
      }
      points = w;
      set({ drawn: encodeWave(fitted(w)) });
      player?.rewave();
    } else pull(p.x, 1 - p.y);
    last = p;
    under = p;
  }
  function pull(x: number, y: number) {
    if (mode !== 'table' && mode !== 'fm') return;
    const [kx, ky] = AXES[mode];
    const t = turned(turned(patch, kx, x), ky, y) as unknown as FirstSound;
    set({ [kx]: t[kx], [ky]: t[ky] });
  }
  const place = (m: 'table' | 'fm') => { const [kx, ky] = AXES[m]; return { x: reading(patch, kx).at, y: reading(patch, ky).at }; };
  function keys(e: KeyboardEvent) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d || (mode !== 'table' && mode !== 'fm')) return;
    e.preventDefault();
    used[mode] = true;
    const p = place(mode);
    const to = (v: number) => Math.min(1, Math.max(0, v));
    pull(to(p.x + d[0] * 0.05), to(p.y + d[1] * 0.05));
    if (!e.repeat) hear();
  }
  function choose(w: number[]) {
    demo = 1;
    wave(w);
    hear();
  }

  // --- the picture ---
  /** 0..1: the first wave draws itself once, to show what the pad is for */
  let demo = 0;
  $effect(() => {
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const cv = canvas;
    const still = reduced.current;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const TRACK = [0, 1, 2, 3, 4, 5].map((c) => v(`--track-${c}`));
    const INK = v('--text-1'), BACK = v('--canvas'), ACCENT = v('--now');
    if (still) demo = 1;
    const flat = plainWave('sine');
    let W = 0, H = 0, raf = 0, seen = false, was = performance.now();
    let shine = 0;

    const line = (count: number, f: (i: number) => [number, number]) => {
      g.beginPath();
      for (let i = 0; i <= count; i++) g.lineTo(...f(i));
    };
    /** a line of light: wide and faint under thin and bright */
    const glow = (c: string, width: number, a = 1) => {
      g.strokeStyle = c;
      for (const [k, b] of [[6, 0.07], [3, 0.16], [1, 1]]) { g.lineWidth = width * k; g.globalAlpha = a * b; g.stroke(); }
    };
    const dot = (x: number, y: number, c: string, now: number, hint: boolean) => {
      g.fillStyle = g.strokeStyle = c;
      if (hint && !still) {
        const k = (now / 1300) % 1;
        g.globalAlpha = 0.7 * (1 - k); g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 12 + 26 * k, 0, 7); g.stroke();
      }
      g.globalAlpha = 0.25; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill();
      g.globalAlpha = 1; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
    };

    function paint(now: number) {
      if (!g) return;
      const dt = Math.min(0.05, (now - was) / 1000);
      was = now;
      g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
      g.clearRect(0, 0, W, H);
      g.lineJoin = g.lineCap = 'round';
      const c = TRACK[step.c];
      const live = player && (playing || finger >= 0) ? player.live() : null;
      let peak = 0;
      if (live) for (const x of live) peak = Math.max(peak, Math.abs(x));
      shine += (Math.min(1, peak * 2.5) - shine) * Math.min(1, dt * 14);

      // graph paper
      g.strokeStyle = INK; g.lineWidth = 1; g.globalAlpha = 0.07;
      for (let i = 1; i < 8; i++) { line(1, (k) => [(i * W) / 8, k * H]); g.stroke(); }
      for (let i = 1; i < 4; i++) { line(1, (k) => [k * W, (i * H) / 4]); g.stroke(); }

      if (mode === 'draw' || mode === 'bars') {
        // what is heard, running behind
        if (live && peak > 0.003) {
          const from = steadyStart(live);
          line(500, (i) => [(i / 500) * W, H / 2 - (live[from + i] / peak) * H * 0.4]);
          g.strokeStyle = ACCENT; g.globalAlpha = 0.32 * shine; g.lineWidth = 2; g.stroke();
        }
      }
      if (mode === 'draw') {
        if (demo < 1 && seen) demo = Math.min(1, demo + dt / 1.7);
        const pen = demo < 1 ? 1 - (1 - demo) ** 2 : 1;
        const p = pen < 1 ? points.map((x, i) => (i / 64 < pen ? x : flat[i])) : points;
        const y = (x: number) => H / 2 - (x / 2.3) * H;
        // the pure tones it is made of
        const parts = partials(p);
        strength(parts).map((s, k) => ({ s, k })).sort((a, b) => b.s - a.s).slice(0, 5).filter((o) => o.s > 0.03).forEach(({ k }, i) => {
          line(128, (j) => { const a = (2 * Math.PI * k * j) / 128; return [(j / 128) * W, y(parts.sin[k] * Math.sin(a) + parts.cos[k] * Math.cos(a))]; });
          g.strokeStyle = TRACK[(i + 2) % 6]; g.globalAlpha = 0.35; g.lineWidth = 1.5; g.stroke();
        });
        line(64, (i) => [(i / 64) * W, y(p[i % 64])]);
        g.lineTo(W, H / 2); g.lineTo(0, H / 2);
        g.fillStyle = c; g.globalAlpha = 0.1 + 0.1 * shine; g.fill();
        line(64, (i) => [(i / 64) * W, y(p[i % 64])]);
        glow(c, 3.5 + 1.5 * shine);
        if (pen < 1) dot(pen * W, y(points[Math.min(63, Math.floor(pen * 64))]), c, now, false);
        else if (under) dot(under.x * W, under.y * H, c, now, false);
        else if (!used.draw) dot(W * 0.25, y(points[16]), c, now, true);
      } else if (mode === 'bars') {
        const s = strength(partials(points));
        const t = finger >= 0 ? top : Math.max(1e-3, ...s);
        const w = W / BARS;
        for (let k = 1; k <= BARS; k++) {
          const h = Math.max(3, Math.min(1, Math.max(0, 1 + (20 * Math.log10(s[k] / t + 1e-9)) / RANGE)) * (H - 10));
          const lit = under && Math.floor(under.x * BARS) === k - 1;
          g.fillStyle = c;
          g.globalAlpha = lit ? 1 : 0.55 + 0.35 * shine;
          g.beginPath(); g.roundRect((k - 1) * w + 2, H - h, w - 4, h, 3); g.fill();
        }
        const f = fitted(points);
        line(64, (i) => [(i / 64) * W, H / 2 - f[i % 64] * H * 0.3]);
        glow(INK, 2, 0.8);
        if (!used.bars) dot(W * 0.3, H * 0.35, INK, now, true);
      } else {
        // the wave through one note: its start in front, and time goes into the distance
        const count = frames.length;
        const since = player && (playing || finger >= 0) ? player.since() : Infinity;
        for (let i = count - 1; i >= 0; i--) {
          const d = i / (count - 1);
          const wide = W * (0.9 - 0.34 * d);
          const x0 = (W - wide) / 2 + W * 0.04 * d;
          const y0 = H * (0.76 - 0.55 * d);
          const tall = H * (0.17 - 0.07 * d);
          const f = frames[i];
          const m = f.length - 1;
          const xy = (j: number): [number, number] => [x0 + (j / m) * wide, y0 - Math.max(-1.4, Math.min(1.4, f[j])) * tall];
          line(m, xy);
          g.lineTo(x0 + wide, y0 + tall * 1.5); g.lineTo(x0, y0 + tall * 1.5);
          g.fillStyle = BACK; g.globalAlpha = 0.72; g.fill();
          line(m, xy);
          const hot = Math.exp(-(((since / 0.6) * count - i) ** 2) / 5);
          g.strokeStyle = c; g.lineWidth = i ? 1.5 : 3; g.globalAlpha = i ? 0.75 - 0.5 * d : 1; g.stroke();
          if (hot > 0.03) { line(m, xy); glow(INK, 2, hot); }
        }
        const p = place(mode);
        const [x, y] = [Math.min(W - 12, Math.max(12, p.x * W)), Math.min(H - 12, Math.max(12, (1 - p.y) * H))];
        g.strokeStyle = INK; g.lineWidth = 1; g.globalAlpha = 0.22;
        line(1, (k) => [x, k * H]); g.stroke();
        line(1, (k) => [k * W, y]); g.stroke();
        dot(x, y, INK, now, !used[mode]);
      }
      g.globalAlpha = 1;
    }
    const size = () => {
      const r = cv.getBoundingClientRect();
      if (!r.width) return;
      [W, H] = [r.width, r.height];
      const k = Math.min(2, devicePixelRatio || 1);
      [cv.width, cv.height] = [Math.round(W * k), Math.round(H * k)];
      paint(performance.now());
    };
    const frame = (now: number) => { paint(now); raf = requestAnimationFrame(frame); };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (seen) { was = performance.now(); raf = requestAnimationFrame(frame); void load().catch(() => {}); }
      else if (playing) hush();
    }, { threshold: 0.3 });
    untrack(size);
    io.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  });

  onMount(() => {
    // a finger on the pad draws: the page must not take it for a swipe (hold.ts listens on the window)
    const own = (e: Event) => e.stopPropagation();
    const cv = canvas!;
    cv.addEventListener('touchstart', own, { passive: true });
    cv.addEventListener('touchmove', own, { passive: true });
    const hide = () => { if (document.hidden && playing) hush(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', hide);
      player?.stop();
      closeAudio();
    };
  });
</script>

<section class="lab" class:calm id="sound" aria-labelledby="lab-title">
  <div class="track" style:--n={n} bind:this={track}>
    <div class="pin" bind:this={pin} style:--c="var(--track-{step.c})">
      <header class="head">
        <p class="kicker">{tl('Sound design')}</p>
        <h2 id="lab-title">{tl('Make a sound of your own')}</h2>
      </header>
      <nav class="steps" aria-label={tl('Sound design')}>
        {#each steps as s, i (s.id)}
          <button class:cur={i === cur} aria-current={i === cur ? 'step' : undefined} onclick={() => pick(i)}><i></i><span>{s.name}</span></button>
        {/each}
      </nav>
      <div class="stage">
        <div class="words">
          <ol class="texts">
            {#each steps as s, i (s.id)}<li class:cur={i === cur} class:past={i < cur} aria-hidden={i !== cur}><h3>{s.title}</h3><p>{s.text}</p></li>{/each}
          </ol>
        </div>

        <div class="desk">
          <div class="light"></div>
          <div class="pad">
            <!-- the buttons under it do what a keyboard can -->
            <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
            <canvas bind:this={canvas} role="application" tabindex="0" aria-label="{step.title}. {step.hint}"
              onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={keys}></canvas>
            {#if !used[mode]}<small class="hint">{step.hint}</small>{/if}
            {#if mode === 'table'}<small class="x">{tl('Position')} →</small><small class="y">↑ {tl('Wavefold')}</small>
            {:else if mode === 'fm'}<small class="x">{tl('FM')} →</small><small class="y">↑ {tl('FM ratio')} ×{sound.ratio.toFixed(1)}</small>{/if}
          </div>
          <div class="chips" class:one={mode === 'fm'} role="group" aria-label={step.name}>
            {#if mode === 'table'}
              {#each TABLE_IDS as id, i (id)}<button class:sel={sound.table === i} aria-pressed={sound.table === i} onclick={() => { set({ table: i, morph: sound.morph || 0.85 }); hear(); }}>{tl(TABLES[i])}</button>{/each}
            {:else if mode === 'fm'}
              {#each RATIOS as r (r)}<button class:sel={sound.ratio === r} aria-pressed={sound.ratio === r} onclick={() => { set({ ratio: r, fm: sound.fm || 0.45 }); hear(); }}>×{r}</button>{/each}
            {:else}
              {#each PLAIN as [id, name] (id)}<button onclick={() => choose(plainWave(id))}>{tl(name)}</button>{/each}
              <button onclick={() => choose(fitted(smooth(smooth(points))))}>{tl('Smooth')}</button>
            {/if}
          </div>
          <div class="cta">
            <button class="btn big play" class:primary={!playing} onclick={toggle}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={playing ? 'M3 3h10v10H3z' : 'M4 2l10 6-10 6z'} /></svg>
              {playing ? tl('Stop') : tl('With your beat')}
            </button>
            <a class="btn big" class:primary={playing} href="{SOUND_HASH}{encodeSound(sound)}/{encodeGrid(myBeat())}">{tl('Take it into Groove')} →</a>
          </div>
          {#if failed}<p class="failed" role="alert">{tl('The sound did not load. Check the connection.')}</p>{/if}
        </div>
      </div>
      {#if !calm}
        <button class="next" onclick={() => stop && next(stop)}>
          {touch.current ? tl('Swipe up') : tl('Scroll on')}
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={touch.current ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} /></svg>
        </button>
      {/if}
    </div>
  </div>
</section>

<style>
  .track { height: calc(100svh + var(--n) * 60svh); }
  .pin { position: sticky; top: 0; height: 100svh; display: flex; flex-direction: column; justify-content: center; gap: var(--s-4); padding: var(--s-3) 0 calc(60px + max(12px, env(safe-area-inset-bottom))); box-sizing: border-box; }
  .calm .track { height: auto; }
  .calm .pin { position: static; height: auto; padding: 48px 0; }

  .steps { flex: none; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 6px; }
  .steps button { display: grid; gap: 6px; min-width: 0; min-height: 40px; align-content: center; padding: 0; text-align: left; font: 600 var(--fs-caption) var(--font); color: var(--text-2); background: none; border: 0; border-radius: 0; }
  .steps i { height: 5px; border-radius: 2px; background: var(--surface-3); transition: background .3s ease; }
  .steps span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .steps .cur { color: var(--text-1); }
  .steps .cur i { background: var(--c); }

  .stage { min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
  .head { flex: none; display: grid; gap: var(--s-1); text-align: center; }
  .kicker { margin: 0; font: 600 var(--fs-caption) var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--now); }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
  .texts { list-style: none; margin: 0; padding: 0; display: grid; }
  .texts li { grid-area: 1 / 1; opacity: 0; visibility: hidden; transform: translateY(16px); transition: opacity .16s ease-in, transform .16s ease-in, visibility 0s .16s; }
  .texts .past { transform: translateY(-16px); }
  .texts .cur { opacity: 1; visibility: visible; transform: none; transition: opacity .35s ease-out .16s, transform .45s cubic-bezier(.2, .7, .3, 1) .16s; }
  h3 { margin: 0; font: 700 clamp(18px, 2.6vw, 34px)/1.15 var(--font); letter-spacing: -0.03em; text-wrap: balance; }
  .texts p { margin: var(--s-2) 0 0; font-size: var(--fs-title); line-height: 1.45; color: var(--text-2); }

  .desk { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
  .light { position: absolute; inset: -16% -12%; z-index: -1; opacity: .2; pointer-events: none; background: var(--c); mask: radial-gradient(closest-side, #000, transparent); -webkit-mask: radial-gradient(closest-side, #000, transparent); transition: background .8s ease; }
  .pad { position: relative; }
  canvas { display: block; width: 100%; height: clamp(150px, 30svh, 440px); box-sizing: border-box; background: var(--canvas); border: 1px solid color-mix(in srgb, var(--c) 45%, var(--border)); border-radius: 14px; cursor: crosshair; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; transition: border-color .5s ease; }
  canvas:focus-visible { outline: 2px solid var(--now); outline-offset: 2px; }
  .pad small { position: absolute; padding: 2px 6px; border-radius: 4px; font: 600 var(--fs-caption) var(--font); color: var(--text-2); background: color-mix(in srgb, var(--canvas) 78%, transparent); pointer-events: none; }
  .pad .hint { top: 10px; right: 10px; color: var(--on-track); background: var(--c); }
  .x { right: 10px; bottom: 8px; }
  .y { left: 10px; top: 10px; }

  .chips { display: flex; gap: 6px; }
  .chips button { flex: 1 1 0; min-width: 0; min-height: 40px; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-label); }
  .cta { display: flex; gap: var(--s-3); }
  .cta .btn { flex: 1 1 auto; white-space: nowrap; }
  .cta svg { flex: none; fill: currentColor; }
  .failed { margin: 0; font-size: var(--fs-body); color: var(--danger); }

  .next { flex: none; align-self: center; display: inline-flex; align-items: center; gap: var(--s-2); min-height: 40px; padding: 0 var(--s-4); font: 600 var(--fs-label) var(--font); color: var(--text-1); background: none; border: 0; }
  .next svg { fill: none; stroke: var(--now); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.4s ease-in-out infinite; }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }

  @media (max-width: 640px) {
    .chips { flex-wrap: wrap; }
    .chips button { flex-basis: 30%; }
    .chips.one button { flex-basis: 40%; }
    .steps button { font-size: var(--fs-caption); letter-spacing: -0.03em; }
    .cta { gap: var(--s-2); }
    .desk .cta .btn.big { min-width: 0; padding: 0 var(--s-2); gap: 6px; font-size: var(--fs-body); }
  }
  @media (max-width: 899px) and (max-height: 760px) { .pin { gap: var(--s-2); } .stage, .desk { gap: var(--s-2); } h3 { font-size: var(--fs-display); } .texts p { font-size: var(--fs-label); line-height: 1.4; } .next { min-height: 32px; } canvas { height: clamp(130px, 27svh, 300px); } .chips button { min-height: 34px; } .desk .cta .btn.big { min-height: 44px; } }
  /* the dock lies over the foot of a very low screen; a swipe turns the page all the same */
  @media (max-width: 899px) and (max-height: 600px) and (orientation: portrait) { .next { display: none; } }
  /* little height: the title gives way to the pad */
  @media (max-height: 700px) { .lab:not(.calm) .kicker { display: none; } h2 { font-size: var(--fs-display); } }
  @media (max-height: 640px) { .lab:not(.calm) .head { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
  @media (max-width: 370px) { .desk .cta .btn.big { padding: 0 4px; gap: 4px; font-size: var(--fs-caption); letter-spacing: -0.02em; } .chips button { padding: 0 2px; font-size: var(--fs-caption); } }

  /* side by side */
  @media (min-width: 900px), (orientation: landscape) and (max-height: 540px) {
    .stage { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: clamp(24px, 4vw, 56px); align-items: center; }
  }
  @media (min-width: 900px) and (min-height: 541px) {
    .pin { gap: var(--s-6); }
    .steps { gap: var(--s-3); }
    .steps button { font-size: var(--fs-label); }
    .texts p { margin-top: var(--s-4); font-size: var(--fs-value); line-height: 1.6; }
    canvas { height: clamp(220px, 42svh, 460px); }
  }
  @media (orientation: landscape) and (max-height: 540px) {
    .pin { gap: var(--s-1); padding-top: var(--s-1); }
    .steps button { min-height: 28px; gap: 3px; }
    .stage, .desk { gap: 6px var(--s-4); }
    h3 { font-size: var(--fs-value); } .texts p { font-size: var(--fs-caption); margin-top: var(--s-1); }
    canvas { height: max(110px, 100svh - 270px); }
    .chips { flex-wrap: nowrap; } .chips button { flex-basis: 0; min-height: 32px; padding: 0 1px; font-size: var(--fs-caption); letter-spacing: -0.03em; }
    .desk .cta .btn.big { min-height: 40px; font-size: var(--fs-label); padding: 0 var(--s-2); }
    .next { min-height: 24px; }
  }
  @media (prefers-reduced-motion: reduce) { .next svg { animation: none; } .texts li, .texts .cur { transition: none; } }
</style>
