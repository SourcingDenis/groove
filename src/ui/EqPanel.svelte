<script lang="ts">
  /** EQ Eight: the curve with its eight handles over the live spectrum, and the settings of the band in hand. */
  import { defOf, formatParam, fromSlider, toSlider, type ParamDef } from '../devices';
  import type { Engine } from '../engine/engine';
  import { bandsOf, dbY, DB_SPAN, EQ_LABELS, EQ_TYPES, eqDb, freqX, handleDb, handleSets, hasGain, hasQ, isDynamic, xFreq, yDb, type EqBand, type EqType } from '../eq';
  import { tl } from '../i18n.svelte';
  import { clamp, doublePress, travel } from './range';

  interface Props {
    engine: Engine;
    track: number;
    /** the device; null before the track has one, when the spectrum is of the whole chain */
    id: string | null;
    params: Record<string, number>;
    on: boolean;
    onSet: (values: Record<string, number>) => void;
  }
  let { engine, track, id, params, on, onSet }: Props = $props();

  const DEF = defOf('eq8').params;
  const defs = (key: string) => DEF.find((p) => p.key === key)!;
  const OUT = defs('out');
  const bands = $derived(bandsOf(params));
  let sel = $state(1);
  const band = $derived(bands[sel - 1]);
  const knobs = $derived([
    { p: defs(`freq${sel}`), shown: true },
    { p: defs(`gain${sel}`), shown: hasGain(band.type) },
    { p: defs(`q${sel}`), shown: hasQ(band.type) },
  ]);

  const W = 1000, H = 400;
  const LINES = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const WORDS: [number, string][] = [[100, '100'], [1000, '1k'], [10000, '10k']];
  const POINTS = 240;
  const draw = (of: EqBand[]) => {
    let d = '';
    for (let i = 0; i <= POINTS; i++) {
      const db = eqDb(of, xFreq(i / POINTS)) + params.out;
      // far below the picture is as good as gone; a finite line keeps the drawing simple
      d += `${i ? 'L' : 'M'}${((i / POINTS) * W).toFixed(1)} ${(dbY(clamp(db, -60, 60)) * H).toFixed(1)}`;
    }
    return d;
  };
  const curve = $derived(draw(bands));

  // --- bands that move by themselves ---
  const moving = $derived(on && bands.some(isDynamic));
  /** as far as they can go */
  const limit = $derived(moving ? draw(bands.map((b) => (isDynamic(b) ? { ...b, gain: b.gain + b.dyn } : b))) : '');
  /** where they are now */
  let live = $state('');
  let level = $state<number | null>(null);
  const DYN = $derived(defs(`dyn${sel}`)), BY = $derived(defs(`by${sel}`)), THR = $derived(defs(`thr${sel}`));

  // --- one band alone: with the button, or while a handle is held down ---
  let alone = $state(false), held = $state(false);
  const heard = $derived(id && on && band.on && (alone || held) ? sel : 0);

  /** small pictures of the shapes, 24 x 16 */
  const SHAPES: Record<EqType, string> = {
    lowcut48: 'M6 15L9 5H22', lowcut12: 'M2 15Q8 5 14 5H22', lowshelf: 'M2 12H7Q11 12 12 8T17 4H22', peak: 'M2 12H6Q10 12 12 3Q14 12 18 12H22',
    notch: 'M2 4H8Q11 4 12 14Q13 4 16 4H22', highshelf: 'M2 4H7Q11 4 12 8T17 12H22', highcut12: 'M2 5H10Q16 5 22 15', highcut48: 'M2 5H15L18 15',
  };

  // --- the spectrum behind the curve ---
  let spectrum = $state('');
  /** dBFS at the bottom and the top of the picture; music falls about 4.5 dB an octave, so the picture is tilted to stand level */
  const LOW = -90, HIGH = -18, TILT = 4.5;
  $effect(() => {
    const tap = engine.spectrumOf(track, id);
    const ears = engine.bandsOf(track, id);
    let frame = 0;
    const paint = () => {
      frame = requestAnimationFrame(paint);
      if (document.hidden) return;
      const at = ears.read();
      ears.listen(heard);
      live = moving && at.length ? draw(bands.map((b) => { const m = at.find((x) => x.n === b.n); return m ? { ...b, gain: b.gain + m.gain } : b; })) : '';
      level = at.find((x) => x.n === sel)?.level ?? null;
      const now = tap.read();
      if (!now) { spectrum = ''; return; }
      const per = now.hz / 2 / now.bins.length;
      let d = `M0 ${H}`;
      const N = 160;
      for (let i = 0; i <= N; i++) {
        const [a, b] = [xFreq((i - 0.5) / N) / per, xFreq((i + 0.5) / N) / per];
        let db = -Infinity;
        if (b - a < 1) {
          // several points inside one bin: a straight line between its neighbours
          const at = (a + b) / 2, k = Math.floor(at);
          db = now.bins[k] + (now.bins[Math.min(now.bins.length - 1, k + 1)] - now.bins[k]) * (at - k);
        } else for (let k = Math.floor(a); k < Math.min(b, now.bins.length); k++) db = Math.max(db, now.bins[k]);
        const v = (db + TILT * Math.log2(xFreq(i / N) / 1000) - LOW) / (HIGH - LOW);
        d += `L${((i / N) * W).toFixed(1)} ${((1 - clamp(Number.isFinite(v) ? v : 0, 0, 1)) * H).toFixed(1)}`;
      }
      spectrum = `${d}L${W} ${H}Z`;
    };
    frame = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(frame); tap.stop(); ears.stop(); spectrum = live = ''; };
  });

  // --- the handles ---
  let pad: HTMLDivElement;
  const REACH = 32, STILL = 3, HOLD = 350;
  let holding: ReturnType<typeof setTimeout> | undefined;
  const letGo = () => { clearTimeout(holding); held = false; };
  $effect(() => letGo);
  const isDouble = doublePress();
  let drag: { id: number; n: number; x: number; y: number; fx: number; db: number; q: number; moved: boolean; /** it was off: it is meant to be heard now */ wake: boolean } | null = null;
  const place = (b: EqBand) => ({ x: freqX(b.freq), y: dbY(handleDb(b)) });

  /** The handle under the pointer: of two at one place, the one in hand, then one that is on. */
  function nearest(e: PointerEvent): EqBand | null {
    const r = pad.getBoundingClientRect();
    let best: EqBand | null = null, score = Infinity;
    for (const b of bands) {
      const at = place(b);
      const d = Math.hypot(e.clientX - r.left - at.x * r.width, e.clientY - r.top - at.y * r.height);
      const s = d + (b.n === sel ? 0 : b.on ? 6 : 12);
      if (d <= REACH && s < score) { best = b; score = s; }
    }
    return best;
  }
  const flip = (n: number) => onSet({ [`on${n}`]: bands[n - 1].on ? 0 : 1 });
  function down(e: PointerEvent) {
    if (drag || e.button > 0) return;
    const b = nearest(e);
    if (!b) return;
    e.preventDefault();
    pad.focus({ preventScroll: true });
    sel = b.n;
    if (isDouble(b.n, e.timeStamp, e.clientX, e.clientY)) { flip(b.n); return; }
    pad.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, n: b.n, x: e.clientX, y: e.clientY, fx: freqX(b.freq), db: handleDb(b), q: b.q, moved: false, wake: !b.on };
    letGo();
    // held still for a moment: only this band is heard until it is let go, also while it moves
    holding = setTimeout(() => { held = true; }, HOLD);
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < STILL) return;
    if (!drag.moved && !held) clearTimeout(holding);
    drag.moved = true;
    const r = pad.getBoundingClientRect();
    const { type } = bands[drag.n - 1];
    drag.fx = clamp(drag.fx + travel(e.clientX - drag.x, r.width, 1, e.shiftKey), 0, 1);
    const up = travel(drag.y - e.clientY, r.height, 2 * DB_SPAN, e.shiftKey);
    [drag.x, drag.y] = [e.clientX, e.clientY];
    const set: Record<string, number> = { [`freq${drag.n}`]: xFreq(drag.fx) };
    if (e.altKey && hasQ(type)) {
      drag.q = clamp(drag.q * 10 ** (up / 20), 0.1, 18);
      set[`q${drag.n}`] = drag.q;
    } else {
      const top = hasGain(type) ? defs(`gain${drag.n}`).max : DB_SPAN;
      drag.db = clamp(drag.db + up, -top, top);
      for (const [k, v] of Object.entries(handleSets(type, drag.db))) set[`${k}${drag.n}`] = v;
    }
    if (drag.wake) set[`on${drag.n}`] = 1;
    onSet(set);
  }
  function up(e: PointerEvent) { if (e.pointerId === drag?.id) { drag = null; letGo(); } }

  const turnQ = (by: number) => { if (hasQ(band.type)) onSet({ [`q${sel}`]: clamp(band.q * by, 0.1, 18) }); };
  $effect(() => {
    // added by hand: the page must not scroll under the wheel
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || !hasQ(band.type)) return;
      e.preventDefault();
      turnQ(Math.exp(-clamp(e.deltaY, -100, 100) / 400));
    };
    pad.addEventListener('wheel', wheel, { passive: false });
    return () => pad.removeEventListener('wheel', wheel);
  });
  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const fine = e.shiftKey ? 0.1 : 1;
    const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const rise = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (/^[1-8]$/.test(e.key)) sel = +e.key;
    else if (side) onSet({ [`freq${sel}`]: clamp(Math.round(band.freq * 2 ** ((side * fine) / 6)) || 20, 20, 20000) });
    else if (rise) {
      const [k, v] = Object.entries(handleSets(band.type, handleDb(band) + rise * fine))[0];
      onSet({ [`${k}${sel}`]: v });
    } else if (e.key === 'Enter' || e.key === 'Delete' || e.key === 'Backspace') flip(sel);
    else return;
    e.preventDefault();
    e.stopPropagation(); // the same keys play notes and move the song
  }
  const says = (b: EqBand) => `${tl('Band')} ${b.n}, ${tl(EQ_LABELS[EQ_TYPES.indexOf(b.type)])}, ${formatParam(defs('freq1'), b.freq)}${hasGain(b.type) ? `, ${formatParam(defs('gain1'), b.gain)}` : ''}, ${b.on ? tl('On') : tl('Off')}`;
</script>

<div class="eq" class:idle={!on}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={pad} class="pad" role="application" tabindex="0" aria-label={`${tl('EQ curve')}. ${says(band)}`}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}
  >
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">
      {#each LINES as f}<path class="line" d="M{freqX(f) * W} 0V{H}" />{/each}
      {#each [-12, -6, 6, 12] as db}<path class="line" d="M0 {dbY(db) * H}H{W}" />{/each}
      <path class="line zero" d="M0 {H / 2}H{W}" />
      <path class="spectrum" d={spectrum} />
      <path class="under" d={`${curve}L${W} ${H / 2}L0 ${H / 2}Z`} />
      {#if limit}<path class="limit" d={limit} />{/if}
      <path class="curve" class:rest={live} d={curve} />
      {#if live}<path class="curve" d={live} />{/if}
    </svg>
    {#each WORDS as [f, word]}<small class="f" style:left={`${freqX(f) * 100}%`}>{word}</small>{/each}
    {#each [12, -12] as db}<small class="d" style:top={`${dbY(db) * 100}%`}>{db > 0 ? '+' : ''}{db}</small>{/each}
    {#each bands as b (b.n)}
      {@const at = place(b)}
      <b class:off={!b.on} class:sel={b.n === sel} style:left={`${at.x * 100}%`} style:top={`${at.y * 100}%`}>{b.n}</b>
    {/each}
  </div>

  <div class="bands" role="group" aria-label={tl('Bands')}>
    {#each bands as b (b.n)}
      <button class:sel={b.n === sel} class:off={!b.on} aria-pressed={b.n === sel} aria-label={says(b)} onclick={() => (sel = b.n)}>
        <span>{b.n}</span><svg viewBox="0 0 24 18" aria-hidden="true"><path d={SHAPES[b.type]} /></svg>
      </button>
    {/each}
  </div>

  <div class="top">
    <button class="power" class:on={band.on} aria-pressed={band.on} onclick={() => flip(sel)}>{tl('Band')} {sel}: {band.on ? tl('On') : tl('Off')}</button>
    <span>{tl(EQ_LABELS[EQ_TYPES.indexOf(band.type)])}</span>
    <button class="alone" class:on={alone} aria-pressed={alone} disabled={!id || !on || !band.on} title={tl('Hear only this band. Holding a handle does the same.')} onclick={() => (alone = !alone)}>{tl('Band alone')}</button>
  </div>
  <div class="shapes" role="group" aria-label={tl('Shape')}>
    {#each EQ_TYPES as t, i}
      <!-- a shape is chosen to be heard: it switches the band on -->
      <button class:sel={band.type === t} aria-pressed={band.type === t} title={tl(EQ_LABELS[i])} aria-label={tl(EQ_LABELS[i])} onclick={() => onSet({ [`type${sel}`]: i, [`on${sel}`]: 1 })}>
        <svg viewBox="0 0 24 18" aria-hidden="true"><path d={SHAPES[t]} /></svg>{#if t.endsWith('48') || t.endsWith('12')}<small>{t.slice(-2)}</small>{/if}
      </button>
    {/each}
  </div>

  {#snippet row(p: ParamDef, shown: boolean, meter = false)}
    <label class="row" class:none={!shown}>
      <span class="name">{tl(p.label)}</span>
      <span class="slide"><input
        type="range" min="0" max="1" step="0.001" disabled={!shown}
        data-reset={toSlider(p, p.def)} value={toSlider(p, params[p.key])}
        aria-label={p.band ? `${tl('Band')} ${p.band}: ${tl(p.label)}` : tl(p.label)}
        oninput={(e) => onSet({ [p.key]: fromSlider(p, +e.currentTarget.value) })}
      />{#if meter}<i class="level" style:width={`${level === null ? 0 : clamp((level - p.min) / (p.max - p.min), 0, 1) * 100}%`}></i>{/if}</span>
      <output>{shown ? (p.unit === 'x' ? params[p.key].toFixed(2) : formatParam(p, params[p.key])) : '–'}</output>
    </label>
  {/snippet}

  {#each knobs as k (k.p.key)}{@render row(k.p, k.shown)}{/each}
  {@render row(DYN, hasGain(band.type))}
  {#if hasGain(band.type) && band.dyn}
    <div class="row by" role="group" aria-label={tl(BY.label)}>
      <span class="name">{tl(BY.label)}</span>
      <div class="seg">
        {#each BY.options! as o, i}<button class:sel={band.kick === !!i} aria-pressed={band.kick === !!i} onclick={() => onSet({ [BY.key]: i })}>{tl(o)}</button>{/each}
      </div>
    </div>
    {#if !band.kick}{@render row(THR, true, true)}{/if}
  {/if}
  {@render row(OUT, true)}
</div>

<style>
  .eq { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .pad { position: relative; width: 100%; aspect-ratio: 2.1; min-height: 160px; max-height: min(340px, 52dvh); touch-action: none; user-select: none; -webkit-user-select: none; background: var(--canvas); border-radius: var(--r-ctl); overflow: hidden; }
  .pad:focus-visible { box-shadow: inset 0 0 0 2px var(--c, var(--text-1)); outline: none; }
  .pad svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  path { fill: none; vector-effect: non-scaling-stroke; }
  .line { stroke: rgba(255, 255, 255, .08); }
  .zero { stroke: rgba(255, 255, 255, .24); }
  .spectrum { fill: rgba(255, 255, 255, .16); }
  .under { fill: color-mix(in srgb, var(--c, #ececee) 20%, transparent); }
  .curve { stroke: var(--c, #ececee); stroke-width: 2.5; }
  .curve.rest { opacity: .45; stroke-width: 1.5; }
  .limit { stroke: var(--c, #ececee); stroke-width: 1.2; stroke-dasharray: 3 4; opacity: .7; }
  .idle .curve, .idle .under { opacity: .35; }
  /* the screen is dark in both themes */
  .pad small { position: absolute; font-size: var(--fs-caption); color: #adb0b7; pointer-events: none; }
  .f { bottom: 2px; transform: translateX(4px); }
  .d { left: 4px; transform: translateY(-50%); }
  .pad b { position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%; display: grid; place-items: center; background: var(--c, #ececee); color: var(--on-track); font: 700 var(--fs-caption) var(--mono); pointer-events: none; }
  .pad b.off { background: #060607; color: #adb0b7; box-shadow: inset 0 0 0 1.5px #6d7179; }
  .pad b.sel { z-index: 1; outline: 2px solid #fff; outline-offset: 2px; }
  .bands, .shapes { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
  .bands button, .shapes button { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 4px 0; line-height: 1.1; }
  .bands button { color: var(--c, var(--text-1)); font-size: var(--fs-label); }
  .bands .off { color: var(--text-2); }
  .bands .off svg { opacity: .5; }
  .bands .sel { box-shadow: inset 0 0 0 2px var(--c, var(--text-1)); }
  .bands svg, .shapes svg { width: 24px; height: 18px; max-width: 90%; }
  .bands path, .shapes path { stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .shapes button { min-height: 40px; }
  .shapes .sel { background: var(--on); color: var(--on-text); }
  .shapes small { font-size: var(--fs-caption); }
  .top { display: flex; align-items: center; gap: 10px; color: var(--text-2); }
  .alone { margin-left: auto; padding: 0 12px; }
  .alone.on { background: var(--on); color: var(--on-text); }
  .power { padding: 0 12px; }
  .power.on { background: var(--on); color: var(--on-text); }
  .row { display: grid; grid-template-columns: 6.5em 1fr 4.8em; align-items: center; gap: 8px; min-height: var(--ctl); }
  .row.by { grid-template-columns: 6.5em 1fr; }
  .by .seg { display: grid; grid-template-columns: 1fr 1fr; }
  .slide { position: relative; display: grid; min-width: 0; }
  /* how loud the band is now, on the scale of the threshold above it */
  .level { position: absolute; left: 0; bottom: 0; height: 3px; border-radius: 2px; background: var(--c, var(--text-1)); pointer-events: none; }
  .row.none { opacity: .4; }
  .name { font-size: var(--fs-body); color: var(--text-2); }
  output { text-align: right; }
</style>
