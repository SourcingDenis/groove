<script lang="ts">
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import { Loudness, type Verdict } from '../engine/scope';
  import type { Store } from '../store/store';
  import Help from './Help.svelte';
  import Sign from './Sign.svelte';
  import Balance from './Balance.svelte';
  import type { Project } from '../model';
  import { autoMix, mixing } from './mixHelp.svelte';

  let { project, store, engine, playing, onFill }: { project: Project; store: Store; engine: Engine; playing: boolean; onFill?: (track: number, scene: number) => void } = $props();

  let checking = $state(false);

  let canvas: HTMLCanvasElement;
  const loud = new Loudness();
  let now = $state(-Infinity);
  let whole = $state(-Infinity);
  let verdict = $state<Verdict | null>(null);
  const say = (v: number) => (Number.isFinite(v) && v > -70 ? v.toFixed(1).replace('-', '−') : '–');
  const WORDS: Record<Verdict, string> = {
    boom: 'Too much low end: turn the bass or the kick down, or shorten them.',
    hot: 'The master is squeezed hard: turn the tracks down a little.',
    thin: 'Hardly any lows. Fine for a break; a drop wants a kick or a bass.',
    fine: 'The lows and the level are in order.',
  };
  // a new start is a new measurement
  $effect(() => { if (playing) { loud.reset(); verdict = null; now = whole = -Infinity; } });

  const [LO, HI] = [25, 16000];
  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    let raf = 0, last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const r = engine.scope();
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      const css = getComputedStyle(canvas);
      const x = (hz: number) => (Math.log(hz / LO) / Math.log(HI / LO)) * w;
      ctx.fillStyle = css.getPropertyValue('--border');
      for (const hz of [120, 1000, 6000]) ctx.fillRect(Math.round(x(hz)), 0, dpr, h);
      if (!r) return;
      // tilted by 3 dB an octave: a balanced mix then draws a level line, not a slope
      const step = r.hz / 2 / r.spectrum.length;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let px = 0; px <= w; px += 2 * dpr) {
        const f0 = LO * Math.pow(HI / LO, px / w), f1 = LO * Math.pow(HI / LO, (px + 2 * dpr) / w);
        const a = Math.max(1, Math.floor(f0 / step)), b = Math.min(r.spectrum.length - 1, Math.max(a, Math.floor(f1 / step)));
        let top = -140;
        for (let i = a; i <= b; i++) top = Math.max(top, r.spectrum[i]);
        const db = top + 3 * Math.log2(f0 / 1000);
        ctx.lineTo(px, h - Math.max(0, Math.min(1, (db + 90) / 70)) * h);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = css.getPropertyValue(verdict === 'boom' ? '--danger' : '--text-1');
      ctx.globalAlpha = 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (playing && t - last >= 100) {
        // a stalled tab must not stretch the clock: at most one reading a time
        last = t - last > 200 ? t : last + 100;
        loud.add(r.power, r.low);
        now = loud.now;
        whole = loud.whole;
        verdict = loud.verdict(engine.master().reduction);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
  const fresh = $derived(mixing.done && mixing.done.stamp === store.undoStamp ? mixing.done.text : null);
</script>

<div class="mixhelp">
  <div class="row">
    <button class="go" disabled={mixing.busy} aria-busy={mixing.busy} onclick={() => autoMix(store)}>{#if mixing.busy}<Sign name="faders" size={18} plain />&nbsp;{/if}{mixing.busy ? tl('Listening…') : tl('Balance the mix')}</button>
    <button class:sel={checking} aria-expanded={checking} onclick={() => (checking = !checking)}>{tl('What is missing')}</button>
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <div class="num" title={tl('Loudness of the last three seconds')}><b>{say(now)}</b><small>LUFS</small></div>
    <div class="num" title={tl('Loudness since the start')}><b>{say(whole)}</b><small>{tl('whole')}</small></div>
    <Help text={tl('Balance the mix listens to every track alone, sets the faders, cuts lows nobody needs and lets the kick push the bass aside. Undo takes it all back. The curve is the spectrum of the mix, lows on the left. Streaming services play music at about −14 LUFS.')} article="mixer" />
  </div>
  <p class:bad={verdict === 'boom' || verdict === 'hot'} aria-live="polite">{verdict ? tl(WORDS[verdict]) : tl('Press ▶ to see how loud the mix is and whether the lows are in order.')}</p>
  {#if fresh}<p class="did">{fresh.join(' · ')}</p>{/if}
  {#if checking}<Balance {project} {store} {onFill} />{/if}
</div>

<style>
  .mixhelp { background: var(--surface-1); border-radius: var(--r-panel); padding: 6px 8px; display: flex; flex-direction: column; gap: 4px; }
  .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .go { background: var(--on); color: var(--on-text); }
  canvas { flex: 1 1 140px; min-width: 120px; height: 56px; background: var(--canvas); border-radius: var(--r-ctl); }
  .num { display: flex; flex-direction: column; align-items: center; min-width: 48px; }
  .num b { font-variant-numeric: tabular-nums; }
  .num small { color: var(--text-2); font-size: var(--fs-label); }
  p { margin: 0; font-size: var(--fs-label); color: var(--text-2); min-height: 1.3em; }
  .bad { color: var(--danger); }
</style>
