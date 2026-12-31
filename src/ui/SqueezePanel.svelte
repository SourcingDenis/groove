<script lang="ts">
  /** The clean compressor at work: the sound as it passes, what is taken away from it, and the law it follows. */
  import { defOf } from '../devices';
  import type { Engine } from '../engine/engine';
  import { tl } from '../i18n.svelte';
  import { reduction } from '../squeeze';
  import { clamp, travel } from './range';

  interface Props { engine: Engine; track: number; id: string; params: Record<string, number>; on: boolean; onSet: (values: Record<string, number>) => void }
  let { engine, track, id, params, on, onSet }: Props = $props();

  const W = 300, H = 120, FLOOR = -60, POINTS = 150;
  /** the cut is drawn larger than the sound: half the height is 15 dB */
  const CUT = 30;
  const y = (db: number) => (clamp(db, FLOOR, 0) / FLOOR) * H;
  const THR = defOf('comp').params.find((p) => p.key === 'threshold')!;

  let past = $state.raw<[number, number][]>([]);
  $effect(() => {
    const tap = engine.squeezeOf(track, id);
    let frame = 0;
    const paint = () => {
      frame = requestAnimationFrame(paint);
      if (document.hidden) return;
      const news = tap.read();
      if (news.length) past = [...past, ...news].slice(-POINTS);
    };
    frame = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(frame); tap.stop(); past = []; };
  });
  const px = (i: number) => (W - ((past.length - 1 - i) / (POINTS - 1)) * W).toFixed(1);
  const line = (f: (p: [number, number]) => number) => past.map((p, i) => `${i ? 'L' : 'M'}${px(i)} ${f(p).toFixed(1)}`).join('');
  const sound = $derived(past.length > 1 ? `${line((p) => y(p[0]))}L${W} ${H}L${px(0)} ${H}Z` : '');
  const cut = $derived(past.length > 1 ? line((p) => Math.min(H, (p[1] / CUT) * H)) : '');
  /** the deepest of the last half second: a number that can be read */
  const deepest = $derived(on ? past.slice(-25).reduce((m, p) => Math.max(m, p[1]), 0) : 0);
  const now = $derived(past.at(-1)?.[0] ?? FLOOR);

  const out = (db: number) => db - reduction(db, params.threshold, params.ratio, params.knee);
  const law = $derived(Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${i * 2} ${y(out(FLOOR + i)).toFixed(1)}`).join(''));

  // --- up and down anywhere: the threshold ---
  let drag: { id: number; at: number; v: number } | null = null;
  function down(e: PointerEvent) {
    if (drag || e.button > 0) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, at: e.clientY, v: params.threshold };
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== drag?.id) return;
    drag.v = clamp(drag.v + travel(drag.at - e.clientY, (e.currentTarget as Element).getBoundingClientRect().height, -FLOOR, e.shiftKey), THR.min, THR.max);
    drag.at = e.clientY;
    onSet({ threshold: drag.v });
  }
  function up(e: PointerEvent) { if (e.pointerId === drag?.id) drag = null; }
</script>

<!-- the slider below does the same for the keyboard -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="squeeze" class:idle={!on} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
  <svg class="past" viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label={tl('The sound as it passes, and how much is taken away')}>
    <path class="sound" d={sound} />
    <path class="thr" d="M0 {y(params.threshold)}H{W}" />
    <path class="cut" d={cut} />
  </svg>
  <svg class="law" viewBox="0 0 120 {H}" preserveAspectRatio="none" role="img" aria-label={tl('How loud it goes in, and how loud it comes out')}>
    <path class="even" d="M0 {H}L120 0" />
    <path class="thr" d="M{120 - y(params.threshold)} 0V{H}" />
    <path class="cut" d={law} />
  </svg>
  {#if past.length && now > FLOOR && Math.round(params.key) === 0}<i style:left={`calc(100% - (100% - 4px) / 3.5 * ${y(now) / 120})`} style:top={`${(y(out(now)) / H) * 100}%`}></i>{/if}
  <output>{deepest < 0.05 ? '0' : `−${deepest.toFixed(1)}`} dB</output>
</div>

<style>
  .squeeze { position: relative; display: grid; grid-template-columns: 2.5fr 1fr; gap: 4px; height: 120px; touch-action: none; user-select: none; -webkit-user-select: none; cursor: ns-resize; }
  svg { width: 100%; height: 100%; min-height: 0; background: var(--canvas); border-radius: var(--r-ctl); overflow: hidden; }
  path { fill: none; vector-effect: non-scaling-stroke; }
  .sound { fill: rgba(255, 255, 255, .18); }
  .thr { stroke: rgba(255, 255, 255, .5); stroke-dasharray: 3 4; }
  .even { stroke: rgba(255, 255, 255, .16); }
  .cut { stroke: var(--c, #ececee); stroke-width: 2.5; }
  .idle .cut { opacity: .35; }
  i { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: #fff; pointer-events: none; }
  /* the screen is dark in both themes */
  output { position: absolute; left: 6px; bottom: 4px; color: #ececee; font: 600 var(--fs-label) var(--mono); padding: 1px 5px; border-radius: 4px; background: rgba(0, 0, 0, .65); pointer-events: none; }
</style>
