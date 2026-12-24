<script lang="ts" module>
  /** strokes are told apart by number, across pads: each is its own undo step */
  let strokes = 0;
</script>

<script lang="ts">
  /** The wave under the finger: draw one cycle, bend it, raise its harmonics or shape it with two knobs at once. Below runs what is heard. */
  import { onMount } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { bend, fitted, partials, smooth, steadyStart, strength, stroke, withPartial } from '../engine/drawn';
  import { synthSpec, type SynthCfg } from '../engine/synth';
  import { tl } from '../i18n.svelte';
  import type { VoiceConfig } from '../presets';
  import { bag, PAIRS, reading, sayValue, sections, turned, waveFrames, wavePoints, withWave } from '../synthpanel';

  interface Props {
    cfg: VoiceConfig;
    engine: Engine;
    index: number;
    /** the notes the pad holds while a finger is on it and nothing plays */
    notes: () => number[];
    /** a new patch under an undo key; `hear`: the pad does not sound by itself */
    put: (next: VoiceConfig, key: string, hear: boolean) => void;
    /** everything put so far is in the instrument now */
    flush: () => void;
  }
  let { cfg, engine, index, notes, put, flush }: Props = $props();

  type Mode = 'draw' | 'bend' | 'bars' | 'shape';
  const MODES: { id: Mode; label: string; hint: string }[] = [
    { id: 'draw', label: 'Draw', hint: 'Draw one cycle of the wave' },
    { id: 'bend', label: 'Bend', hint: 'Pull the wave up or down, gently' },
    { id: 'bars', label: 'Harmonics', hint: 'Low tones on the left, high on the right' },
    { id: 'shape', label: 'Shape', hint: 'Two knobs under one finger' },
  ];
  let mode = $state<Mode>('draw');
  let pair = $state(0);
  const axes = $derived(PAIRS[pair]);
  const say = (k: string) => sayValue(reading(cfg, k).value, sections(cfg).flatMap((s) => s.knobs).find((n) => n.key === k)?.show ?? 'pct');
  const BARS = 24, RANGE = 48;

  /** the points while a finger works on them, finer than the patch keeps */
  let work = $state.raw<number[] | null>(null);
  const points = $derived(work ?? wavePoints(cfg));
  const frames = $derived(mode === 'shape' ? waveFrames(synthSpec(cfg as SynthCfg), 7) : []);

  // --- the finger ---
  let finger = -1;
  let start = { points: [] as number[], x: 0, y: 0, top: 1 };
  let last = { x: 0, y: 0 };
  let key = '';
  let touch = $state.raw<{ x: number; y: number } | null>(null);
  const LANE = 0.76; // the pad; the rest is the sound itself
  function at(e: PointerEvent) {
    const r = canvas!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / (r.height * LANE))) };
  }
  const level = (y: number) => (0.5 - y) * 2.2; // a little beyond the edge is the top
  function down(e: PointerEvent) {
    if (finger >= 0 || e.button > 0) return;
    e.preventDefault();
    finger = e.pointerId;
    canvas!.setPointerCapture(e.pointerId);
    key = `${mode === 'shape' ? 'shape' : 'drawn'}:${++strokes}`;
    const p = at(e);
    start = { points, ...p, top: Math.max(1e-3, ...strength(partials(points))) };
    last = p;
    move(e);
    flush();
    if (!engine.isPlaying) hold();
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    for (const one of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) follow(at(one));
    if (mode === 'shape') put(turned(turned(cfg, axes.x, last.x), axes.y, 1 - last.y), key, false);
    else if (work) put(withWave(cfg, mode === 'bars' ? fitted(work) : work), key, false);
    keep();
  }
  function follow(p: { x: number; y: number }) {
    const base = work ?? start.points;
    if (mode === 'draw') work = stroke(base, { x: last.x, y: level(last.y) }, { x: p.x, y: level(p.y) });
    else if (mode === 'bend') work = bend(start.points, start.x, (start.y - p.y) * 1.1);
    else if (mode === 'bars') {
      // a fast finger passes over bars: they get its height too
      const bar = (x: number) => Math.min(BARS, 1 + Math.floor(x * BARS));
      const [a, b] = [bar(last.x), bar(p.x)];
      let next = base;
      for (let k = 0; k <= Math.abs(b - a); k++) {
        const y = a === b ? p.y : last.y + ((p.y - last.y) * k) / Math.abs(b - a);
        next = withPartial(next, a + Math.sign(b - a) * k, y > 0.97 ? 0 : start.top * Math.pow(10, (-y * RANGE) / 20));
      }
      work = next;
    }
    last = p;
    touch = p;
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== finger) return;
    end();
  }
  function end() {
    finger = -1;
    flush();
    work = null;
    touch = null;
    if (held) engine.noteOff(held);
    held = null;
  }

  // With nothing playing the sound is held for as long as the finger is down. A drawn wave changes inside the note; what a
  // note takes only at its start is heard by striking it again, not too often.
  let held: ReturnType<Engine['noteOn']> | null = null;
  let struck = 0;
  function hold() {
    if (held) engine.noteOff(held);
    held = engine.noteOn(index, notes(), 0.8);
    struck = performance.now();
  }
  function keep() {
    if (!held) return;
    if (!engine.noteKept(index, held) || (mode === 'shape' && performance.now() - struck > 240)) hold();
  }

  function soften() {
    put(withWave(cfg, fitted(smooth(smooth(points)))), `drawn:${++strokes}`, true);
    flush();
  }

  // --- the picture ---
  let canvas: HTMLCanvasElement | undefined = $state();
  const colour = () => getComputedStyle(canvas!).color;
  function paint(g: CanvasRenderingContext2D, W: number, H: number, c: string, dim: string) {
    const L = H * LANE;
    const y = (v: number) => L / 2 - (v / 2.2) * L;
    const curve = (n: number, f: (i: number) => number, width: number, alpha: number) => {
      g.globalAlpha = alpha;
      g.lineWidth = width;
      g.beginPath();
      for (let i = 0; i <= n; i++) g.lineTo((i / n) * W, f(i));
      g.stroke();
    };
    g.clearRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.strokeStyle = dim;
    curve(1, () => (mode === 'bars' ? L - 1 : L / 2), 1, 0.35);
    curve(1, () => L, 1, 0.5);
    for (let i = 1; i < 4; i++) { g.globalAlpha = 0.18; g.beginPath(); g.moveTo((i * W) / 4, 0); g.lineTo((i * W) / 4, L); g.stroke(); }
    g.strokeStyle = g.fillStyle = c;
    if (mode === 'bars') {
      const s = strength(partials(points));
      const top = work ? start.top : Math.max(1e-3, ...s);
      const w = W / BARS;
      for (let n = 1; n <= BARS; n++) {
        const h = Math.min(1, Math.max(0, 1 + (20 * Math.log10(s[n] / top + 1e-9)) / RANGE)) * (L - 6);
        g.globalAlpha = touch && Math.floor(touch.x * BARS) === n - 1 ? 1 : 0.7;
        g.fillRect((n - 1) * w + 1.5, L - 1 - Math.max(2, h), w - 3, Math.max(2, h));
      }
      // the wave they add up to
      g.strokeStyle = dim;
      const f = fitted(points);
      curve(64, (i) => y(f[i % 64]), 1.5, 0.9);
      g.strokeStyle = c;
    } else if (mode === 'shape') {
      frames.forEach((f, n) => curve(f.length - 1, (i) => y(Math.max(-1.1, Math.min(1.1, f[i]))), n ? 1 : 2.5, n ? 0.5 - n * 0.06 : 1));
      const [px, py] = [reading(cfg, axes.x).at * W, (1 - reading(cfg, axes.y).at) * L];
      g.globalAlpha = 0.5;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(px, 0); g.lineTo(px, L); g.moveTo(0, py); g.lineTo(W, py); g.stroke();
      g.globalAlpha = 1;
      g.beginPath(); g.arc(Math.min(W - 9, Math.max(9, px)), Math.min(L - 9, Math.max(9, py)), 8, 0, 7); g.fill();
    } else {
      // the pure tones the wave is made of, the strongest five
      const p = partials(points);
      const s = strength(p);
      s.map((v, n) => ({ v, n })).sort((a, b) => b.v - a.v).slice(0, 5).filter((o) => o.v > 0.02)
        .forEach(({ n }) => curve(128, (i) => y(p.sin[n] * Math.sin((2 * Math.PI * n * i) / 128) + p.cos[n] * Math.cos((2 * Math.PI * n * i) / 128)), 1, 0.35));
      curve(64, (i) => y(points[i % 64]), 3, 1);
      if (touch) { g.globalAlpha = 0.25; g.beginPath(); g.arc(touch.x * W, touch.y * L, 22, 0, 7); g.fill(); }
    }
    const live = engine.traceOf(index);
    if (live) {
      const from = steadyStart(live);
      const n = live.length / 2 - 8;
      let peak = 0;
      for (const v of live) peak = Math.max(peak, Math.abs(v));
      const half = (H - L) / 2;
      curve(n, (i) => L + half - (live[from + i] / Math.max(0.05, peak)) * (half - 3), 1.5, peak > 0.002 ? 1 : 0.4);
    }
    g.globalAlpha = 1;
  }
  onMount(() => {
    const g = canvas!.getContext('2d')!;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const r = canvas!.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !r.width) return;
      const k = Math.min(2, devicePixelRatio);
      const [w, h] = [Math.round(r.width * k), Math.round(r.height * k)];
      if (canvas!.width !== w || canvas!.height !== h) [canvas!.width, canvas!.height] = [w, h];
      g.setTransform(k, 0, 0, k, 0, 0);
      paint(g, r.width, r.height, colour(), getComputedStyle(canvas!).outlineColor);
    };
    tick();
    return () => { cancelAnimationFrame(frame); if (finger >= 0) end(); engine.untrace(); };
  });
</script>

<section class="wave">
  <div class="modes" role="group" aria-label={tl('Wave pad')}>
    {#each MODES as m (m.id)}<button class:sel={mode === m.id} aria-pressed={mode === m.id} onclick={() => (mode = m.id)}>{tl(m.label)}</button>{/each}
  </div>
  <div class="pad">
    <!-- the oscillator buttons and knobs below do what a keyboard can -->
    <canvas bind:this={canvas} class:pull={mode === 'bend'} aria-label={tl('Wave pad')} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></canvas>
    <small class="live">{tl('What you hear')}</small>
  </div>
  <div class="foot">
    {#if mode === 'shape'}
      {#each PAIRS as p, i (p.x)}<button class:sel={pair === i} aria-pressed={pair === i} onclick={() => (pair = i)}>{tl(p.label[0])} × {tl(p.label[1])}</button>{/each}
      <small class="hint">→ {tl(axes.label[0])} {say(axes.x)} · ↑ {tl(axes.label[1])} {say(axes.y)}</small>
    {:else}
      <small class="hint">{tl(MODES.find((m) => m.id === mode)!.hint)}</small>
      <button onclick={soften} disabled={!bag(cfg).drawn}>{tl('Smooth')}</button>
    {/if}
  </div>
</section>

<style>
  .wave { display: flex; flex-direction: column; gap: 6px; }
  .modes { display: flex; padding: 2px; border-radius: var(--r-ctl); background: var(--surface-0); border: 1px solid var(--divider); }
  .modes button { flex: 1 1 auto; min-width: 0; border: 0; background: transparent; color: var(--text-2); padding: 0 6px; }
  .modes button.sel { background: var(--c); color: var(--on-track); font-weight: 600; }
  .pad { position: relative; }
  /* the outline colour is only read by the picture, for its thin lines */
  canvas { display: block; width: 100%; height: clamp(190px, 58cqw, 300px); color: var(--c); outline: 0 solid var(--text-2); background: var(--canvas); border: 1px solid var(--divider); border-radius: var(--r-ctl); touch-action: none; cursor: crosshair; user-select: none; -webkit-user-select: none; }
  .pull { cursor: ns-resize; }
  .live { position: absolute; left: 8px; bottom: 4px; padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--canvas) 75%, transparent); color: var(--text-2); pointer-events: none; font-size: var(--fs-caption); }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .foot button { flex: 0 1 auto; padding: 0 10px; }
  .foot .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .hint { flex: 1 1 140px; color: var(--text-2); }
</style>
