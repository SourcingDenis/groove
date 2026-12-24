<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as Tone from 'tone';
  import type { Heard } from '../automix';
  import { unlock } from '../engine/context';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { micSays } from '../engine/mic';
  import { decodeBlob, newId, registerSample, startMic, type MicTake } from '../engine/samples';
  import { encodeWav } from '../export/wav';
  import { tl } from '../i18n.svelte';
  import { newSeed } from '../lab/generate';
  import { formFor, planSong } from '../lab/guide';
  import { GENRES } from '../lab/starter';
  import { clampCut, findWord, makePart, MAX_WORD, mixWord, piece, splitWord, weigh, WORD_PARTS, wordProject, wordTracks, type Half, type Made, type WordCut, type WordPart, type WordSounds } from '../lab/word';
  import type { Project } from '../model';
  import type { Library } from '../store/library';
  import { saveSample } from '../store/persist';
  import type { OwnSound, Store } from '../store/store';
  import Icon from './Icon.svelte';
  import { carryBank } from '../lab/chopper';
  import Chopper from './Chopper.svelte';
  import { bankTrack } from './chopper.svelte';
  import { flow, wordData, type WordStep } from './word.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    library: Library;
    pos: PlayPosition;
    playing: boolean;
    /** Play / Stop of the whole app */
    onToggle: () => Promise<void>;
    /** a take was recorded or loaded: the list of ideas keeps it */
    onTake: (blob: Blob, seconds: number, name: string) => void;
    onLoaded: () => void;
    onClose: () => void;
    onClips: () => void;
    onSong: () => void;
  }
  let { project, store, engine, library, pos, playing, onToggle, onTake, onLoaded, onClose, onClips, onSong }: Props = $props();

  const STEPS: { id: WordStep; label: string }[] = [
    { id: 1, label: 'Record' }, { id: 2, label: 'Cut' }, { id: 3, label: 'Instruments' }, { id: 4, label: 'Track' }, { id: 5, label: 'Chops' },
  ];
  let error = $state('');
  let busy = $state('');
  const take = $derived(wordData.take);
  const made = $derived(wordData.made);
  const names = $derived(splitWord(flow.word));
  const title = $derived(flow.word.trim() || tl('Voice'));
  const halfOf = (id: WordPart): Half => flow.half[id] ?? WORD_PARTS.find((p) => p.id === id)!.half;
  /** the project on screen is the one made here (another may have been opened meanwhile) */
  const mine = $derived.by(() => { void project; return !!wordData.project && library.current?.id === wordData.project; });
  const at = $derived(mine ? wordTracks(project) : {});
  const reached = $derived<WordStep>(!take ? 1 : !made || !mine ? 2 : 5);
  const step = $derived(Math.min(flow.step, reached) as WordStep);
  const fail = (e: unknown, or: string) => (error = e instanceof Error && e.message ? e.message : tl(or));

  async function go(to: WordStep) {
    if (busy || recording || to > reached || to === step) return;
    hush();
    if (to < 4 && playing) await onToggle();
    // the song may have been made and looked at: here the loop plays
    if (to >= 4) store.setMode('session');
    flow.step = to;
  }

  onMount(() => {
    if (step >= 4 && !playing) store.setMode('session');
    return () => { hush(); void stop(true); };
  });

  // --- 1. the word: one tap to start, one to stop ---
  let mic: MicTake | null = null;
  let recording = $state(false);
  let started = 0;
  let clock = $state(0);
  let live: number[] = [];
  let ear: { src: MediaStreamAudioSourceNode; node: AnalyserNode } | null = null;
  let liveCanvas = $state<HTMLCanvasElement>();

  async function toggleMic() {
    if (recording) { await stop(); return; }
    if (busy) return;
    error = '';
    hush();
    if (playing) await onToggle();
    try { mic = await startMic(); } catch (e) { error = tl(micSays(e)); return; }
    recording = true;
    started = performance.now();
    clock = 0;
    live = [];
    try {
      await unlock();
      const ctx = Tone.getContext().rawContext as unknown as AudioContext;
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      const src = ctx.createMediaStreamSource(mic!.stream);
      src.connect(node);
      ear = { src, node };
    } catch { /* it records all the same, only the picture is missing */ }
    requestAnimationFrame(watch);
  }
  function watch() {
    if (!recording) return;
    clock = (performance.now() - started) / 1000;
    if (clock >= MAX_WORD) { void stop(); return; }
    let top = 0;
    if (ear) {
      const d = new Float32Array(ear.node.fftSize);
      ear.node.getFloatTimeDomainData(d);
      for (const v of d) top = Math.max(top, Math.abs(v));
    }
    live.push(top);
    drawLive();
    requestAnimationFrame(watch);
  }
  async function stop(discard = false) {
    if (!mic) return;
    const m = mic;
    mic = null;
    recording = false;
    ear?.src.disconnect();
    ear = null;
    const blob = await m.stop();
    if (!discard && blob.size) await adopt(blob, true);
  }
  async function pickFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    flow.word = file.name.replace(/\.[^.]+$/, '').slice(0, 24);
    await adopt(file, true);
  }
  /** A take of any origin becomes the word: found, cut in two and played back. */
  export async function adopt(blob: Blob, keep: boolean) {
    error = '';
    try {
      const buf = await decodeBlob(blob);
      const n = Math.min(buf.length, Math.round(MAX_WORD * buf.sampleRate));
      const x = new Float32Array(n);
      for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
      if (keep) onTake(blob, buf.duration, title);
      let top = 0;
      for (const v of x) top = Math.max(top, Math.abs(v));
      if (top < 0.005) { error = tl('Nothing was heard. Say it closer to the microphone.'); return; }
      wordData.take = { blob, x, sampleRate: buf.sampleRate, seconds: n / buf.sampleRate };
      wordData.made = null;
      flow.cut = findWord(x, buf.sampleRate);
      flow.step = 2;
      await tick();
      void hearPiece('all');
    } catch (e) { fail(e, 'Could not read the audio'); }
  }

  // --- 2. the cut ---
  type Piece = 'all' | Half;
  let hearing = $state<Piece | null>(null);
  let head = $state(-1);
  let node: AudioBufferSourceNode | null = null;
  const span = (p: Piece): [number, number] => (p === 'all' ? [flow.cut.from, flow.cut.to] : p === 0 ? [flow.cut.from, flow.cut.cut] : [flow.cut.cut, flow.cut.to]);
  const seconds = (p: Piece) => { const [a, b] = span(p); return ((b - a) * (take?.seconds ?? 0)).toFixed(2); };
  function hush() {
    const n = node;
    node = null;
    hearing = null;
    head = -1;
    try { n?.stop(); } catch { /* it had ended */ }
  }
  async function hearPiece(p: Piece) {
    hush();
    const t = wordData.take;
    if (!t) return;
    await unlock();
    const ctx = Tone.getContext().rawContext as unknown as AudioContext;
    const [a, b] = span(p);
    const x = piece(t.x, t.sampleRate, a, b);
    const buf = ctx.createBuffer(1, x.length, t.sampleRate);
    buf.copyToChannel(x, 0);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(ctx.destination);
    s.onended = () => { if (node === s) hush(); };
    s.start();
    node = s;
    hearing = p;
    const from = ctx.currentTime;
    const run = () => {
      if (node !== s) return;
      head = Math.min(b, a + (ctx.currentTime - from) / t.seconds);
      requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  }

  let box = $state<HTMLDivElement>();
  let drag = $state.raw<{ line: keyof WordCut; id: number } | null>(null);
  /** a look around the word: the silence of the take is not what the screen is for */
  const window_ = $derived.by(() => {
    const pad = Math.max(0.02, 0.12 * (flow.cut.to - flow.cut.from));
    return drag && zoom ? zoom : { a: Math.max(0, flow.cut.from - pad), b: Math.min(1, flow.cut.to + pad) };
  });
  let zoom = $state.raw<{ a: number; b: number } | null>(null);
  const place = (v: number) => ((v - window_.a) / (window_.b - window_.a)) * 100;
  const LINES: { id: keyof WordCut; label: string }[] = [
    { id: 'from', label: 'Start of the word' }, { id: 'cut', label: 'The cut' }, { id: 'to', label: 'End of the word' },
  ];
  function setLine(line: keyof WordCut, v: number) {
    if (!take) return;
    const c = flow.cut;
    const gap = 0.04 / take.seconds;
    const lo = line === 'from' ? 0 : line === 'cut' ? c.from + gap : c.cut + gap;
    const hi = line === 'to' ? 1 : line === 'cut' ? c.to - gap : c.cut - gap;
    flow.cut = clampCut({ ...c, [line]: Math.min(hi, Math.max(lo, v)) }, take.seconds);
  }
  function grab(e: PointerEvent, line: keyof WordCut) {
    if (step !== 2 || drag) return;
    hush();
    zoom = { ...window_ };
    drag = { line, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function pull(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !box || !zoom) return;
    const r = box.getBoundingClientRect();
    setLine(drag.line, zoom.a + ((e.clientX - r.left) / r.width) * (zoom.b - zoom.a));
  }
  function letGo(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { line } = drag;
    drag = null;
    zoom = null;
    if (e.type === 'pointerup') void hearPiece(line === 'to' ? 1 : line === 'from' ? 0 : 'all');
  }
  function nudge(e: KeyboardEvent, line: keyof WordCut) {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d || !take) return;
    e.preventDefault();
    e.stopPropagation();
    setLine(line, flow.cut[line] + (d * (e.shiftKey ? 0.05 : 0.005)) / take.seconds);
  }

  // --- 3. the instruments: each made of one half, one after another before the eyes ---
  const sigOf = () => JSON.stringify([flow.cut, wordData.take?.seconds, wordData.take?.blob.size]);
  const stale = $derived(!!made && made.sig !== JSON.stringify([flow.cut, take?.seconds, take?.blob.size]));
  const breathe = () => new Promise((r) => setTimeout(r, 30));
  const shapeOf = (x: Float32Array, n = 32) => {
    const per = Math.max(1, Math.floor(x.length / n));
    const s = Array.from({ length: n }, (_, b) => { let m = 0; for (let i = b * per; i < (b + 1) * per; i++) m = Math.max(m, Math.abs(x[i] ?? 0)); return m; });
    const top = Math.max(...s, 1e-6);
    return s.map((v) => v / top);
  };
  /** the halves as they are cut now; the same arrays for as long as the cut stays, so each is worked on once */
  const cutUp = $derived.by(() => {
    const t = take, { from, cut, to } = flow.cut;
    return t && !drag ? { halves: [piece(t.x, t.sampleRate, from, cut), piece(t.x, t.sampleRate, cut, to)], word: piece(t.x, t.sampleRate, from, to) } : null;
  });
  async function makeSound(id: WordPart): Promise<{ sound: OwnSound; shape: number[]; heard: Heard }> {
    const t = wordData.take!;
    const x: Made = id === 'word' ? { x: cutUp!.word } : makePart(id, cutUp!.halves[halfOf(id)], t.sampleRate);
    const blob = encodeWav([x.x], t.sampleRate);
    const key = newId();
    await registerSample(key, blob);
    await saveSample(key, blob);
    const label = WORD_PARTS.find((p) => p.id === id)!.label;
    const { root, loop } = x;
    return {
      sound: { id: key, name: id === 'word' ? title : `${title} · ${tl(label)}`, ...(root !== undefined ? { root } : {}), ...(loop ? { loop } : {}) },
      // a held note is drawn by its first moment, or it would be a block
      shape: shapeOf(loop ? x.x.subarray(0, Math.round(0.03 * t.sampleRate)) : x.x, id === 'word' ? 128 : 32),
      heard: weigh(id, x, t.sampleRate),
    };
  }
  const cutInWord = () => (flow.cut.cut - flow.cut.from) / (flow.cut.to - flow.cut.from);
  const genre = $derived(GENRES.find((g) => g.id === flow.genre) ?? GENRES[0]);

  /** The project gets these sounds and a new beat; one that this run made already is written over. */
  async function writeProject(sounds: WordSounds, heard: Partial<Record<WordPart, Heard>>) {
    if (playing) await onToggle();
    let p = wordProject(genre, sounds, cutInWord(), flow.seed, heard);
    const open = library.current?.id;
    if (wordData.project && open === wordData.project) {
      // the percussion chopped out of this take stays under the new beat
      const now = store.get(), t = bankTrack(now, wordData.take?.x);
      if (t >= 0) p = carryBank(now, t, p);
      store.replace(p);
      if (library.current!.name !== title) await library.rename(open, title);
    } else {
      await library.create(title, p);
      wordData.project = library.current?.id ?? null;
    }
    onLoaded();
    engine.samplesReady();
  }
  async function makeAll() {
    if (busy || !take || drag) return;
    hush();
    error = '';
    busy = tl('Making instruments out of “{word}”…', { word: title });
    const sounds: WordSounds = {};
    const shapes: Partial<Record<WordPart, number[]>> = {};
    const heard: Partial<Record<WordPart, Heard>> = {};
    const sig = sigOf();
    wordData.made = null;
    building = {};
    flow.seed = newSeed();
    try {
      for (const { id } of WORD_PARTS) {
        await breathe();
        const r = await makeSound(id);
        sounds[id] = r.sound;
        shapes[id] = r.shape;
        heard[id] = r.heard;
        building = { ...shapes };
      }
      await writeProject(sounds, heard);
      wordData.made = { sounds, shapes, heard, sig };
      flow.step = 3;
    } catch (e) { fail(e, 'Could not read the audio'); } finally {
      busy = '';
      building = null;
    }
  }
  /** the ones ready so far, while they are being made */
  let building = $state.raw<Partial<Record<WordPart, number[]>> | null>(null);
  const shapes = $derived(building ?? made?.shapes ?? {});

  const NOTE: Partial<Record<WordPart, number[]>> = { bass: [0], lead: [24], chord: [12, 15, 19], bell: [36] };
  function tryOut(id: WordPart) {
    const t = at[id];
    if (t === undefined) return;
    if (id === 'word') {
      void engine.audition(t, [0]);
      setTimeout(() => void engine.audition(t, [1]), Number(seconds(0)) * 1000);
      return;
    }
    const low = 36 + ((project.key.root + 3) % 12) - 3;
    void engine.audition(t, (NOTE[id] ?? []).map((n) => low + n));
  }
  async function swap(id: WordPart) {
    if (busy || !wordData.made) return;
    const was = halfOf(id);
    flow.half = { ...flow.half, [id]: was ? 0 : 1 };
    busy = tl('Making the sound…');
    try {
      const r = await makeSound(id);
      const m = wordData.made;
      wordData.made = { ...m, sounds: { ...m.sounds, [id]: r.sound }, shapes: { ...m.shapes, [id]: r.shape }, heard: { ...m.heard, [id]: r.heard } };
      const t = at[id];
      if (t !== undefined) store.useSample(t, r.sound);
      mixWord(store, wordData.made.heard);
      onLoaded();
      await tick();
      tryOut(id);
    } catch (e) {
      flow.half = { ...flow.half, [id]: was };
      fail(e, 'Could not read the audio');
    } finally { busy = ''; }
  }

  // --- 4. the track ---
  async function start() {
    if (busy) return;
    hush();
    flow.step = 4;
    if (!playing) { store.setMode('session'); await onToggle(); }
  }
  async function beat(id = flow.genre) {
    if (busy || !wordData.made) return;
    flow.genre = id;
    flow.seed = newSeed();
    error = '';
    busy = tl('Making the beat…');
    try {
      await writeProject(wordData.made.sounds, wordData.made.heard);
      store.setMode('session');
      await onToggle();
    } catch (e) { fail(e, 'Could not render'); } finally { busy = ''; }
  }
  async function toggle() {
    if (!playing) store.setMode('session');
    await onToggle();
  }
  const audible = $derived(WORD_PARTS.filter((p) => at[p.id] !== undefined && !project.tracks[at[p.id]!]?.muted).length);
  /** the percussion made in the chopper, if there is any */
  const chops = $derived(mine ? bankTrack(project, take?.x) : -1);
  /** Everything off but the word: then the instruments come in one by one, by hand. */
  function strip() {
    const all = audible > 1;
    for (const { id } of WORD_PARTS) {
      const t = at[id];
      if (t !== undefined && project.tracks[t].muted !== (all && id !== 'word')) store.toggleMute(t);
    }
    if (chops >= 0 && project.tracks[chops].muted !== all) store.toggleMute(chops);
  }
  async function song() {
    if (busy) return;
    if (playing) await onToggle();
    WORD_PARTS.forEach(({ id }) => { const t = at[id]; if (t !== undefined && store.get().tracks[t].muted) store.toggleMute(t); });
    if (chops >= 0 && store.get().tracks[chops].muted) store.toggleMute(chops);
    const plan = planSong(store.get(), 0, formFor(flow.genre), flow.seed, -1, at.word, chops);
    if (!plan) return;
    store.arrSong({ ...plan, marks: plan.marks.map((m) => ({ ...m, label: tl(m.label) })) });
    onSong();
  }
  /** the 16 steps of the bar that is playing: which of them the part plays */
  const lane = (id: WordPart) => laneOf(at[id]);
  function laneOf(t: number | undefined): boolean[] {
    const row = t === undefined ? [] : project.patterns[0]?.steps[t] ?? [];
    const bar = playing && pos.pos >= 0 ? Math.floor((pos.pos % (project.patterns[0]?.length ?? 16)) / 16) * 16 : 0;
    return Array.from({ length: 16 }, (_, i) => !!row[bar + i]?.on);
  }

  // --- the picture ---
  let canvas = $state<HTMLCanvasElement>();
  let width = $state(0);
  function sheet(c: HTMLCanvasElement) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(c);
    return { g, w, h, role: (n: string) => css.getPropertyValue(n).trim() };
  }
  function bar(g: CanvasRenderingContext2D, x: number, v: number, h: number) {
    const tall = Math.max(2, v * h * 0.92);
    g.beginPath();
    g.roundRect(x, (h - tall) / 2, 3, tall, 1.5);
    g.fill();
  }
  function drawLive() {
    if (!liveCanvas) return;
    const { g, w, h, role } = sheet(liveCanvas);
    g.fillStyle = role('--record');
    const fit = Math.floor(w / 5);
    live.slice(-fit).forEach((v, i) => bar(g, i * 5, Math.min(1, v * 1.6), h));
  }
  $effect(() => {
    void width;
    const t = take;
    const c = flow.cut;
    const { a, b } = window_;
    if (!canvas || !t) return;
    const { g, w, h, role } = sheet(canvas);
    const n = Math.floor(w / 5), len = t.x.length;
    const v = Array.from({ length: n }, (_, i) => {
      const s = Math.floor((a + ((b - a) * i) / n) * len), e = Math.floor((a + ((b - a) * (i + 1)) / n) * len);
      let m = 0;
      for (let k = s; k < e; k += 2) m = Math.max(m, Math.abs(t.x[k]));
      return m;
    });
    const top = Math.max(...v, 1e-6);
    v.forEach((m, i) => {
      const p = a + ((b - a) * (i + 0.5)) / n;
      const out = p < c.from || p > c.to;
      g.fillStyle = out ? role('--text-3') : role(p < c.cut ? '--track-1' : '--track-0');
      bar(g, i * 5 + 1, m / top, h);
    });
  });

  // lights: a card, and the half it came from, glow with the sound
  let cards: Partial<Record<WordPart, HTMLElement>> = {};
  let halves: (HTMLElement | null)[] = $state([null, null]);
  $effect(() => {
    if (step < 3 || building) return;
    let id = 0;
    const run = () => {
      const l = engine.levels();
      const glow = [0, 0];
      for (const p of WORD_PARTS) {
        const t = at[p.id];
        // from -36 dB up: a level meter is in decibels, a light is not
        const v = t === undefined ? 0 : Math.max(0, ((l[t] ?? 0) - 0.4) / 0.5);
        cards[p.id]?.style.setProperty('--lit', Math.min(1, v).toFixed(2));
        if (p.id !== 'word') glow[halfOf(p.id)] = Math.max(glow[halfOf(p.id)], v);
      }
      halves.forEach((el, i) => el?.style.setProperty('--lit', Math.min(1, glow[i]).toFixed(2)));
      id = requestAnimationFrame(run);
    };
    id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  });
  const GROUPS = [{ id: 'drums', label: 'Drums' }, { id: 'notes', label: 'Synths and bass' }, { id: 'word', label: 'The word itself' }] as const;
</script>

{#snippet card(p: (typeof WORD_PARTS)[number])}
  {@const t = at[p.id]}
  {@const on = t !== undefined && !project.tracks[t]?.muted}
  {@const shape = shapes[p.id]}
  <div class="card h{halfOf(p.id)}" class:both={p.id === 'word'} class:empty={!shape} class:off={step === 4 && !on} bind:this={cards[p.id]}>
    <button class="face" disabled={!shape || !!building || (!!busy && step === 3)} onclick={() => (step === 4 ? t !== undefined && store.toggleMute(t) : tryOut(p.id))}
      aria-pressed={step === 4 ? on : undefined} aria-label={step === 4 ? tl(p.label) : tl('Hear {name}', { name: tl(p.label) })}>
      <span class="cname">{tl(p.label)}</span>
      <svg viewBox="0 0 {(shape?.length ?? 32) * 4} 32" preserveAspectRatio="none" aria-hidden="true">
        {#each shape ?? Array(32).fill(0.04) as v, i}<rect x={i * 4 + 0.75} y={16 - v * 15} width="2.5" height={Math.max(1, v * 30)} rx="1" />{/each}
      </svg>
      {#if step === 4}
        <span class="lane" aria-hidden="true">{#each lane(p.id) as hit, i}<i class:hit class:now={playing && pos.step === i}></i>{/each}</span>
      {/if}
    </button>
    {#if step !== 4}
      {#if p.id === 'word'}<span class="from">{names[0]} + {names[1]}</span>
      {:else}
        <button class="from" disabled={!shape || !!busy} onclick={() => void swap(p.id)} title={tl('Make it out of the other half')}
          aria-label={tl('{name}: made of “{half}”. Make it out of the other half', { name: tl(p.label), half: names[halfOf(p.id)] })}>{names[halfOf(p.id)]} <Icon name="loop" size={12} /></button>
      {/if}
    {/if}
  </div>
{/snippet}

<section class="word s{step}" data-tour="ideas">
  <header>
    <button class="back" onclick={onClose}><Icon name="arrow-left" /> {tl('Ideas')}</button>
    <h2>{tl('One word, a whole track')}</h2>
  </header>

  <ol class="steps">
    {#each STEPS as s}
      <li class:done={s.id < step} class:now={s.id === step}>
        <button onclick={() => void go(s.id)} disabled={s.id > reached || !!busy || recording} aria-current={s.id === step ? 'step' : undefined}>
          <span class="n">{s.id}</span><span class="l">{tl(s.label)}</span>
        </button>
      </li>
    {/each}
  </ol>

  {#if error}<p class="err" role="alert">{error}</p>{/if}

  {#if step === 1}
    <div class="stage">
      <p class="say">{recording ? tl('Say it now') : tl('Say one word, like “groove”')}</p>
      <button class="rec" class:on={recording} onclick={() => void toggleMic()} aria-pressed={recording} aria-label={recording ? tl('Stop') : tl('Record')}>
        <Icon name={recording ? 'stop' : 'mic'} size={56} />
      </button>
      <canvas class="live" class:show={recording} bind:this={liveCanvas} aria-hidden="true"></canvas>
      <p class="sub" role="status">{recording ? tl('Recording · {n} s. Tap to stop.', { n: clock.toFixed(1) }) : tl('Tap to record, tap again to stop. Any sound will do: a word, a clap, a door.')}</p>
      {#if !recording}
        <div class="row">
          <label class="btn">{tl('Load a file')}<input type="file" accept="audio/*" onchange={(e) => void pickFile(e)} hidden /></label>
          {#if take}<button onclick={() => (flow.step = 2)}>{tl('Back to the last take')}</button>{/if}
        </div>
      {/if}
    </div>
  {:else if step === 5 && take}
    <Chopper {project} {store} {engine} {playing} {pos} {onToggle} {onLoaded} x={take.x} sampleRate={take.sampleRate} span={[flow.cut.from, flow.cut.to]} name={title} eager />
    <button class="main" disabled={!!busy} onclick={() => void song()}>{tl('Make it a whole song')} <Icon name="arrow-right" size={20} /></button>
  {:else}
    <div class="wave" class:small={step > 2} bind:this={box} bind:clientWidth={width}>
      <canvas bind:this={canvas} aria-label={tl('Sample waveform')}></canvas>
      {#if step === 2}
        {#each LINES as l}
          <button class="line {l.id}" class:held={drag?.line === l.id} style:left="{place(flow.cut[l.id])}%" role="slider" aria-label={tl(l.label)}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(flow.cut[l.id] * 100)} aria-valuetext="{(flow.cut[l.id] * (take?.seconds ?? 0)).toFixed(2)} s"
            onpointerdown={(e) => grab(e, l.id)} onpointermove={pull} onpointerup={letGo} onpointercancel={letGo} onkeydown={(e) => nudge(e, l.id)}>
            {#if l.id === 'cut'}<span class="knob"><Icon name="scissors" size={18} /></span>{/if}
          </button>
        {/each}
      {:else}<span class="cutline" style:left="{place(flow.cut.cut)}%"></span>{/if}
      {#if head >= 0}<span class="head" style:left="{place(head)}%"></span>{/if}
    </div>

    <div class="halves">
      {#each [0, 1] as const as h}
        <button class="half h{h}" class:on={hearing === h} bind:this={halves[h]} disabled={playing} onclick={() => (hearing === h ? hush() : void hearPiece(h))} aria-label={tl('Hear {name}', { name: names[h] })}>
          <Icon name={hearing === h ? 'stop' : 'play'} size={18} /> <b>{names[h]}</b>
          {#if step === 2}<small>{seconds(h)} {tl('s')}</small>{:else}<small>{h === 0 ? tl('Drums') : tl('Synths and bass')}</small>{/if}
        </button>
      {/each}
    </div>

    {#if step === 2 && !building}
      <p class="sub">{tl('Drag the scissors to where the word breaks in two. The first half becomes the drums, the second the bass and the synths.')}</p>
      <div class="row">
        <label class="wordin">{tl('The word')} <input type="text" maxlength="24" bind:value={flow.word} /></label>
        <button onclick={() => (hearing === 'all' ? hush() : void hearPiece('all'))}><Icon name={hearing === 'all' ? 'stop' : 'play'} /> {tl('Hear all of it')}</button>
        <button onclick={() => void go(1)}><Icon name="mic" /> {tl('Record again')}</button>
      </div>
      <button class="main" disabled={!!busy} onclick={() => void makeAll()}>{tl('Make instruments out of it')} <Icon name="arrow-right" size={20} /></button>
      <p class="sub">{tl('They go into a new project. The one you have open stays as it is.')}</p>
    {:else}
      {#if step === 4}
        <div class="deck">
          <button class="go" class:on={playing} disabled={!!busy} onclick={() => void toggle()} aria-label={playing ? tl('Stop') : tl('Play')}><Icon name={playing ? 'stop' : 'play'} size={30} /></button>
          <div class="styles" role="group" aria-label={tl('Style')}>
            {#each GENRES as g}<button class:sel={flow.genre === g.id} aria-pressed={flow.genre === g.id} disabled={!!busy} onclick={() => void beat(g.id)}>{tl(g.label)}</button>{/each}
          </div>
        </div>
      {/if}
      <p class="sub" role="status">
        {#if busy}{busy}
        {:else if step === 4}{tl('Tap an instrument to take it out or bring it in. Every sound is your “{word}”.', { word: title })}
        {:else if stale}{tl('The cut has moved since these were made.')}
        {:else}{tl('Tap a sound to hear it. The label under it says which half it is made of: tap it to switch.')}{/if}
      </p>
      <div class="kit" class:track={step === 4}>
        {#each GROUPS as g}
          <div class="group {g.id}" role="group" aria-label={tl(g.label)}>
            {#each WORD_PARTS.filter((p) => p.group === g.id) as p (p.id)}{@render card(p)}{/each}
          </div>
        {/each}
        {#if step === 4 && chops >= 0}
          {@const on = !project.tracks[chops]?.muted}
          <div class="card perc" class:off={!on}>
            <button class="face" onclick={() => store.toggleMute(chops)} aria-pressed={on} aria-label={tl('Chops')}>
              <span class="cname">{tl('Chops')}</span>
              <span class="lane" aria-hidden="true">{#each laneOf(chops) as hit, i}<i class:hit class:now={playing && pos.step === i}></i>{/each}</span>
            </button>
          </div>
        {/if}
      </div>
      {#if step === 3}
        {#if stale}<button class="main" disabled={!!busy} onclick={() => void makeAll()}>{tl('Make them again')}</button>
        {:else}<button class="main" disabled={!!busy} onclick={() => void start()}>{tl('Make a track')} <Icon name="arrow-right" size={20} /></button>{/if}
      {:else if step === 4}
        <div class="row">
          <button class="chop" onclick={() => void go(5)} disabled={!!busy}><Icon name="scissors" /> {tl('Chop up some percussion')}</button>
          <button onclick={strip} disabled={!!busy}>{audible > 1 ? tl('Only the word') : tl('Everything in')}</button>
          <button onclick={() => void beat()} disabled={!!busy}><Icon name="dice" /> {tl('Another beat')}</button>
          <button onclick={onClips} disabled={!!busy}><Icon name="pencil" /> {tl('Edit the notes')}</button>
        </div>
        <button class="main" disabled={!!busy} onclick={() => void song()}>{tl('Make it a whole song')} <Icon name="arrow-right" size={20} /></button>
      {/if}
    {/if}
  {/if}
</section>

<style>
  .word { display: flex; flex-direction: column; gap: var(--s-3); padding: var(--s-1) 0; max-width: 1100px; width: 100%; margin: 0 auto; --a: var(--track-1); --b: var(--track-0); }
  header { display: flex; align-items: center; gap: var(--s-3); }
  h2 { margin: 0; font-size: var(--fs-display); }
  .back { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .sub { margin: 0; color: var(--text-2); font-size: var(--fs-body); text-align: center; }
  .err { margin: 0; color: var(--danger); font-size: var(--fs-body); text-align: center; }
  .row { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--s-2); }
  .row button, .btn { min-height: max(36px, var(--ctl)); padding: 0 var(--s-3); display: inline-flex; align-items: center; gap: 6px; }
  .btn { background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); cursor: pointer; }

  .steps { display: grid; grid-template-columns: repeat(5, 1fr); gap: var(--s-2); margin: 0; padding: 0; list-style: none; }
  .steps button { width: 100%; min-height: 48px; padding: 0 4px; display: flex; align-items: center; justify-content: center; gap: var(--s-2); background: none; border: 0; border-bottom: 4px solid var(--divider); border-radius: 0; color: var(--text-2); opacity: 1; font-size: var(--fs-title); }
  .steps button:disabled { cursor: default; }
  .steps .done button { border-color: var(--accent); color: var(--text-1); }
  .steps .now button { border-color: var(--accent); color: var(--text-1); font-weight: 700; }
  .n { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 50%; border: 2px solid currentColor; font-size: var(--fs-label); font-weight: 700; }
  .now .n, .done .n { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .l { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

  .stage { display: flex; flex-direction: column; align-items: center; gap: var(--s-4); padding: var(--s-6) 0; }
  .say { margin: 0; font-size: clamp(24px, 5vw, 40px); font-weight: 700; text-align: center; line-height: 1.15; }
  .rec { width: 160px; height: 160px; border-radius: 50%; padding: 0; display: grid; place-items: center; background: var(--surface-1); border: 4px solid var(--record); color: var(--record); }
  .rec.on { background: var(--record); color: var(--on-record); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 18px color-mix(in srgb, var(--record) 22%, transparent); } }
  .live { width: 100%; height: 96px; visibility: hidden; }
  .live.show { visibility: visible; }

  .wave { position: relative; height: clamp(150px, 26vh, 240px); background: var(--canvas); border-radius: var(--r-panel); touch-action: pan-y; }
  .wave.small { height: 84px; }
  .wave canvas { position: absolute; inset: var(--s-2) 0; width: 100%; height: calc(100% - 2 * var(--s-2)); }
  /* the drawing area is dark in both themes, and so are the colours on it */
  .wave, .live { --track-0: #5cb8ff; --track-1: #ff9f5a; --text-3: #6f6f6f; }
  .line { position: absolute; top: 0; bottom: 0; width: 44px; min-width: 44px; margin-left: -22px; padding: 0; background: none; border: 0; border-radius: 0; cursor: ew-resize; touch-action: none; display: flex; justify-content: center; align-items: flex-end; }
  .line::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; margin-left: -1.5px; border-radius: 2px; background: #b4b4b4; }
  .line.cut { z-index: 2; }
  .line.cut::before { background: #fff; width: 4px; margin-left: -2px; }
  .line.held::before { box-shadow: 0 0 12px #fff; }
  .knob { position: relative; display: grid; place-items: center; width: 40px; height: 40px; margin-bottom: 6px; flex: none; border-radius: 50%; background: #fff; color: #000; }
  .cutline, .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #fff; pointer-events: none; }
  .head { background: var(--accent); }

  .halves { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-2); }
  .half, .card { --hue: var(--a); --lit: 0; }
  .half.h1, .card.h1 { --hue: var(--b); }
  .half { min-height: 56px; display: flex; align-items: center; justify-content: center; gap: var(--s-2); opacity: 1; border: 2px solid var(--hue); background: color-mix(in srgb, var(--hue) calc(14% + 50% * var(--lit)), var(--surface-1)); min-width: 0; }
  .half b { font-size: clamp(20px, 4vw, 28px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .half small { color: var(--text-2); font-size: var(--fs-label); }
  .half :global(.icon) { color: var(--hue); }
  .half.on { background: color-mix(in srgb, var(--hue) 34%, var(--surface-1)); }
  .wordin { display: inline-flex; align-items: center; gap: var(--s-2); color: var(--text-2); }
  .wordin input { width: 130px; min-height: max(36px, var(--ctl)); padding: 0 var(--s-2); font: inherit; font-weight: 700; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }
  .main { min-height: 60px; padding: 0 var(--s-6); display: flex; align-items: center; justify-content: center; gap: var(--s-2); font-size: var(--fs-value); font-weight: 700; background: var(--accent); color: var(--on-accent); border-color: var(--accent); border-radius: 12px; }

  .kit { display: flex; flex-direction: column; gap: var(--s-2); }
  .group { display: grid; grid-template-columns: repeat(6, 1fr); gap: var(--s-2); }
  .group.notes { grid-template-columns: repeat(4, 1fr); }
  .group.word { display: grid; grid-template-columns: 1fr; padding: 0; max-width: none; }
  .card { display: flex; flex-direction: column; min-width: 0; border-radius: 12px; border: 2px solid var(--hue); overflow: hidden; background: color-mix(in srgb, var(--hue) calc(12% + 62% * var(--lit)), var(--surface-1)); }
  .card.both { border-image: none; border-color: transparent; background: linear-gradient(90deg, color-mix(in srgb, var(--a) calc(16% + 60% * var(--lit)), var(--surface-1)), color-mix(in srgb, var(--b) calc(16% + 60% * var(--lit)), var(--surface-1))) padding-box, linear-gradient(90deg, var(--a), var(--b)) border-box; }
  .card.perc { --hue: var(--track-2); }
  .perc .face { min-height: 0; }
  .row .chop { border: 2px solid var(--track-2); font-weight: 700; }
  .card.empty { border-color: var(--divider); background: var(--surface-1); }
  .card:not(.empty) { animation: born .28s ease-out; }
  @keyframes born { from { transform: scale(.86); } }
  .card.off { border-color: var(--divider); background: var(--surface-1); }
  .card.off :is(svg, .cname, .lane) { opacity: .45; }
  .face { flex: 1; display: flex; flex-direction: column; align-items: stretch; gap: 6px; min-width: 0; min-height: 76px; padding: var(--s-2); text-align: left; background: none; border: 0; border-radius: 0; opacity: 1; }
  .cname { font-weight: 700; font-size: var(--fs-title); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .face svg { width: 100%; height: 32px; fill: var(--hue); }
  .both .face svg { fill: var(--text-1); }
  .empty .face svg { fill: var(--divider); }
  .from { min-height: max(30px, var(--ctl)); display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0 4px; border: 0; border-radius: 0; background: color-mix(in srgb, var(--hue) 22%, var(--surface-1)); font-size: var(--fs-label); font-weight: 600; }
  .both .from, .empty .from { background: none; }
  .lane { display: grid; grid-template-columns: repeat(16, 1fr); gap: 2px; }
  .lane i { height: 8px; border-radius: 2px; background: color-mix(in srgb, var(--text-1) 16%, transparent); }
  .lane .hit { background: var(--hue); }
  .both .lane .hit { background: var(--text-1); }
  .lane .now { outline: 2px solid var(--text-1); }

  .deck { display: flex; align-items: center; gap: var(--s-3); }
  .go { width: 72px; height: 72px; flex: none; border-radius: 50%; padding: 0; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .go.on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .styles { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .styles button { flex: none; min-height: max(32px, var(--ctl)); padding: 0 var(--s-3); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }

  @media (max-width: 599px) {
    .word { gap: var(--s-2); }
    .steps { gap: 4px; }
    .steps button { flex-direction: column; gap: 2px; min-height: 56px; font-size: var(--fs-caption); }
    .l { max-width: 100%; }
    .wave.small { height: 56px; }
    .half { min-height: 48px; }
    /* one screen: the shell has a title, a way back and Play of its own */
    .s3 header, .s4 header, .s5 header, .s4 .halves, .s4 .go, .s3 .half small { display: none; }
    .from { min-height: 32px; }
    .main { min-height: 56px; }
    .s2 .main, .s3 .main { position: sticky; bottom: 0; z-index: 3; box-shadow: 0 0 0 8px var(--surface-0); }
    .group { grid-template-columns: repeat(3, 1fr); }
    .group, .kit { gap: 6px; }
    .cname { font-size: var(--fs-label); }
    .face { min-height: 56px; padding: 6px; gap: 4px; }
    .face svg { height: 22px; }
    .lane { gap: 1px; }
    .lane i { height: 6px; }
    .lane .now { outline-width: 1px; }
    .go { width: 60px; height: 60px; }
    .styles { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .styles::-webkit-scrollbar { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { .rec.on, .card:not(.empty) { animation: none; } }
</style>
