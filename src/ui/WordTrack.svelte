<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as Tone from 'tone';
  import { unlock } from '../engine/context';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { micSays } from '../engine/mic';
  import { decodeBlob, newId, registerSample, startMic, type MicTake } from '../engine/samples';
  import { encodeWav } from '../export/wav';
  import { tl } from '../i18n.svelte';
  import { carryBank } from '../lab/chopper';
  import { newSeed } from '../lab/generate';
  import { GENRES } from '../lab/starter';
  import { findWord, MAX_WORD, MIN_HALF, piece } from '../lab/word';
  import { BACKING, backingProject, backingTracks, bake, makeLayer, nextLayer, putLayer, ROLES, roleInfo, settingOf, wordOf, wordProject, wordSong, type Backing, type Layer, type Layers, type Role } from '../lab/wordtrack';
  import type { Project } from '../model';
  import type { Library } from '../store/library';
  import { saveSample } from '../store/persist';
  import type { Store } from '../store/store';
  import Chopper from './Chopper.svelte';
  import { bankTrack } from './chopper.svelte';
  import Icon from './Icon.svelte';
  import { flow, roleOfSample, wordData } from './word.svelte';

  /** One word becomes a track: say it, and it plays at once as a loop made of it; then parts go in and out and are rolled again. */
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

  let error = $state('');
  let busy = $state('');
  const take = $derived(wordData.take);
  const title = $derived(flow.word.trim() || tl('Voice'));
  /** the project on screen is the one made here (another may have been opened meanwhile) */
  const mine = $derived.by(() => { void project; return !!wordData.project && library.current?.id === wordData.project; });
  const step = $derived(!take || !wordData.word || !mine ? 1 : flow.step);
  const fail = (e: unknown, or: string) => (error = e instanceof Error && e.message ? e.message : tl(or));
  /** the track of every part, by the sample it plays */
  const at = $derived.by(() => {
    const out: Partial<Record<Role, number>> = {};
    if (mine) project.tracks.forEach((t, i) => { const r = t.sample ? roleOfSample.get(t.sample) : undefined; if (r) out[r] ??= i; });
    return out;
  });
  const chopTrack = $derived(mine ? bankTrack(project, take?.x) : -1);

  onMount(() => {
    if (step > 1 && !playing) store.setMode('session');
    return () => { hush(); void stop(true); };
  });

  // --- the word: one tap to start, one to stop ---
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
  /** A take of any origin becomes the word: found, looked into, and played as a loop made of it. */
  export async function adopt(blob: Blob, keep: boolean) {
    error = '';
    busy = tl('Making a loop out of it…');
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
      ({ from: flow.from, to: flow.to } = findWord(x, buf.sampleRate));
      look();
      flow.seeds = Object.fromEntries(ROLES.map((r) => [r.id, newSeed()]));
      flow.seed = newSeed();
      await rebuild();
      flow.step = 2;
      if (!playing) await onToggle();
    } catch (e) { fail(e, 'Could not read the audio'); } finally { busy = ''; }
  }
  function look() {
    const t = wordData.take!;
    wordData.word = wordOf(t.x, t.sampleRate, flow.from, flow.to);
  }

  // --- the parts ---
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  async function ready(role: Role, layer: Layer): Promise<Layers[Role]> {
    const sr = wordData.word!.voice.sr;
    const baked = bake(role, layer, sr);
    const blob = encodeWav([baked.x], sr);
    const id = newId();
    await registerSample(id, blob);
    await saveSample(id, blob);
    roleOfSample.set(id, role);
    return { sound: { id, name: `${title} · ${tl(roleInfo(role).label)}` }, baked };
  }
  /** The project from the ground up: the style's beat with the word on top. One that this run made already is written over. */
  async function rebuild() {
    const base = backingProject(GENRES.find((g) => g.id === flow.genre) ?? GENRES[0], flow.seed);
    const setting = settingOf(base);
    const layers = {} as Layers;
    for (const { id } of ROLES) { await breathe(); layers[id] = await ready(id, makeLayer(id, wordData.word!, setting, flow.seeds[id] ?? 1)); }
    let p = wordProject(base, layers, (r) => tl(r.label));
    if (playing) await onToggle();
    const open = library.current?.id;
    if (wordData.project && open === wordData.project) {
      // what was in and what was out stays so
      const now = store.get();
      p = structuredClone(p);
      p.tracks.forEach((t, i) => {
        const role = t.sample ? roleOfSample.get(t.sample) : undefined;
        const was = role ? at[role] : BACKING.flatMap((b) => (backingTracks(p, b.id).includes(i) ? backingTracks(now, b.id) : []))[0];
        if (was !== undefined && now.tracks[was]) t.muted = now.tracks[was].muted;
      });
      // the percussion chopped out of this take stays under the new beat
      if (chopTrack >= 0) p = carryBank(now, chopTrack, p);
      store.replace(p);
    } else {
      await library.create(title, p);
      wordData.project = library.current?.id ?? null;
    }
    store.setMode('session');
    onLoaded();
    engine.samplesReady();
  }
  async function work(says: string, f: () => Promise<void>) {
    if (busy || !wordData.word) return;
    busy = tl(says);
    error = '';
    hush();
    try { await tick(); await breathe(); await f(); } catch (e) { fail(e, 'Could not read the audio'); } finally { busy = ''; }
  }
  /** These parts made anew while the music goes on: with other takes, or (after a new crop) the same ones. */
  const remake = (roles: Role[], other: boolean) => work('Making the sound…', async () => {
    const setting = settingOf(store.get());
    const done: { role: Role; sound: Layers[Role]['sound']; baked: Layers[Role]['baked'] }[] = [];
    for (const role of roles) {
      await breathe();
      const was = flow.seeds[role] ?? 1;
      const { seed, layer } = other ? nextLayer(role, wordData.word!, setting, was, newSeed()) : { seed: was, layer: makeLayer(role, wordData.word!, setting, was) };
      flow.seeds[role] = seed;
      done.push({ role, ...(await ready(role, layer)) });
    }
    store.mixdown((p) => {
      for (const d of done) {
        const t = at[d.role];
        if (t === undefined) continue;
        putLayer(p, t, d.role, '', d.sound, d.baked);
        if (roles.length === 1) p.tracks[t].muted = false;
      }
    });
    onLoaded();
    engine.samplesReady();
    if (other && !playing) await toggle();
  });
  const allNew = () => remake(ROLES.map((r) => r.id).filter((r) => at[r] !== undefined), true);
  const style = (id: string) => work('Making the beat…', async () => {
    flow.genre = id;
    flow.seed = newSeed();
    await rebuild();
    if (!playing) await onToggle();
  });
  async function toggle() {
    if (!playing) store.setMode('session');
    await onToggle();
  }

  const isOn = (t: number | undefined) => t !== undefined && !!project.tracks[t] && !project.tracks[t].muted;
  const under = (b: Backing) => (mine ? backingTracks(project, b) : []);
  const mute = (tracks: number[], off: boolean) => store.mixdown((p) => { for (const t of tracks) p.tracks[t].muted = off; });
  const allUnder = $derived(BACKING.flatMap((b) => under(b.id)));
  const alone = $derived(allUnder.every((t) => !isOn(t)));
  /** The instruments out, or back in as they were at the start. */
  function solo() {
    if (!alone) mute(allUnder, true);
    else mute(BACKING.filter((b) => b.on).flatMap((b) => under(b.id)), false);
  }
  async function song() {
    if (busy) return;
    const roles = new Map(ROLES.flatMap((r) => (at[r.id] === undefined ? [] : [[at[r.id]!, r.id] as const])));
    const plan = wordSong(store.get(), flow.genre, flow.seed, roles, chopTrack);
    if (!plan) { error = tl('Everything is switched off: bring something in first.'); return; }
    if (playing) await onToggle();
    store.arrSong({ ...plan, marks: plan.marks.map((m) => ({ ...m, label: tl(m.label) })) });
    onSong();
  }
  function rename() {
    if (mine && library.current && library.current.name !== title) void library.rename(library.current.id, title);
  }
  /** the 16 steps of the bar that is playing: which of them the part plays */
  function lane(t: number | undefined): boolean[] {
    const row = t === undefined ? [] : project.patterns[0]?.steps[t] ?? [];
    const bar = playing && pos.pos >= 0 ? Math.floor((pos.pos % 64) / 16) * 16 : 0;
    return Array.from({ length: 16 }, (_, i) => !!row[bar + i]?.on);
  }

  // --- the word as it was said ---
  let hearing = $state(false);
  let node: AudioBufferSourceNode | null = null;
  function hush() {
    const n = node;
    node = null;
    hearing = false;
    try { n?.stop(); } catch { /* it had ended */ }
  }
  async function hearWord() {
    hush();
    const t = wordData.take;
    if (!t) return;
    await unlock();
    const ctx = Tone.getContext().rawContext as unknown as AudioContext;
    const x = piece(t.x, t.sampleRate, flow.from, flow.to);
    const buf = ctx.createBuffer(1, x.length, t.sampleRate);
    buf.copyToChannel(x, 0);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(ctx.destination);
    s.onended = () => { if (node === s) hush(); };
    s.start();
    node = s;
    hearing = true;
  }

  type Line = 'from' | 'to';
  const LINES: { id: Line; label: string }[] = [{ id: 'from', label: 'Start of the word' }, { id: 'to', label: 'End of the word' }];
  let box = $state<HTMLDivElement>();
  let drag = $state.raw<{ line: Line; id: number; was: number } | null>(null);
  let zoom = $state.raw<{ a: number; b: number } | null>(null);
  /** a look around the word: the silence of the take is not what the screen is for */
  const view = $derived.by(() => {
    const pad = Math.max(0.02, 0.15 * (flow.to - flow.from));
    return zoom ?? { a: Math.max(0, flow.from - pad), b: Math.min(1, flow.to + pad) };
  });
  const place = (v: number) => ((v - view.a) / (view.b - view.a)) * 100;
  function setLine(line: Line, v: number) {
    if (!take) return;
    const least = Math.min(0.5, (2 * MIN_HALF) / take.seconds);
    if (line === 'from') flow.from = Math.min(flow.to - least, Math.max(0, v));
    else flow.to = Math.max(flow.from + least, Math.min(1, v));
  }
  const recrop = () => work('Making a loop out of it…', async () => { look(); }).then(() => remake(ROLES.map((r) => r.id).filter((r) => at[r] !== undefined), false));
  function grab(e: PointerEvent, line: Line) {
    if (drag || busy) return;
    zoom = { ...view };
    drag = { line, id: e.pointerId, was: flow[line] };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function pull(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !box || !zoom) return;
    const r = box.getBoundingClientRect();
    setLine(drag.line, zoom.a + ((e.clientX - r.left) / r.width) * (zoom.b - zoom.a));
  }
  function letGo(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { line, was } = drag;
    drag = null;
    zoom = null;
    if (e.type !== 'pointerup') flow[line] = was;
    else if (flow[line] !== was) void recrop();
  }
  function nudge(e: KeyboardEvent, line: Line) {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d || !take || busy) return;
    e.preventDefault();
    e.stopPropagation();
    setLine(line, flow[line] + (d * (e.shiftKey ? 0.05 : 0.01)) / take.seconds);
    void recrop();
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
    const t = take, { from, to } = flow, { a, b } = view;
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
      g.fillStyle = role(p < from || p > to ? '--text-3' : '--track-1');
      bar(g, i * 5 + 1, m / top, h);
    });
  });

  // a card glows with its sound
  let cards: Partial<Record<Role, HTMLElement>> = {};
  $effect(() => {
    if (step !== 2) return;
    let id = 0;
    const run = () => {
      const l = engine.levels();
      // from -36 dB up: a level meter is in decibels, a light is not
      for (const r of ROLES) { const t = at[r.id]; cards[r.id]?.style.setProperty('--lit', (t === undefined ? 0 : Math.min(1, Math.max(0, ((l[t] ?? 0) - 0.4) / 0.5))).toFixed(2)); }
      id = requestAnimationFrame(run);
    };
    id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  });
</script>

{#snippet steps(t: number | undefined)}
  <span class="lane" aria-hidden="true">{#each lane(t) as hit, i}<i class:hit class:now={playing && pos.step === i}></i>{/each}</span>
{/snippet}

<section class="word s{step}" data-tour="ideas">
  <header>
    {#if step === 3}<button class="back" onclick={() => (flow.step = 2)}><Icon name="arrow-left" /> {title}</button>
    {:else}<button class="back" onclick={onClose}><Icon name="arrow-left" /> {tl('Ideas')}</button>{/if}
    <h2>{step === 3 ? tl('Chopper') : tl('One word, a whole track')}</h2>
  </header>

  {#if error}<p class="err" role="alert">{error}</p>{/if}

  {#if step === 1}
    <div class="stage">
      <p class="say">{busy || (recording ? tl('Say it now') : tl('Say one word, like “groove”'))}</p>
      <button class="rec" class:on={recording} disabled={!!busy} onclick={() => void toggleMic()} aria-pressed={recording} aria-label={recording ? tl('Stop') : tl('Record')}>
        <Icon name={recording ? 'stop' : 'mic'} size={56} />
      </button>
      <canvas class="live" class:show={recording} bind:this={liveCanvas} aria-hidden="true"></canvas>
      <p class="sub" role="status">{recording ? tl('Recording · {n} s. Tap to stop.', { n: clock.toFixed(1) }) : tl('Tap to record, tap again to stop. It plays at once as a loop made of your voice.')}</p>
      {#if !recording && !busy}
        <div class="row">
          <label class="btn">{tl('Load a file')}<input type="file" accept="audio/*" onchange={(e) => void pickFile(e)} hidden /></label>
          {#if take && mine}<button onclick={() => (flow.step = 2)}>{tl('Back to the last take')}</button>{/if}
        </div>
      {/if}
    </div>
  {:else if step === 3 && take}
    <Chopper {project} {store} {engine} {playing} {pos} {onToggle} {onLoaded} x={take.x} sampleRate={take.sampleRate} span={[flow.from, flow.to]} name={title} />
  {:else}
    <div class="top">
      <button class="go" class:on={playing} disabled={!!busy} onclick={() => void toggle()} aria-label={playing ? tl('Stop') : tl('Play')}><Icon name={playing ? 'stop' : 'play'} size={30} /></button>
      <div class="wave" bind:this={box} bind:clientWidth={width}>
        <canvas bind:this={canvas} aria-label={tl('Sample waveform')}></canvas>
        {#each LINES as l}
          <button class="line" class:held={drag?.line === l.id} style:left="{place(flow[l.id])}%" role="slider" aria-label={tl(l.label)}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(flow[l.id] * 100)} aria-valuetext="{(flow[l.id] * (take?.seconds ?? 0)).toFixed(2)} s"
            onpointerdown={(e) => grab(e, l.id)} onpointermove={pull} onpointerup={letGo} onpointercancel={letGo} onkeydown={(e) => nudge(e, l.id)}></button>
        {/each}
      </div>
    </div>
    <div class="row said">
      <input type="text" maxlength="24" aria-label={tl('The word')} placeholder={tl('The word')} bind:value={flow.word} onchange={rename} />
      <button onclick={() => (hearing ? hush() : void hearWord())} disabled={playing}><Icon name={hearing ? 'stop' : 'play'} /> {tl('Just the recording')}</button>
      <button onclick={async () => { if (playing) await onToggle(); flow.step = 1; }} disabled={!!busy}><Icon name="mic" /> {tl('Record again')}</button>
    </div>

    <p class="sub" role="status">{busy || tl('Tap a part to bring it in or take it out. The dice makes another one.')}</p>
    <div class="parts" role="group" aria-label={tl('Out of your word')}>
      {#each ROLES as r (r.id)}
        {@const t = at[r.id]}
        <div class="card" class:off={!isOn(t)} bind:this={cards[r.id]}>
          <button class="face" disabled={t === undefined} aria-pressed={isOn(t)} aria-label={tl(r.label)} onclick={() => t !== undefined && store.toggleMute(t)}>
            <span class="cname">{tl(r.label)}</span>
            <span class="hint">{tl(r.hint)}</span>
            {@render steps(t)}
          </button>
          <button class="dice" disabled={!!busy || t === undefined} onclick={() => void remake([r.id], true)} aria-label={tl('Another {name}', { name: tl(r.label) })} title={tl('Another {name}', { name: tl(r.label) })}><Icon name="dice" size={22} /></button>
        </div>
      {/each}
    </div>
    <div class="row">
      <button class="strong" onclick={() => void allNew()} disabled={!!busy}><Icon name="dice" /> {tl('Everything new')}</button>
      <button onclick={() => (flow.step = 3)} disabled={!!busy}><Icon name="scissors" /> {tl('Chop up some percussion')}</button>
      {#if chopTrack >= 0}<button aria-pressed={isOn(chopTrack)} class:sel={isOn(chopTrack)} onclick={() => store.toggleMute(chopTrack)}>{tl('Chops')}</button>{/if}
    </div>

    <div class="under">
      <span class="lbl">{tl('Under it')}</span>
      <div class="row left" role="group" aria-label={tl('Under it')}>
        {#each BACKING as b}
          {@const on = under(b.id).some(isOn)}
          <button class:sel={on} aria-pressed={on} disabled={!under(b.id).length} onclick={() => mute(under(b.id), on)}>{tl(b.label)}</button>
        {/each}
        <button onclick={solo}>{alone ? tl('Bring the beat back') : tl('Only the word')}</button>
        <button onclick={() => void style(flow.genre)} disabled={!!busy}><Icon name="dice" /> {tl('Another beat')}</button>
      </div>
      <div class="styles" role="group" aria-label={tl('Style')}>
        {#each GENRES as g}<button class:sel={flow.genre === g.id} aria-pressed={flow.genre === g.id} disabled={!!busy} onclick={() => void style(g.id)}>{tl(g.label)}</button>{/each}
      </div>
    </div>
    <div class="end">
      <button class="edit" onclick={onClips} disabled={!!busy}><Icon name="pencil" /> {tl('Edit the notes')}</button>
      <button class="main" disabled={!!busy} onclick={() => void song()}>{tl('Make it a whole song')} <Icon name="arrow-right" size={20} /></button>
    </div>
  {/if}
</section>

<style>
  .word { display: flex; flex-direction: column; gap: var(--s-3); padding: var(--s-1) 0; max-width: 1100px; width: 100%; margin: 0 auto; }
  header { display: flex; align-items: center; gap: var(--s-3); }
  h2 { margin: 0; font-size: var(--fs-display); }
  .back { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .sub { margin: 0; color: var(--text-2); font-size: var(--fs-body); text-align: center; }
  .err { margin: 0; color: var(--danger); font-size: var(--fs-body); text-align: center; }
  .row { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--s-2); }
  .row button, .btn { min-height: max(36px, var(--ctl)); padding: 0 var(--s-3); display: inline-flex; align-items: center; gap: 6px; }
  .btn { background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); cursor: pointer; }
  .stage { display: flex; flex-direction: column; align-items: center; gap: var(--s-4); padding: var(--s-6) 0; }
  .say { margin: 0; font-size: clamp(24px, 5vw, 40px); font-weight: 700; text-align: center; line-height: 1.15; }
  .rec { width: 160px; height: 160px; border-radius: 50%; padding: 0; display: grid; place-items: center; background: var(--surface-1); border: 4px solid var(--record); color: var(--record); }
  .rec.on { background: var(--record); color: var(--on-record); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 18px color-mix(in srgb, var(--record) 22%, transparent); } }
  .live { width: 100%; height: 96px; visibility: hidden; }
  .live.show { visibility: visible; }
  .top { display: flex; align-items: center; gap: var(--s-3); }
  .go { width: 72px; height: 72px; flex: none; border-radius: 50%; padding: 0; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .go.on { background: var(--on); color: var(--on-text); border-color: var(--on); }
  .wave { position: relative; flex: 1; min-width: 0; height: 96px; background: var(--canvas); border-radius: var(--r-panel); touch-action: pan-y; }
  .wave canvas { position: absolute; inset: var(--s-2) 0; width: 100%; height: calc(100% - 2 * var(--s-2)); }
  /* the drawing area is dark in both themes, and so are the colours on it */
  .wave, .live { --track-1: #ff9f5a; --text-3: #6f6f6f; }
  .line { position: absolute; top: 0; bottom: 0; width: 44px; min-width: 44px; margin-left: -22px; padding: 0; background: none; border: 0; border-radius: 0; cursor: ew-resize; touch-action: none; }
  .line::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 4px; margin-left: -2px; border-radius: 2px; background: #fff; }
  .line.held::before { box-shadow: 0 0 12px #fff; }
  .said input { width: 130px; min-height: max(36px, var(--ctl)); padding: 0 var(--s-2); font: inherit; font-weight: 700; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); }

  .parts { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s-2); }
  .card { --hue: var(--track-1); --lit: 0; display: flex; min-width: 0; border-radius: 12px; border: 2px solid var(--hue); overflow: hidden; background: color-mix(in srgb, var(--hue) calc(14% + 50% * var(--lit)), var(--surface-1)); }
  .card.off { border-color: var(--divider); background: var(--surface-1); }
  .card.off :is(.cname, .lane) { opacity: .55; }
  .face { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: stretch; gap: 4px; min-width: 0; min-height: 92px; padding: var(--s-2) var(--s-3); text-align: left; background: none; border: 0; border-radius: 0; opacity: 1; }
  .cname { font-weight: 700; font-size: var(--fs-title); }
  .hint { color: var(--text-2); font-size: var(--fs-label); line-height: 1.25; }
  .dice { flex: none; width: 52px; padding: 0; display: grid; place-items: center; background: none; border: 0; border-left: 1px solid var(--divider); border-radius: 0; }
  .lane { display: grid; grid-template-columns: repeat(16, 1fr); gap: 2px; margin-top: 4px; }
  .lane i { height: 8px; border-radius: 2px; background: color-mix(in srgb, var(--text-1) 16%, transparent); }
  .lane .hit { background: var(--hue); }
  .lane .now { outline: 2px solid var(--text-1); }
  .row .strong { font-weight: 700; }

  .under { display: flex; flex-direction: column; gap: var(--s-2); padding-top: var(--s-3); border-top: 1px solid var(--divider); }
  .lbl { font-weight: 700; }
  .left { justify-content: flex-start; }
  .styles { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .styles button { flex: none; min-height: max(32px, var(--ctl)); padding: 0 var(--s-3); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .end { display: flex; gap: var(--s-2); }
  .edit { display: inline-flex; align-items: center; gap: 6px; padding: 0 var(--s-3); }
  .main { flex: 1; min-height: 60px; padding: 0 var(--s-4); display: flex; align-items: center; justify-content: center; gap: var(--s-2); font-size: var(--fs-value); font-weight: 700; background: var(--accent); color: var(--on-accent); border-color: var(--accent); border-radius: 12px; }

  @media (max-width: 899px) { .parts { grid-template-columns: 1fr 1fr; } }
  @media (max-width: 599px) {
    .word { gap: var(--s-2); }
    /* the shell has a title, a way back and Play of its own */
    .s2 header, .go { display: none; }
    .wave { height: 64px; }
    .said input { width: 96px; flex: 1 1 96px; }
    .parts { gap: 6px; }
    .hint { display: none; }
    .face { min-height: 64px; padding: 6px 8px; }
    .cname { font-size: var(--fs-body); }
    .dice { width: 44px; }
    .lane { gap: 1px; }
    .lane i { height: 6px; }
    .lane .now { outline-width: 1px; }
    .styles { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .styles::-webkit-scrollbar { display: none; }
    .main { font-size: var(--fs-title); }
  }
  @media (prefers-reduced-motion: reduce) { .rec.on { animation: none; } }
</style>
