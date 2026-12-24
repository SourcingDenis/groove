<script lang="ts">
  import * as Tone from 'tone';
  import { onDestroy, tick, untrack } from 'svelte';
  import { unlock } from '../engine/context';
  import type { Engine } from '../engine/engine';
  import { newId, registerSample } from '../engine/samples';
  import { download, encodeWav } from '../export/wav';
  import { i18n, tl } from '../i18n.svelte';
  import { newSeed } from '../lab/generate';
  import { cyrillicOf, hasCyrillic, type Cyrillic } from '../lab/letters';
  import {
    KNOBS, knobsOf, MAX_SPEECH, placeWords, rollVoice, say, SPEECH_RATE, voiceById, VOICES, wordSlices,
    type Speech, type SpeechKnobs, type VoiceGroup,
  } from '../lab/speech';
  import type { Project } from '../model';
  import { noteName } from '../notes';
  import { saveSample } from '../store/persist';
  import type { Store } from '../store/store';
  import { MAX_TRACKS } from '../tracks';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import Knob from './simple/Knob.svelte';
  import { saidSamples, speech, speechText } from './speech.svelte';
  import { notifyUndo } from './toast.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    onLoaded: () => void;
    /** makes a whole track of the phrase (the Ideas page) */
    onTrack?: (audio: Blob, name: string) => Promise<void>;
    /** shows the clip the phrase went into */
    onClips?: () => void;
  }
  let { project, store, engine, onLoaded, onTrack, onClips }: Props = $props();

  const GROUPS: { id: VoiceGroup; label: string }[] = [{ id: 'female', label: 'Female' }, { id: 'male', label: 'Male' }, { id: 'robot', label: 'Robot' }];
  const text = $derived(speechText());
  const set = $derived(speech.set);
  const voice = $derived(voiceById(set.voice));
  const cyr = $derived<Cyrillic>(speech.cyr ?? cyrillicOf(text) ?? 'uk');
  const mine = $derived(knobsOf(set.voice));
  const touched = $derived(set.reverse || KNOBS.some((k) => set[k.key] !== mine[k.key]));

  // --- the voice: computed a moment after the last change, and swapped under a phrase that is being heard ---
  let said = $state.raw<Speech>({ x: new Float32Array(0), words: [] });
  const seconds = $derived(said.x.length / SPEECH_RATE);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let first = true;
  const make = () => {
    clearTimeout(timer);
    timer = undefined;
    said = say(text, cyr, $state.snapshot(speech.set));
  };
  $effect(() => {
    void text; void cyr; void $state.snapshot(speech.set);
    untrack(() => {
      if (first) { first = false; make(); return; }
      clearTimeout(timer);
      timer = setTimeout(() => {
        const was = seconds ? where() / seconds : 0;
        make();
        if (node) start(was * (said.x.length / SPEECH_RATE));
      }, 60);
    });
  });
  /** What is on the screen, also when a change is still waiting to be computed. */
  const now = () => { if (timer !== undefined) make(); return said; };

  // --- listening ---
  let playing = $state(false);
  let head = $state(-1);
  let node: AudioBufferSourceNode | null = null;
  let began = 0;
  let raf = 0;
  let gone = false;
  const ctx = () => Tone.getContext().rawContext as unknown as AudioContext;
  function where(): number {
    if (!node?.buffer) return 0;
    const t = Math.max(0, ctx().currentTime - began), d = node.buffer.duration;
    return node.loop ? t % d : Math.min(t, d);
  }
  function hush() {
    const n = node;
    node = null;
    playing = false;
    head = -1;
    cancelAnimationFrame(raf);
    try { n?.stop(); } catch { /* it had ended */ }
  }
  function start(at = 0) {
    hush();
    if (!said.x.length) return;
    const c = ctx();
    const buf = c.createBuffer(1, said.x.length, SPEECH_RATE);
    buf.copyToChannel(said.x, 0);
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = speech.loop;
    s.connect(c.destination);
    s.onended = () => { if (node === s) hush(); };
    s.start(0, at);
    began = c.currentTime - at;
    node = s;
    playing = true;
    const watch = () => {
      if (node !== s) return;
      head = where() / buf.duration;
      raf = requestAnimationFrame(watch);
    };
    watch();
  }
  async function listen(at = 0) {
    now();
    await unlock();
    if (!gone) start(at);
  }
  function setLoop() {
    speech.loop = !speech.loop;
    if (!node) return;
    // the clock starts anew: a loop that is let go ends with the round it is in
    const at = where();
    node.loop = speech.loop;
    began = ctx().currentTime - at;
  }
  onDestroy(() => { gone = true; clearTimeout(timer); hush(); });

  // --- the wave, a part for every word ---
  let canvas = $state<HTMLCanvasElement>();
  let width = $state(0);
  $effect(() => {
    const { x, words } = said;
    if (!canvas || !width) return;
    void i18n.lang;
    const g = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = width, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!x.length) return;
    const css = getComputedStyle(canvas);
    g.fillStyle = css.getPropertyValue('--border').trim();
    g.globalAlpha = 0.6;
    for (const q of words.slice(1)) g.fillRect(Math.round((q.from / (x.length / SPEECH_RATE)) * w), 0, 1, h);
    g.globalAlpha = 1;
    g.fillStyle = css.getPropertyValue('--wave').trim();
    const bars = Math.floor(w / 3), per = x.length / bars;
    for (let b = 0; b < bars; b++) {
      let top = 0;
      for (let i = Math.floor(b * per); i < (b + 1) * per; i++) top = Math.max(top, Math.abs(x[i] ?? 0));
      const tall = Math.max(1.5, top * (h - 12));
      g.fillRect(b * 3, (h - tall) / 2, 2, tall);
    }
  });
  /** the word being said at `t` seconds; -1 = none yet */
  const wordAt = (t: number) => said.words.filter((q) => q.from <= t).length - 1;
  const current = $derived(head < 0 ? -1 : wordAt(head * seconds + 0.01));
  function seek(e: MouseEvent) {
    if (!said.x.length) return;
    const r = canvas!.getBoundingClientRect();
    const t = ((e.clientX - r.left) / r.width) * seconds;
    void listen(said.words[wordAt(t)]?.from ?? 0);
  }

  // --- the voice and its knobs ---
  function choose(id: string) {
    const was = $state.snapshot(speech.set), from = knobsOf(was.voice), to = knobsOf(id);
    // knobs turned by hand stay; the rest go to where this voice has them
    const kept = Object.fromEntries(KNOBS.map((k) => [k.key, was[k.key] === from[k.key] ? to[k.key] : was[k.key]])) as unknown as SpeechKnobs;
    speech.set = { voice: id, reverse: was.reverse, ...kept };
  }
  const inGroup = $derived(VOICES.filter((q) => q.group === voice.group));
  const turn = (by: number) => choose(inGroup[(inGroup.indexOf(voice) + by + inGroup.length) % inGroup.length].id);
  const fmt = (key: keyof SpeechKnobs) => (n: number) =>
    key === 'pitch' ? `${n > 0 ? '+' : ''}${n} · ${noteName(voice.note + n)}` : `${Math.round(n * 100)}%`;
  function roll() {
    speech.set = rollVoice(newSeed(), set.voice);
    if (!playing) void tick().then(() => listen());
  }

  // --- out of here ---
  let error = $state('');
  let busy = $state(false);
  let notice = $state('');
  const name = () => text.trim().replace(/\s+/g, ' ').slice(0, 24);
  const wav = () => encodeWav([now().x], SPEECH_RATE);
  /** the track the phrase is on already */
  const at = $derived(project.tracks.findIndex((t) => t.kind === 'sampler' && !!t.sample && saidSamples.has(t.sample)));
  async function put() {
    if (busy) return;
    busy = true;
    error = notice = '';
    try {
      const { x, words } = now();
      const slices = wordSlices(words);
      const blob = encodeWav([x], SPEECH_RATE);
      const id = newId();
      await registerSample(id, blob);
      await saveSample(id, blob);
      saidSamples.add(id);
      const p = store.get();
      const scene = p.current, clip = p.patterns[scene];
      const placed = placeWords(slices, x.length / SPEECH_RATE, p.bpm, clip.length);
      const track = p.tracks.findIndex((t) => t.kind === 'sampler' && !!t.sample && saidSamples.has(t.sample));
      // the same number of words: only the voice is new, and steps moved by hand are not touched
      const keep = track >= 0 && p.tracks[track].slices === slices.length && clip.has[track] && clip.steps[track].some((s) => s.on);
      const to = store.putPhrase(track, { id, name: name() }, placed, { name: tl('Speech'), scene, keep });
      if (to < 0) { error = tl('Up to {n} tracks.', { n: MAX_TRACKS }); return; }
      hush();
      onLoaded();
      engine.samplesReady();
      const track1 = store.get().tracks[to].name;
      notice = keep ? tl('The voice on the track {track} is new, its steps are the same.', { track: track1 })
        : tl('The phrase is on the track {track}, a slice for every word.', { track: track1 });
      if (placed.left && !keep) notice += ` ${tl('The clip is too short for the whole phrase: words left out: {n}.', { n: placed.left })}`;
      notifyUndo(tl('Phrase put in the beat'), store);
    } catch (e) {
      error = e instanceof Error && e.message ? e.message : tl('Could not read the audio');
    } finally {
      busy = false;
    }
  }
  async function whole() {
    if (busy || !onTrack) return;
    busy = true;
    hush();
    try { await onTrack(wav(), name()); } finally { busy = false; }
  }
  const silent = $derived(!said.x.length);
</script>

<div class="speech">
  <div class="box">
    <div class="top">
      <div class="wave" bind:clientWidth={width}>
        <canvas bind:this={canvas} onclick={seek} aria-label={tl('Waveform of the phrase')}></canvas>
        {#if head >= 0}<i class="head" style:left={`${head * 100}%`}></i>{/if}
      </div>
      <button class="play" class:on={playing} onclick={() => (playing ? hush() : void listen())} disabled={silent} aria-label={playing ? tl('Stop') : tl('Play')}><Icon name={playing ? 'stop' : 'play'} size={26} /></button>
      <div class="tools">
        <button onclick={() => (speech.set = { voice: set.voice, reverse: false, ...mine })} disabled={!touched} aria-label={tl('Knobs back to default')} title={tl('Knobs back to default')}><Icon name="reset" size={18} /></button>
        <button onclick={roll} aria-label={tl('Another voice')} title={tl('Another voice')}><Icon name="dice" size={18} /></button>
        <button class:sel={speech.loop} aria-pressed={speech.loop} onclick={setLoop} aria-label={tl('Loop')} title={tl('Loop')}><Icon name="loop" size={18} /></button>
        <button class:sel={set.reverse} aria-pressed={set.reverse} onclick={() => (speech.set.reverse = !set.reverse)} aria-label={tl('Backwards')} title={tl('Backwards')}><Icon name="arrow-left" size={18} /></button>
      </div>
    </div>

    <p class="words" aria-hidden="true">{#each said.words as q, i}<span class:now={i === current}>{q.text}</span>{' '}{/each}</p>

    <textarea rows="2" maxlength={MAX_SPEECH} value={text} oninput={(e) => (speech.text = e.currentTarget.value)} placeholder={tl('Type a phrase')} aria-label={tl('Type a phrase')}></textarea>

    <div class="voices">
      <div class="seg" role="group" aria-label={tl('Voice')}>
        {#each GROUPS as g (g.id)}
          <button class:sel={voice.group === g.id} aria-pressed={voice.group === g.id} onclick={() => { if (voice.group !== g.id) choose(VOICES.find((q) => q.group === g.id)!.id); }}>{tl(g.label)}</button>
        {/each}
      </div>
      <div class="step">
        <button onclick={() => turn(-1)} aria-label={tl('Previous voice')}><Icon name="left" size={14} /></button>
        <span aria-live="polite">{voice.name}</span>
        <button onclick={() => turn(1)} aria-label={tl('Next voice')}><Icon name="right" size={14} /></button>
      </div>
      {#if hasCyrillic(text)}
        <div class="seg" role="group" aria-label={tl('Read as')}>
          <button class:sel={cyr === 'uk'} aria-pressed={cyr === 'uk'} onclick={() => (speech.cyr = 'uk')}>Українська</button>
          <button class:sel={cyr === 'ru'} aria-pressed={cyr === 'ru'} onclick={() => (speech.cyr = 'ru')}>Русский</button>
        </div>
      {/if}
    </div>

    <div class="knobs">
      {#each KNOBS as k (k.key)}
        <Knob label={tl(k.label)} value={set[k.key]} min={k.min} max={k.max} step={k.step} reset={mine[k.key]} origin={k.key === 'grit' || k.key === 'inflect' ? k.min : k.key === 'pitch' ? 0 : 1} format={fmt(k.key)} onChange={(n) => (speech.set[k.key] = Math.round(n * 100) / 100)} />
      {/each}
    </div>
  </div>

  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if notice}<p class="ok" role="status">{notice}{#if onClips} <button class="link" onclick={onClips}>{tl('Show the clips')}</button>{/if}</p>{/if}

  <div class="out">
    <button class="primary" onclick={put} disabled={silent || busy}>{at >= 0 ? tl('Update in the beat') : tl('Put in the beat')}</button>
    {#if onTrack}<button onclick={whole} disabled={silent || busy}>{tl('Make a track of it')}</button>{/if}
    <button onclick={() => download(wav(), 'speech.wav')} disabled={silent}>{tl('Save WAV')}</button>
    <Help article="speech" text={tl('The voice is computed here, without the internet. It reads English, Ukrainian and Russian. A capital vowel inside a Cyrillic word puts the stress on it.')} />
  </div>
</div>

<style>
  .speech { --wave: var(--accent); display: flex; flex-direction: column; gap: var(--s-2); container-type: inline-size; }
  .box { display: grid; gap: var(--s-2); padding: var(--s-2); background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); }
  .top { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: var(--s-2); }
  .wave { position: relative; min-width: 0; height: 92px; }
  canvas { display: block; width: 100%; height: 100%; background: var(--canvas); border: 1px solid var(--border); border-radius: var(--r-ctl); cursor: pointer; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; background: #fff; pointer-events: none; }
  .play { width: 92px; height: 92px; padding: 0; display: grid; place-items: center; color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 20%, var(--surface-2)); }
  .play.on { color: var(--text-1); }
  .tools { display: grid; grid-template-columns: repeat(2, 44px); gap: 4px; }
  .tools button { min-width: 0; min-height: 0; height: 44px; padding: 0; display: grid; place-items: center; }
  .words { margin: 0; min-height: 1.3em; font-family: var(--mono); font-size: var(--fs-label); color: var(--text-2); overflow-wrap: anywhere; }
  .words .now { color: var(--accent); }
  textarea { width: 100%; resize: vertical; font: inherit; font-size: var(--fs-title); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: var(--s-2) var(--s-3); user-select: text; -webkit-user-select: text; }
  .voices { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .seg { display: flex; flex: 1 1 200px; gap: 4px; }
  .seg button { flex: 1; }
  .step { display: grid; grid-template-columns: auto 1fr auto; align-items: center; flex: 1 1 180px; border: 1px solid var(--border); border-radius: var(--r-ctl); text-align: center; }
  .step button { border: 0; background: none; display: grid; place-items: center; }
  .knobs { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--s-2) 4px; }
  .out { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .out > button { flex: 1 1 auto; }
  .primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  p { margin: 0; font-size: var(--fs-body); }
  .err { color: var(--danger); }
  .link { min-height: 0; margin-left: 6px; padding: 0; border: 0; background: none; color: var(--accent); text-decoration: underline; }
  @container (max-width: 480px) {
    .top { grid-template-columns: minmax(0, 1fr) auto; }
    .wave { grid-column: 1 / -1; }
    .play { width: 100%; height: 52px; }
    .tools { grid-template-columns: repeat(4, 48px); }
    .tools button { height: 52px; }
    .knobs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .out .primary { flex-basis: 100%; min-height: 48px; }
  }
</style>
