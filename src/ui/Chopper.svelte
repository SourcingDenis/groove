<script lang="ts">
  import { onMount } from 'svelte';
  import * as Tone from 'tone';
  import { unlock } from '../engine/context';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { newId, registerSample } from '../engine/samples';
  import { encodeWav } from '../export/wav';
  import { tl } from '../i18n.svelte';
  import { bankOf, CHOP_FX, chopSet, clampChop, MIN_CROP, PADS, renderChop, weave, type Chop, type ChopFx } from '../lab/chopper';
  import { newSeed } from '../lab/generate';
  import type { Project } from '../model';
  import { saveSample } from '../store/persist';
  import type { SliceHit, Store } from '../store/store';
  import { MAX_TRACKS } from '../tracks';
  import { banks, bankTrack } from './chopper.svelte';
  import Icon from './Icon.svelte';

  /** Sixteen small sounds out of one recording: hear them, crop them, and weave them into the beat that plays (lab/chopper.ts). */
  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    playing: boolean;
    pos: PlayPosition;
    onToggle: () => Promise<void>;
    onLoaded: () => void;
    /** the recording; the same array for as long as it is the same one */
    x: Float32Array;
    sampleRate: number;
    /** where in it there is something to chop, 0..1 */
    span: [number, number];
    name: string;
    /** the pads get their track at once, not with the first of them put into the beat: a new track stops the music for a moment */
    eager?: boolean;
  }
  let { project, store, engine, playing, pos, onToggle, onLoaded, x, sampleRate, span, name, eager = false }: Props = $props();

  const total = $derived(x.length / sampleRate);
  const track = $derived(bankTrack(project, x));
  /** the pads before they have a track */
  // svelte-ignore state_referenced_locally
  let loose = $state.raw<Chop[]>(chopSet(x, sampleRate, span, newSeed()));
  const chops = $derived(track >= 0 ? banks.get(project.tracks[track].sample!)!.chops : loose);
  let sel = $state(0);
  let busy = $state(false);
  let error = $state('');
  /** the crop as a finger holds it */
  let held = $state.raw<Chop | null>(null);
  const crop = $derived(held ?? chops[sel]);

  const scene = $derived(project.current);
  const row = $derived.by(() => {
    const pt = project.patterns[scene];
    return track < 0 || !pt ? [] : pt.steps[track].slice(0, Math.min(pt.length, pt.trackLen[track] ?? pt.length));
  });
  const used = $derived(Array.from({ length: PADS }, (_, i) => row.some((s) => s.on && s.notes[0] === i)));
  const count = $derived(used.filter(Boolean).length);

  // each sound is made once
  const made = new WeakMap<Chop, Float32Array<ArrayBuffer>>();
  function soundOf(c: Chop) {
    let s = made.get(c);
    if (!s) made.set(c, (s = renderChop(x, sampleRate, c)));
    return s;
  }
  function shape(c: Chop, n = 20) {
    const s = soundOf(c), per = s.length / n;
    return Array.from({ length: n }, (_, b) => { let m = 0; for (let i = Math.floor(b * per); i < (b + 1) * per; i += 2) m = Math.max(m, Math.abs(s[i] ?? 0)); return Math.min(1, m * 1.2); });
  }

  /** Puts these pads into the project. The music goes on, except when their track is new. */
  async function commit(next: Chop[], create = false): Promise<number> {
    if (track < 0 && !create) { loose = next; return -1; }
    const { x: sound, cuts } = bankOf(next.map(soundOf), sampleRate);
    const blob = encodeWav([sound], sampleRate);
    const id = newId();
    await registerSample(id, blob);
    await saveSample(id, blob);
    banks.set(id, { of: x, chops: next });
    const fresh = track < 0;
    const again = fresh && playing;
    if (again) await onToggle();
    const at = store.setBank(track, { id, name: `${name} · ${tl('Chops')}` }, cuts, { name: tl('Chops'), vol: -12, scene });
    if (at < 0) error = tl('Up to {n} tracks.', { n: MAX_TRACKS });
    onLoaded();
    engine.samplesReady();
    if (again) await onToggle();
    return at;
  }
  /** One change at a time: the next would be made of pads that are not there yet. */
  async function work(f: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try { await f(); } catch (e) { error = e instanceof Error && e.message ? e.message : tl('Could not read the audio'); } finally { busy = false; }
  }

  let node: AudioBufferSourceNode | null = null;
  function hush() { try { node?.stop(); } catch { /* it had ended */ } node = null; }
  async function hear(i: number, c = chops[i]) {
    hush();
    if (track >= 0 && c === chops[i] && !project.tracks[track].muted) { void engine.audition(track, [i]); return; }
    await unlock();
    const ctx = Tone.getContext().rawContext as unknown as AudioContext;
    const s = soundOf(c), buf = ctx.createBuffer(1, s.length, sampleRate), level = ctx.createGain();
    buf.copyToChannel(s, 0);
    level.gain.value = 0.5;
    node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(level).connect(ctx.destination);
    node.start();
  }
  function pick(i: number) {
    if (drag) return;
    sel = i;
    void hear(i);
  }
  const change = (patch: Partial<Chop>) => work(async () => {
    const i = sel, c = clampChop({ ...chops[i], ...patch }, total);
    await commit(chops.map((o, k) => (k === i ? c : o)));
    void hear(i, track < 0 ? c : chops[i]);
  });

  // --- into the beat ---
  function rhythm(pads: number[]) {
    const taken = row.map((s) => s.on && !pads.includes(s.notes[0]));
    return pads.map((slice) => {
      const hits: SliceHit[] = weave(soundOf(chops[slice]).length / sampleRate, row.length, taken, newSeed());
      for (const h of hits) taken[h.step] = true;
      return { slice, hits };
    });
  }
  const put = (pads: number[]) => work(async () => {
    const at = track < 0 ? await commit(chops, true) : track;
    if (at < 0) return;
    const w = rhythm(pads);
    if (w.every((s) => !s.hits.length)) { error = tl('No free steps left: take something out first.'); return; }
    store.setSliceHits(scene, at, w);
  });
  const takeOut = (pads: number[]) => track >= 0 && store.setSliceHits(scene, track, pads.map((slice) => ({ slice, hits: [] })));
  const some = <T,>(list: T[], n: number) => [...list].map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, v]) => v);
  /** Three at once, each from another row, so that they do not say the same thing. */
  function surprise() {
    const rows = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((k) => r * 4 + k).filter((i) => !used[i])).filter((r) => r.length);
    const pads = some(rows, 3).map((r) => some(r, 1)[0]);
    if (pads.length) { sel = pads[0]; void put(pads); }
  }
  const roll = () => work(async () => {
    const next = chopSet(x, sampleRate, span, newSeed(), chops.map((c, i) => (used[i] ? c : null)));
    await commit(next);
    if (used[sel]) sel = Math.max(0, used.indexOf(false));
    if (!playing) void hear(sel, track < 0 ? next[sel] : chops[sel]);
  });
  async function toggle() {
    if (!playing) store.setMode('session');
    await onToggle();
  }

  onMount(() => {
    // over whatever plays: a click on every pad would be late if it were made then
    chops.forEach(soundOf);
    if (eager && track < 0) void work(async () => { await commit(chops, true); });
    return hush;
  });

  // --- the crop ---
  let box = $state<HTMLDivElement>();
  let width = $state(0);
  let canvas = $state<HTMLCanvasElement>();
  type Grip = 'from' | 'to' | 'body';
  let drag = $state.raw<{ grip: Grip; id: number; at: number; was: Chop } | null>(null);
  const view = $derived.by(() => { const pad = 0.04 * (span[1] - span[0]); return { a: Math.max(0, span[0] - pad), b: Math.min(1, span[1] + pad) }; });
  const place = (v: number) => ((v - view.a) / (view.b - view.a)) * 100;
  const where = (e: PointerEvent) => { const r = box!.getBoundingClientRect(); return view.a + ((e.clientX - r.left) / r.width) * (view.b - view.a); };
  function shifted(c: Chop, grip: Grip, d: number): Chop {
    const least = MIN_CROP / total;
    if (grip === 'from') return clampChop({ ...c, from: Math.min(c.to - least, Math.max(0, c.from + d)) }, total);
    if (grip === 'to') return clampChop({ ...c, to: Math.max(c.from + least, c.to + d) }, total);
    const m = Math.min(1 - c.to, Math.max(-c.from, d));
    return { ...c, from: c.from + m, to: c.to + m };
  }
  function grab(e: PointerEvent, grip: Grip) {
    if (drag || busy) return;
    e.stopPropagation();
    drag = { grip, id: e.pointerId, at: where(e), was: chops[sel] };
    held = chops[sel];
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  /** a tap beside the crop brings it there */
  function jump(e: PointerEvent) {
    if (drag || busy) return;
    const c = chops[sel];
    void change(shifted(c, 'body', where(e) - (c.from + c.to) / 2));
  }
  function pull(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) held = shifted(drag.was, drag.grip, where(e) - drag.at);
  }
  function letGo(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const c = held, was = drag.was;
    drag = null;
    held = null;
    if (e.type !== 'pointerup' || !c) return;
    if (c.from === was.from && c.to === was.to) void hear(sel);
    else void change(c);
  }
  function nudge(e: KeyboardEvent, grip: Grip) {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    void change(shifted(chops[sel], grip, (d * (e.shiftKey ? 0.05 : 0.01)) / total));
  }
  const GRIPS: { id: 'from' | 'to'; label: string }[] = [{ id: 'from', label: 'Start of the crop' }, { id: 'to', label: 'End of the crop' }];

  $effect(() => {
    const { a, b } = view;
    const w = width, h = canvas?.clientHeight ?? 0;
    if (!canvas || !w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.floor(w / 5), len = x.length;
    const v = Array.from({ length: n }, (_, i) => {
      let m = 0;
      for (let k = Math.floor((a + ((b - a) * i) / n) * len); k < (a + ((b - a) * (i + 1)) / n) * len; k += 2) m = Math.max(m, Math.abs(x[k] ?? 0));
      return m;
    });
    const top = Math.max(...v, 1e-6);
    // the drawing area is dark in both themes
    g.fillStyle = '#b4b4b4';
    v.forEach((m, i) => { const tall = Math.max(2, (m / top) * h * 0.92); g.fillRect(i * 5 + 1, (h - tall) / 2, 3, tall); });
  });

  const fxLabel = (id: ChopFx) => tl(CHOP_FX.find((f) => f.id === id)!.label);
  /** the bar that plays, for the little lights */
  const bar = $derived(playing && pos.pos >= 0 && row.length ? Math.floor((pos.pos % row.length) / 16) * 16 : 0);
  const sounding = $derived.by(() => { const s = playing && pos.pos >= 0 && row.length ? row[Math.floor(pos.pos) % row.length] : undefined; return s?.on && track >= 0 && !project.tracks[track].muted ? s.notes[0] : -1; });
</script>

<div class="chopper">
  <div class="wave r{Math.floor(sel / 4)}" bind:this={box} bind:clientWidth={width} onpointerdown={jump} role="presentation">
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <button class="body" style:left="{place(crop.from)}%" style:width="{place(crop.to) - place(crop.from)}%" aria-label={tl('The crop: drag it along the recording')}
      onpointerdown={(e) => grab(e, 'body')} onpointermove={pull} onpointerup={letGo} onpointercancel={letGo} onkeydown={(e) => nudge(e, 'body')}></button>
    {#each GRIPS as l}
      <button class="grip {l.id}" style:left="{place(crop[l.id])}%" role="slider" aria-label={tl(l.label)}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(crop[l.id] * 100)} aria-valuetext="{(crop[l.id] * total).toFixed(2)} s"
        onpointerdown={(e) => grab(e, l.id)} onpointermove={pull} onpointerup={letGo} onpointercancel={letGo} onkeydown={(e) => nudge(e, l.id)}></button>
    {/each}
  </div>

  <div class="tools">
    <div class="fx" role="group" aria-label={tl('What is done to it')}>
      {#each CHOP_FX as f}<button class:sel={crop.fx === f.id} aria-pressed={crop.fx === f.id} disabled={busy} onclick={() => void change({ fx: f.id })}>{tl(f.label)}</button>{/each}
    </div>
    <div class="pitch" role="group" aria-label={tl('Pitch')}>
      <button disabled={busy} aria-label={tl('Lower')} onclick={() => void change({ pitch: chops[sel].pitch - 1 })}><Icon name="down" /></button>
      <output>{crop.pitch > 0 ? '+' : ''}{crop.pitch}</output>
      <button disabled={busy} aria-label={tl('Higher')} onclick={() => void change({ pitch: chops[sel].pitch + 1 })}><Icon name="up" /></button>
    </div>
  </div>

  {#if error}<p class="err" role="alert">{error}</p>
  {:else}<p class="sub">{tl('Tap a pad to hear it, press + to put it into the beat. Drag the light part to crop another place.')}</p>{/if}

  <div class="pads">
    {#each chops as c, i}
      <div class="pad r{Math.floor(i / 4)}" class:cur={sel === i} class:in={used[i]} class:lit={sounding === i}>
        <button class="face" onclick={() => pick(i)} aria-pressed={sel === i} aria-label={tl('Hear {name}', { name: `${i + 1} · ${fxLabel(c.fx)}` })}>
          <span class="name">{fxLabel(c.fx)}</span>
          <svg viewBox="0 0 80 24" preserveAspectRatio="none" aria-hidden="true">{#each shape(c) as v, k}<rect x={k * 4 + 0.75} y={12 - v * 11} width="2.5" height={Math.max(1, v * 22)} rx="1" />{/each}</svg>
          <span class="lane" aria-hidden="true">{#each { length: 16 }, k}<i class:hit={row[bar + k]?.on && row[bar + k].notes[0] === i}></i>{/each}</span>
        </button>
        <div class="acts">
          {#if used[i]}
            <button disabled={busy} onclick={() => void put([i])} aria-label={tl('Another rhythm')} title={tl('Another rhythm')}><Icon name="dice" /></button>
            <button disabled={busy} onclick={() => takeOut([i])} aria-label={tl('Take it out')} title={tl('Take it out')}><Icon name="close" /></button>
          {:else}<button class="add" disabled={busy} onclick={() => { sel = i; void put([i]); }} aria-label={tl('Put {name} into the beat', { name: `${i + 1} · ${fxLabel(c.fx)}` })}>+</button>{/if}
        </div>
      </div>
    {/each}
  </div>

  <div class="bar">
    <button class="go" class:on={playing} onclick={() => void toggle()} aria-label={playing ? tl('Stop') : tl('Play')}><Icon name={playing ? 'stop' : 'play'} size={24} /></button>
    <button class="three" disabled={busy || count === PADS} onclick={surprise}><Icon name="spark" /> {tl('Add three at once')}</button>
    <button disabled={busy || count === PADS} onclick={() => void roll()}><Icon name="dice" /> {count ? tl('New sounds, keep the ones in the beat') : tl('16 new sounds')}</button>
    {#if count}<button disabled={busy} onclick={() => takeOut(used.flatMap((u, i) => (u ? [i] : [])))}><Icon name="close" /> {tl('Take all out')}</button>{/if}
  </div>
</div>

<style>
  .chopper { display: flex; flex-direction: column; gap: var(--s-3); min-width: 0; }
  .r0 { --hue: var(--track-1); } .r1 { --hue: var(--track-0); } .r2 { --hue: var(--track-3); } .r3 { --hue: var(--track-2); }
  .sub, .err { margin: 0; font-size: var(--fs-body); text-align: center; color: var(--text-2); }
  .err { color: var(--danger); }

  .wave { position: relative; height: clamp(90px, 16vh, 150px); background: var(--canvas); border-radius: var(--r-panel); overflow: hidden; touch-action: pan-y; cursor: pointer; }
  .wave.r0 { --hue: #ff9f5a; } .wave.r1 { --hue: #5cb8ff; } .wave.r2 { --hue: #c79bff; } .wave.r3 { --hue: #7ddc7a; }
  canvas { position: absolute; inset: var(--s-2) 0; width: 100%; height: calc(100% - 2 * var(--s-2)); pointer-events: none; }
  .body { position: absolute; top: 0; bottom: 0; height: auto; min-width: 0; min-height: 0; padding: 0; border: 0; border-radius: 0; background: color-mix(in srgb, var(--hue) 45%, transparent); cursor: grab; touch-action: none; }
  .body:active { cursor: grabbing; }
  /* the grips lie outside the crop, so that a short one can still be taken by its middle */
  .grip { position: absolute; top: 0; bottom: 0; width: 28px; min-width: 28px; min-height: 0; height: auto; padding: 0; border: 0; border-radius: 0; background: none; cursor: ew-resize; touch-action: none; }
  .grip.from { margin-left: -28px; }
  .grip::before { content: ''; position: absolute; top: 0; bottom: 0; width: 4px; background: var(--hue); }
  .grip::after { content: ''; position: absolute; top: calc(50% - 14px); width: 14px; height: 28px; background: var(--hue); }
  .grip.from::before { right: 0; } .grip.from::after { right: 0; border-radius: 8px 0 0 8px; }
  .grip.to::before { left: 0; } .grip.to::after { left: 0; border-radius: 0 8px 8px 0; }

  .tools { display: flex; align-items: center; gap: var(--s-3); min-width: 0; }
  .fx { flex: 1; display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .fx button { flex: none; min-height: max(32px, var(--ctl)); padding: 0 var(--s-3); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .pitch { flex: none; display: flex; align-items: center; gap: 4px; }
  .pitch button { width: max(36px, var(--ctl)); min-height: max(32px, var(--ctl)); padding: 0; display: grid; place-items: center; }
  output { min-width: 34px; text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }

  .pads { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-2); }
  .pad { display: flex; min-width: 0; border: 2px solid color-mix(in srgb, var(--hue) 45%, var(--surface-1)); border-radius: 12px; overflow: hidden; background: var(--surface-1); }
  .pad.in { border-color: var(--hue); background: color-mix(in srgb, var(--hue) 20%, var(--surface-1)); }
  .pad.lit { background: color-mix(in srgb, var(--hue) 65%, var(--surface-1)); }
  .pad.cur { outline: 3px solid var(--text-1); outline-offset: -1px; }
  .face { flex: 1; min-width: 0; min-height: 76px; display: flex; flex-direction: column; gap: 4px; padding: var(--s-2); text-align: left; background: none; border: 0; border-radius: 0; }
  .name { font-weight: 700; font-size: var(--fs-label); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  svg { width: 100%; height: 26px; fill: var(--hue); }
  .lit svg { fill: var(--text-1); }
  .lane { display: grid; grid-template-columns: repeat(16, 1fr); gap: 1px; visibility: hidden; }
  .in .lane { visibility: visible; }
  .lane i { height: 6px; border-radius: 1px; background: color-mix(in srgb, var(--text-1) 16%, transparent); }
  .lane .hit { background: var(--hue); }
  .lit .lane .hit { background: var(--text-1); }
  .acts { flex: none; width: 44px; display: flex; flex-direction: column; }
  .acts button { flex: 1; min-height: 0; padding: 0; display: grid; place-items: center; border: 0; border-radius: 0; background: color-mix(in srgb, var(--hue) 16%, var(--surface-1)); }
  .acts button + button { border-top: 1px solid var(--divider); }
  .add { font-size: 26px; font-weight: 700; }

  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--s-2); }
  .bar button { min-height: max(40px, var(--ctl)); padding: 0 var(--s-3); display: inline-flex; align-items: center; gap: 6px; }
  .bar .go { width: 56px; height: 56px; padding: 0; justify-content: center; border-radius: 50%; background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .bar .go.on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .bar .three { font-weight: 700; border: 2px solid var(--accent); }

  @media (max-width: 599px) {
    .chopper { gap: var(--s-2); }
    .fx { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .fx::-webkit-scrollbar { display: none; }
    .pads { gap: 6px; }
    .pad { flex-direction: column; }
    .face { min-height: 58px; padding: 6px; }
    .name { font-size: var(--fs-caption); }
    svg { height: 18px; }
    .acts { width: 100%; height: 36px; flex-direction: row; }
    .acts button + button { border-top: 0; border-left: 1px solid var(--divider); }
    .add { font-size: 22px; }
    /* the shell has Play of its own */
    .bar .go { display: none; }
    .bar { gap: 6px; }
  }
</style>
