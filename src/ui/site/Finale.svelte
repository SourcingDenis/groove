<script lang="ts">
  /**
   * The end of the landing page: a beat as a wheel that plays round the button. A beam runs over the pads; what it hits
   * jumps, throws sparks and sends a ring across the screen. It goes through a few beats by itself until a pad is tapped:
   * then the beat is the visitor's, and it sounds. The page stops here (hold.ts). With reduced motion it is one still picture.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../i18n.svelte';
  import { addStop, type Stop } from './hold';
  import { BEATS, HOLE, Kit, padAt, SOUNDS, STEP, STEPS } from './ring';
  import { APP_HASH } from './route';

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 500px)', true);
  const holds = $derived(!reduced.current && roomy.current);

  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let stage: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let button: HTMLElement | undefined = $state();
  /** px of the wheel's radius */
  let r = $state(0);
  /** the visitor has changed the beat */
  let own = $state(false);
  let sound = $state(false);
  let kit: Kit | null = null;

  /** ms the wheel is on show before the next gesture counts */
  const LOOK = 900;
  let since = 0;
  $effect(() => {
    if (!holds || !track || !pin) return;
    const s: Stop = { track, pin, n: 1, cur: 0, get ready() { return performance.now() - since > LOOK; } };
    return untrack(() => addStop(s));
  });

  function setSound(on: boolean) {
    sound = on;
    if (on) {
      kit ??= new Kit();
      void kit.ctx.resume();
    }
    kit?.mute(!on);
  }
  $effect(() => () => void kit?.ctx.close());

  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const pop = (k: number) => (k >= 1 ? 1 : k <= 0 ? 0 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
  const TAU = Math.PI * 2;

  $effect(() => {
    const g = canvas?.getContext('2d');
    if (!canvas || !pin || !stage || !g) return;
    const box = pin, mid = stage, cv = canvas;
    const still = reduced.current;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const COLOURS = [0, 1, 2, 3].map((c) => v(`--track-${c}`));
    const INK = v('--text-1'), ACCENT = v('--accent'), FLASH = v('--on');

    let w = 0, h = 0, cx = 0, cy = 0, R = 1;
    let beat = BEATS[0].map((row) => [...row]);
    /** when each pad was last hit or tapped, in seconds */
    const struck = SOUNDS.map(() => Array<number>(STEPS).fill(-9));
    /** how lit each pad is: it follows the beat, so changes melt in */
    const lit = beat.map((row) => row.map(Number));
    let sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number; c: string }[] = [];
    let waves: { t: number; c: string; k: number }[] = [];
    let over: { sound: number; step: number } | null = null;
    let t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;
    let last = 0;
    let step = -1;
    /** the first step that has not been sent to the speakers yet */
    let sent = 0;

    const angle = (s: number) => (s / STEPS) * TAU - Math.PI / 2;
    const ring = (i: number) => R * (HOLE + ((1 - HOLE) * i) / SOUNDS.length);

    function strike(i: number, s: number, t: number, force = 1) {
      struck[i][s] = t;
      const a = angle(s + 0.5), d = ring(i + 0.5);
      for (let k = 0; k < (i === 2 ? 4 : 9) * force; k++) {
        const to = a + (Math.random() - 0.5) * 1.1, v = R * (0.5 + Math.random() * 1.7);
        sparks.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: Math.cos(to) * v, vy: Math.sin(to) * v, t, life: 0.45 + Math.random() * 0.6, c: COLOURS[i] });
      }
      if (sparks.length > 260) sparks = sparks.slice(-260);
      if (i === 0 || force > 1) waves = [...waves.slice(-5), { t, c: i === 0 ? ACCENT : COLOURS[i], k: force }];
    }

    function pad(i: number, s: number, grow: number, shift: number, turn: number) {
      if (!g) return;
      const gap = R * 0.011;
      const a = ring(i) + gap - grow + shift, b = ring(i + 1) - gap + grow + shift;
      if (b <= a) return;
      const p = (d: number) => (gap - grow) / Math.max(1, d);
      g.beginPath();
      g.arc(cx, cy, b, angle(s) + turn + p(b), angle(s + 1) + turn - p(b));
      g.arc(cx, cy, a, angle(s + 1) + turn - p(a), angle(s) + turn + p(a), true);
      g.closePath();
    }

    function draw(t: number, dt: number) {
      if (!g) return;
      g.clearRect(0, 0, w, h);
      const paint = (c: string, a: number) => { g.fillStyle = c; g.globalAlpha = clamp(a); g.fill(); };
      const at = still ? 2.2 : (t / STEP) % STEPS;
      const kick = still ? 0 : Math.exp(-(t - Math.max(...struck[0])) * 7);

      // rings that run out from the wheel over the whole screen
      waves = waves.filter((q) => t - q.t < 1.3);
      for (const q of waves) {
        const a = t - q.t;
        g.beginPath();
        g.arc(cx, cy, R * (1 + a * 1.5), 0, TAU);
        g.strokeStyle = q.c;
        g.globalAlpha = 0.4 * q.k * (1 - a / 1.3) ** 2;
        g.lineWidth = 1 + 7 * (1 - a / 1.3);
        g.stroke();
      }

      // the beam: a tail of light behind the step that plays
      const come = still ? 1 : clamp((t - 0.7) / 0.5);
      for (let k = 0; k < 26; k++) {
        const from = angle(at) - k * 0.055;
        g.beginPath();
        g.arc(cx, cy, R * 1.02, from - 0.058, from);
        g.arc(cx, cy, R * HOLE, from, from - 0.058, true);
        paint(ACCENT, come * 0.3 * (1 - k / 26) ** 2);
      }

      for (let i = 0; i < SOUNDS.length; i++) {
        for (let s = 0; s < STEPS; s++) {
          const on = beat[i][s] ? 1 : 0;
          lit[i][s] = still ? on : lit[i][s] + (on - lit[i][s]) * Math.min(1, dt * 12);
          const l = lit[i][s];
          const e = still ? 0 : Math.exp(-(t - struck[i][s]) * 6);
          // the wheel is wound up from outside when it comes in
          const k = still ? 1 : pop(clamp((t - 0.05 - s * 0.022 - i * 0.07) / 0.55));
          if (k <= 0) continue;
          const away = (1 - k) * R * 1.4, turn = (1 - k) * 1.6;
          const here = over?.sound === i && over.step === s;
          pad(i, s, e * R * 0.012, away + e * R * 0.035 + kick * R * 0.008, turn);
          paint(INK, (0.06 + (here ? 0.12 : 0) + (s % 4 === 0 ? 0.035 : 0)) * k);
          if (l > 0.01) paint(COLOURS[i], l * (still ? 0.95 : 0.66 + 0.34 * e + (here ? 0.15 : 0)) * k);
          if (e > 0.03) paint(FLASH, e * 0.7);
        }
      }

      sparks = sparks.filter((q) => t - q.t < q.life);
      for (const q of sparks) {
        const a = t - q.t, left = 1 - a / q.life;
        // air slows them down
        const go = (1 - Math.exp(-a * 3.2)) / 3.2;
        const size = Math.max(1, R * 0.018 * left);
        g.fillStyle = q.c;
        g.globalAlpha = left;
        g.fillRect(cx + q.x + q.vx * go - size / 2, cy + q.y + q.vy * go - size / 2, size, size);
      }
      g.globalAlpha = 1;
      if (button) button.style.transform = `scale(${(come * (1 + kick * 0.07)).toFixed(4)})`;
    }

    let raf = 0;
    function frame() {
      raf = requestAnimationFrame(frame);
      const t = now();
      const dt = Math.min(0.1, t - last);
      last = t;
      const n = Math.floor(t / STEP);
      // the sound is sent a little ahead: a frame is too coarse a clock for it
      if (kit && sound && kit.ctx.state === 'running') {
        for (sent = Math.max(sent, n + 1); sent * STEP < t + 0.1; sent++) {
          for (let i = 0; i < SOUNDS.length; i++) if (beat[i][sent % STEPS]) kit.play(i, sent % STEPS, kit.ctx.currentTime + sent * STEP - t);
        }
      }
      if (n !== step) {
        step = n;
        const s = n % STEPS;
        // two bars of each beat
        if (!own && s === 0) beat = BEATS[Math.floor(n / STEPS / 2) % BEATS.length].map((row) => [...row]);
        if (t > 0.9) for (let i = 0; i < SOUNDS.length; i++) if (beat[i][s]) strike(i, s, t);
      }
      draw(t, dt);
    }

    const size = () => {
      const b = box.getBoundingClientRect(), m = mid.getBoundingClientRect();
      w = b.width;
      h = b.height;
      cx = m.left - b.left + m.width / 2;
      cy = m.top - b.top + m.height / 2;
      R = Math.max(60, Math.min(m.width / 2, m.height / 2) * 0.96);
      r = R;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(still ? 0 : now(), 0);
    };
    const ro = new ResizeObserver(size);
    ro.observe(box);
    ro.observe(mid);
    if (still) return () => ro.disconnect();

    let shown = false;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting === shown) return;
      shown = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (!shown) return void kit?.ctx.suspend();
      // every time it comes on screen it is wound up again
      t0 = performance.now();
      since = t0;
      last = 0;
      step = -1;
      sent = 0;
      struck.forEach((row) => row.fill(-9));
      sparks = [];
      waves = [];
      if (sound) void kit?.ctx.resume();
      raf = requestAnimationFrame(frame);
    }, { threshold: 0.3 });
    io.observe(box);

    const at = (e: PointerEvent) => {
      const b = box.getBoundingClientRect();
      return padAt(e.clientX - b.left - cx, e.clientY - b.top - cy, R);
    };
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onMove = (e: PointerEvent) => {
      over = e.pointerType === 'mouse' ? at(e) : null;
      box.style.cursor = over ? 'pointer' : '';
    };
    const onOut = () => { over = null; };
    const onUp = (e: PointerEvent) => {
      const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10;
      down = null;
      const p = tap && !(e.target as Element).closest('a, button') ? at(e) : null;
      if (!p) return;
      // the first pad brings the sound; switched off by hand, it stays off
      if (!own) setSound(true);
      own = true;
      const on = (beat[p.sound][p.step] = !beat[p.sound][p.step]);
      if (!on) return;
      strike(p.sound, p.step, now(), 2);
      if (sound) kit?.play(p.sound, p.step);
    };
    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerleave', onOut);
    box.addEventListener('pointerup', onUp);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      box.removeEventListener('pointerdown', onDown);
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerleave', onOut);
      box.removeEventListener('pointerup', onUp);
    };
  });
</script>

<section class="finale" class:holds aria-labelledby="finale-title" bind:this={track}>
  <div class="pin" bind:this={pin}>
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <h2 id="finale-title">{tl('Ready when you are')}</h2>
    <div class="stage" bind:this={stage} style:--d="{Math.round(r * HOLE * 1.72)}px">
      <a class="open" href={APP_HASH} bind:this={button}>{tl('Open Groove')}<span aria-hidden="true">→</span></a>
    </div>
    {#if !reduced.current}
      <p class="say">
        <span>{own ? tl('That is your beat now') : tl('Tap the pads: the beat is yours')}</span>
        <button aria-pressed={sound} onclick={() => setSound(!sound)}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6h2.5L8 3v10L4.5 10H2z" />{#if sound}<path class="l" d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.4 6.4 0 0 1 0 9" />{:else}<path class="l" d="M10.5 6l4 4M14.5 6l-4 4" />{/if}</svg>
          {sound ? tl('Sound on') : tl('Sound off')}
        </button>
      </p>
    {/if}
  </div>
</section>

<style>
  .holds { height: 160svh; }
  .pin { position: relative; width: 100vw; margin-inline: calc(50% - 50vw); height: 100svh; min-height: 300px; overflow: hidden; display: flex; flex-direction: column; align-items: center; gap: var(--s-3); padding: var(--s-6) var(--pad) calc(60px + max(12px, env(safe-area-inset-bottom))); box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  .holds .pin { position: sticky; top: 0; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  h2 { position: relative; flex: none; margin: 0; font: 700 clamp(26px, 4vw, 44px)/1.1 var(--mono); letter-spacing: -0.03em; text-align: center; }
  .stage { flex: 1 1 auto; min-height: 0; width: 100%; display: grid; place-items: center; }
  .open { position: relative; display: grid; place-items: center; align-content: center; gap: 2px; width: var(--d); height: var(--d); padding: 8px; box-sizing: border-box; border-radius: 50%; background: var(--accent); color: var(--on-accent); font: 700 clamp(14px, calc(var(--d) * .115), 26px)/1.15 var(--mono); letter-spacing: -0.02em; text-align: center; text-decoration: none; box-shadow: 0 0 60px color-mix(in srgb, var(--accent) 45%, transparent); transition: box-shadow .2s ease, filter .2s ease; }
  .open:hover { filter: brightness(1.08); box-shadow: 0 0 90px color-mix(in srgb, var(--accent) 75%, transparent); }
  .open span { font-size: 1.5em; line-height: 1; }
  .say { position: relative; flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--s-3); margin: 0; font-size: 14px; color: var(--text-2); text-align: center; }
  .say button { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 var(--s-2); background: none; border: 0; font: 600 13px var(--mono); color: var(--text-1); }
  .say svg { fill: currentColor; } .say .l { fill: none; stroke: var(--accent); stroke-width: 1.6; stroke-linecap: round; }
  @media (max-height: 720px) { .pin { gap: var(--s-1); padding-top: var(--s-4); } }
  @media (max-height: 499px) { h2 { font-size: 20px; } .pin { gap: 0; padding-top: var(--s-2); } .say button { min-height: 32px; } }
</style>
