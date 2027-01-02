<script lang="ts">
  import { MAX_TRACKS } from '../tracks';
  import { micSays } from '../engine/mic';
  import { showToast } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import MicSign from './MicSign.svelte';
  import Sign from './Sign.svelte';
  import * as Tone from 'tone';
  import { onMount, tick } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { unlock } from '../engine/context';
  import { decodeBlob, newId, registerSample, startMic, type MicTake } from '../engine/samples';
  import type { Engine, PlayPosition } from '../engine/engine';
  import WordTrack from './WordTrack.svelte';
  import { flow, startWord } from './word.svelte';
  import SpeechPanel from './SpeechPanel.svelte';
  import { speech } from './speech.svelte';
  import ClassicsPage from './ClassicsPage.svelte';
  import { classics } from './classics.svelte';
  import Chopper from './Chopper.svelte';
  import { chopping } from './chopper.svelte';
  import { MAX_SOURCE } from '../lab/chopper';
  import { findWord } from '../lab/word';
  import type { Store } from '../store/store';
  import type { Library } from '../store/library';
  import { defaultProject, type Project } from '../model';
  import { blobToWav, renderProject, renderSeconds } from '../export/render';
  import { download } from '../export/wav';
  import { deleteIdea, listIdeas, saveIdea, saveSample } from '../store/persist';
  import { mulberry32, randomPatch } from '../lab/genome';
  import { MOODS, newSeed } from '../lab/generate';
  import { pitchClassName, SCALES } from '../notes';
  import type { Key } from '../model';
  import {
    anySpark, filterIdeas, fmtSeconds, freeScene, ideaName, loopProject, makeSpark, missingKinds, SPARK_WHATS, sparkProject, sparkTargets,
    type Idea, type IdeaFilter, type Spark, type SparkWhat,
  } from '../ideas';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    library: Library;
    pos: PlayPosition;
    playing: boolean;
    onToggle: () => Promise<void>;
    /** the project has just been laid out as a song: show it and play it */
    onSong: () => void;
    /** a sample was put into the project (the sampler redraws) */
    onLoaded: () => void;
    /** open the clip grid after an idea went into the project; `message` says what happened (this page is left behind) */
    onShowClips: (message?: string) => void;
    /** a phrase was handed to Muse: open that page */
    onMuse: () => void;
  }
  let { project, store, engine, library, pos, playing, onToggle, onSong, onLoaded, onShowClips, onMuse }: Props = $props();

  const LOOPS = 2;
  const MAX_VOICE = 120;

  let ideas = $state<Idea[]>([]);
  let filter = $state<IdeaFilter>('all');
  let query = $state('');
  let busy = $state('');
  let error = $state('');
  let notice = $state('');
  const shown = $derived(filterIdeas(ideas, filter, query));
  const counts = $derived({ all: ideas.length, fav: ideas.filter((i) => i.fav).length });

  onMount(() => {
    void listIdeas().then((l) => (ideas = l));
    return () => { stopPlay(); void stopMic(true); };
  });

  // --- playback: one sound at a time, straight to the speakers (not through the project's mixer) ---
  let playingId = $state<string | null>(null);
  let node: AudioBufferSourceNode | null = null;
  const decoded = new Map<Blob, AudioBuffer>();
  function stopPlay() {
    try { node?.stop(); } catch { /* already stopped */ }
    node = null;
    playingId = null;
  }
  async function play(id: string, blob: Blob, loopSec?: number) {
    stopPlay();
    error = '';
    try {
      await unlock();
      const ctx = Tone.getContext().rawContext as AudioContext;
      let buf = decoded.get(blob);
      if (!buf) { buf = await decodeBlob(blob); decoded.set(blob, buf); }
      const s = ctx.createBufferSource();
      s.buffer = buf;
      if (loopSec && loopSec < buf.duration) { s.loop = true; s.loopStart = 0; s.loopEnd = loopSec; }
      s.connect(ctx.destination);
      s.onended = () => { if (node === s) { node = null; playingId = null; } };
      s.start();
      node = s;
      playingId = id;
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    }
  }
  const toggle = (i: Idea) => (playingId === i.id ? stopPlay() : void play(i.id, i.audio, i.loopSec));

  async function keep(idea: Idea) {
    if (!(await saveIdea(idea))) notice = tl('Storage is blocked: the idea stays only until you close the page.');
    ideas = [idea, ...ideas.filter((i) => i.id !== idea.id)];
  }
  async function update(id: string, patch: Partial<Idea>) {
    const i = ideas.findIndex((x) => x.id === id);
    if (i < 0) return;
    const next = { ...ideas[i], ...patch };
    ideas[i] = next;
    await saveIdea($state.snapshot(next) as Idea);
  }
  async function remove(id: string) {
    const gone = $state.snapshot(ideas.find((i) => i.id === id)) as Idea | undefined;
    if (playingId === id) stopPlay();
    ideas = ideas.filter((i) => i.id !== id);
    await deleteIdea(id);
    if (gone) showToast({ message: tl('Idea deleted'), undo: () => void saveIdea(gone).then(async () => (ideas = await listIdeas())) });
  }

  // --- 1. a phrase, a melody, a sound: the microphone, one tap to start, one to stop ---
  let mic = $state.raw<MicTake | null>(null);
  let recording = $state(false);
  let recStart = 0;
  let recClock = $state(0);
  let recTimer: ReturnType<typeof setInterval> | undefined;
  async function toggleMic() {
    error = '';
    notice = '';
    if (recording) { await stopMic(); return; }
    stopPlay();
    try {
      mic = await startMic();
    } catch (e) {
      error = tl(micSays(e));
      return;
    }
    recording = true;
    recStart = Date.now();
    recClock = 0;
    recTimer = setInterval(() => {
      recClock = (Date.now() - recStart) / 1000;
      if (recClock >= MAX_VOICE) void stopMic();
    }, 250);
  }
  async function stopMic(discard = false) {
    if (!mic) return;
    clearInterval(recTimer);
    const m = mic;
    mic = null;
    recording = false;
    const blob = await m.stop();
    if (discard || !blob.size) return;
    let seconds = (Date.now() - recStart) / 1000;
    try { seconds = (await decodeBlob(blob)).duration; } catch { /* keep the clock's length */ }
    const now = Date.now();
    const idea: Idea = {
      id: newId(), kind: 'voice', name: ideaName(tl('Voice'), now), note: '', fav: false, created: now,
      bpm: project.bpm, key: { ...project.key }, seconds, audio: blob,
    };
    await keep(idea);
    renaming = idea.id;
  }

  // --- one word, a whole track (WordTrack.svelte) ---
  let wordTrack = $state<WordTrack>();
  function openWord() {
    stopPlay();
    error = notice = '';
    startWord();
    window.scrollTo(0, 0);
  }
  async function wordOf(i: Idea) {
    openWord();
    // "groove 14:05" was the word "groove"; "Voice 14:05" says nothing
    const said = i.name.replace(/ \d\d:\d\d$/, '').slice(0, 24);
    if (said !== tl('Voice')) flow.word = said;
    await tick();
    await wordTrack?.adopt(i.audio, false);
  }
  function openSpeech() {
    stopPlay();
    error = notice = '';
    speech.open = true;
    window.scrollTo(0, 0);
  }
  function openClassics(film: boolean) {
    classics.film = film;
    stopPlay();
    error = notice = '';
    classics.open = true;
    window.scrollTo(0, 0);
  }
  /** A phrase said by the app is a word like any other: a whole track is made of it. */
  async function trackOf(audio: Blob, name: string) {
    speech.open = false;
    openWord();
    flow.word = name.slice(0, 24);
    await tick();
    await wordTrack?.adopt(audio, true);
  }
  /** Any idea is something to make percussion of; it goes into the open project (Chopper.svelte). */
  async function chopUp(i: Idea) {
    stopPlay();
    error = notice = '';
    try {
      const buf = await decodeBlob(i.audio);
      const all = new Float32Array(buf.length);
      for (let c = 0; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((v, k) => { all[k] += v / buf.numberOfChannels; });
      const max = all.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
      if (max < 0.005) throw new Error(tl('There is nothing to hear in it.'));
      const most = MAX_SOURCE * buf.sampleRate;
      // the silence before the first sound is not worth a part of the fifteen seconds
      const first = Math.max(0, all.findIndex((v) => Math.abs(v) > max * 0.05) - Math.round(0.02 * buf.sampleRate));
      const x = all.slice(first, first + most);
      const w = findWord(x, buf.sampleRate);
      chopping.source = { x, sampleRate: buf.sampleRate, name: i.name, span: x.length > 3 * buf.sampleRate ? [0, 1] : [w.from, w.to], long: all.length - first > most };
      window.scrollTo(0, 0);
    } catch (e) { error = e instanceof Error && e.message ? e.message : tl('Could not read the audio'); }
  }
  function keepWord(audio: Blob, seconds: number, name: string) {
    const now = Date.now();
    void keep({ id: newId(), kind: 'voice', name: ideaName(name, now), note: '', fav: false, created: now, bpm: project.bpm, key: { ...project.key }, seconds, audio });
  }

  // --- 2. a spark: a random line with a random sound, in the project's key and tempo ---
  let sparkWhat = $state<SparkWhat | 'any'>('any');
  let spark = $state<{ spark: Spark; audio: Blob; loopSec: number; seconds: number; project: Project } | null>(null);
  /** what `busy` is about: a sound is made, or a loop is written down */
  let sparking = $state(false);
  async function renderSpark(s: Spark) {
    busy = tl('Making a spark…');
    sparking = true;
    error = '';
    try {
      const p = sparkProject(s, project.bpm);
      const audio = await renderProject(p, { loops: LOOPS, scene: true });
      spark = { spark: s, audio, project: p, loopSec: renderSeconds(p, LOOPS), seconds: renderSeconds(p, LOOPS) };
      await play('spark', audio, spark.loopSec);
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not render');
    } finally {
      busy = '';
      sparking = false;
    }
  }
  function newSpark() {
    const seed = newSeed();
    void renderSpark(sparkWhat === 'any' ? anySpark(project.key, seed) : makeSpark(sparkWhat, project.key, seed));
  }
  /** same notes, new sounds */
  function newSound() {
    if (!spark) return;
    const rng = mulberry32(newSeed());
    const s = $state.snapshot(spark.spark) as Spark;
    void renderSpark({ ...s, parts: s.parts.map((p) => ({ ...p, patch: randomPatch(p.kind, rng) })) });
  }
  const moodLabel = (id: string) => tl(MOODS.find((m) => m.id === id)?.label ?? id);
  const whatLabel = (w: SparkWhat) => tl(SPARK_WHATS.find((x) => x.id === w)?.label ?? w);
  async function keepSpark() {
    if (!spark) return;
    const now = Date.now();
    const s = $state.snapshot(spark) as NonNullable<typeof spark>;
    await keep({
      id: newId(), kind: 'spark', name: ideaName(`${tl('Spark')} · ${whatLabel(s.spark.what)}`, now), note: '', fav: true, created: now,
      bpm: project.bpm, key: { ...project.key }, seconds: s.seconds + 2.5, loopSec: s.loopSec, audio: s.audio, spark: s.spark, project: s.project,
    });
    if (playingId === 'spark') stopPlay();
    spark = null;
    notice = tl('Kept. Find it in the list below.');
  }

  // --- 3. the loop playing now: the current scene, rendered, with the whole project to come back to ---
  async function keepLoop() {
    busy = tl('Rendering…');
    error = '';
    notice = '';
    try {
      const snap = loopProject($state.snapshot(project) as Project);
      const audio = await renderProject(snap, { loops: LOOPS, scene: true });
      const loopSec = renderSeconds({ ...snap, arr: [] }, LOOPS);
      const now = Date.now();
      const scene = snap.patterns[snap.current]?.name ?? '';
      await keep({
        id: newId(), kind: 'loop', name: ideaName(`${tl('Loop')} ${scene}`.trim(), now), note: '', fav: false, created: now,
        bpm: snap.bpm, key: { ...snap.key }, seconds: loopSec + 2.5, loopSec, audio, project: snap,
      });
      notice = tl('Loop kept: the scene and the whole project as it is now.');
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not render');
    } finally {
      busy = '';
    }
  }

  // --- from an idea to a track ---
  async function intoSampler(i: Idea) {
    error = '';
    notice = '';
    try {
      let idx = store.get().tracks.findIndex((t) => t.kind === 'sampler');
      if (idx < 0) {
        store.addTrack('sampler');
        idx = store.get().tracks.findIndex((t) => t.kind === 'sampler');
        if (idx < 0) throw new Error(tl('Up to {n} tracks.', { n: MAX_TRACKS }));
      }
      const id = newId();
      await registerSample(id, i.audio);
      await saveSample(id, i.audio);
      store.setSample(idx, id, i.name);
      onLoaded();
      notice = tl('“{name}” is in the sampler track: slice it and place it on steps.', { name: i.name });
    } catch (e) {
      error = e instanceof Error ? e.message : tl('Could not read the audio');
    }
  }

  /** a spark's parts go into this project: its sounds on the matching tracks, its notes in a free scene */
  function sparkHere(s: Spark) {
    error = '';
    for (const k of missingKinds(store.get(), s)) store.addTrack(k);
    const p = store.get();
    const tracks = sparkTargets(p, s);
    if (tracks.some((t) => t < 0)) { error = tl('Up to {n} tracks.', { n: MAX_TRACKS }); return; }
    let scene = freeScene(p, tracks);
    const overwrote = scene < 0;
    if (overwrote) scene = p.current;
    tracks.forEach((t, n) => store.setPatch(t, s.parts[n].patch));
    store.setPhrase(scene, s.bars, tracks.map((t, n) => ({ track: t, hits: s.parts[n].hits })));
    store.selectPattern(scene);
    notice = overwrote
      ? tl('Written into the current scene (no free scene left); undo brings the old clips back.')
      : tl('Written into scene {n} with its sounds. Undo takes it back.', { n: scene + 1 });
    onShowClips(notice);
  }

  async function openAsProject(i: Idea) {
    error = '';
    stopPlay();
    if (i.project) {
      await library.create(i.name, i.project);
    } else {
      // a recording starts a project of its own, in the sampler, at the tempo it was caught at
      const p = defaultProject();
      p.bpm = i.bpm;
      p.key = { ...i.key };
      await library.create(i.name, p);
      await intoSampler(i);
    }
    notice = tl('Opened as a new project: “{name}”.', { name: i.name });
    onShowClips(notice);
  }

  async function saveFile(i: Idea) {
    const blob = i.kind === 'voice' ? await blobToWav(i.audio) : i.audio;
    download(blob, `${i.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'idea'}.wav`);
  }

  // --- naming and notes ---
  let renaming = $state<string | null>(null);
  let noting = $state<string | null>(null);
  function rename(i: Idea, v: string) {
    renaming = null;
    if (v.trim() && v.trim() !== i.name) void update(i.id, { name: v.trim() });
  }
  const focus = (el: HTMLElement) => { el.focus(); if (el instanceof HTMLInputElement) el.select(); };

  const KIND_ICON: Record<Idea['kind'], IconName> = { voice: 'mic', spark: 'spark', loop: 'loop' };
  const KIND_LABEL: Record<Idea['kind'], string> = { voice: 'Voice', spark: 'Spark', loop: 'Loop' };
  const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const FILTERS: { id: IdeaFilter; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'fav', label: '♥' }, { id: 'voice', label: 'Voice' }, { id: 'spark', label: 'Spark' }, { id: 'loop', label: 'Loop' },
  ];
  const keyLabel = (k: Key) => `${pitchClassName(k.root)} ${tl(SCALES[k.scale]?.label ?? '')}`.trim();
</script>

{#if flow.open}
  <WordTrack bind:this={wordTrack} {project} {store} {engine} {library} {pos} {playing} {onToggle} onTake={keepWord} {onLoaded} {onSong}
    onClips={() => onShowClips()} onClose={() => { flow.open = false; window.scrollTo(0, 0); }} />
{:else if chopping.source}
  {@const s = chopping.source}
  <section class="ideas" data-tour="ideas">
    <header>
      <button class="back" onclick={() => (chopping.source = null)}><Icon name="arrow-left" /> {tl('Ideas')}</button>
      <h2>{tl('Chopper')}</h2>
      <span class="sub">{s.name}</span>
    </header>
    <p class="sub">{tl('The chops go into the project that is open, as one sampler track.')}{#if s.long} {tl('Only the first {n} seconds are used.', { n: MAX_SOURCE })}{/if}</p>
    <Chopper {project} {store} {engine} {playing} {pos} {onToggle} {onLoaded} x={s.x} sampleRate={s.sampleRate} span={s.span} name={s.name} />
    <div class="row acts"><button onclick={() => onShowClips()}><Icon name="pencil" /> {tl('Edit the notes')}</button></div>
  </section>
{:else if speech.open}
  <section class="ideas" data-tour="ideas">
    <header>
      <button class="back" onclick={() => { speech.open = false; window.scrollTo(0, 0); }}><Icon name="arrow-left" /> {tl('Ideas')}</button>
      <h2>{tl('Text to speech')}</h2>
    </header>
    <SpeechPanel {project} {store} {engine} {onLoaded} onTrack={trackOf} onClips={() => onShowClips()} />
  </section>
{:else if classics.open}
  <section class="ideas" data-tour="ideas">
    <header>
      <button class="back" onclick={() => { classics.open = false; window.scrollTo(0, 0); }}><Icon name="arrow-left" /> {tl('Ideas')}</button>
      <h2>{classics.film ? tl('Cinema') : tl('El Clásico')}</h2>
      <Help article="classics" text={classics.film ? tl('Spy, western, horror and more: phrases written on the spot in the manner of film music.') : tl('Motifs of Bach, Beethoven and others: see the notes, hear them with your sound, take them into the beat.')} />
    </header>
    <ClassicsPage {project} {store} {engine} onShowClips={() => onShowClips()} {onMuse} />
  </section>
{:else}
<section class="ideas" data-tour="ideas">
  <header>
    <h2>{tl('Ideas')}</h2>
    <Help article="ideas" text={tl('Catch it before it is gone: sing a phrase, spark a random sound, keep the loop that is playing. Good ones become tracks later.')} />
  </header>

  <button class="hero" onclick={openWord} disabled={!!busy || recording}>
    <span class="ht">{tl('One word, a whole track')}</span>
    <span class="hs">{tl('Say one word: it becomes a hook, a melody, percussion and a choir, looping at once.')}</span>
    <span class="path" aria-hidden="true">
      <Icon name="mic" size={22} /><i></i><Icon name="loop" size={22} /><i></i><Icon name="nav-arrange" size={22} />
    </span>
  </button>

  <button class="say" onclick={openSpeech} disabled={!!busy || recording}>
    <Icon name="wave" size={22} />
    <span class="t">{tl('Text to speech')}</span>
    <span class="s">{tl('Type a phrase: a robot, a woman or a man says it in your beat.')}</span>
  </button>

  <button class="say" onclick={() => openClassics(false)} disabled={!!busy || recording}>
    <Icon name="notes" size={22} />
    <span class="t">{tl('El Clásico')}</span>
    <span class="s">{tl('Bach, Beethoven and company: ready motifs for your beat.')}</span>
  </button>

  <button class="say" onclick={() => openClassics(true)} disabled={!!busy || recording}>
    <Icon name="film" size={22} />
    <span class="t">{tl('Cinema')}</span>
    <span class="s">{tl('A spy, a duel, a chase: new phrases in the manner of film music.')}</span>
  </button>

  <div class="capture">
    <button class="big mic" class:on={recording} onclick={toggleMic} aria-pressed={recording}>
      <span class="ico" aria-hidden="true"><Icon name={recording ? 'stop' : 'record'} size={22} /></span>
      <span class="t">{recording ? tl('Stop · {time}', { time: fmtSeconds(recClock) }) : tl('Record')}</span>
      <span class="s">{tl('a phrase, a hum, a sound')}</span>
      {#if recording && mic}<span class="ear"><MicSign stream={mic.stream} size={44} plain /></span>{/if}
    </button>
    <button class="big" onclick={newSpark} disabled={!!busy || recording}>
      <span class="ico" aria-hidden="true"><Icon name="spark" size={22} /></span>
      <span class="t">{tl('Spark')}</span>
      <span class="s">{tl('a random line with a random sound')}</span>
    </button>
    <button class="big" onclick={keepLoop} disabled={!!busy || recording}>
      <span class="ico" aria-hidden="true"><Icon name="loop" size={22} /></span>
      <span class="t">{tl('Keep this loop')}</span>
      <span class="s">{tl('the scene playing now, {key}, {bpm} BPM', { key: keyLabel(project.key), bpm: project.bpm })}</span>
    </button>
  </div>

  <div class="chips" role="group" aria-label={tl('What to spark')}>
    <button class:sel={sparkWhat === 'any'} aria-pressed={sparkWhat === 'any'} onclick={() => (sparkWhat = 'any')}>{tl('Anything')}</button>
    {#each SPARK_WHATS as w}
      <button class:sel={sparkWhat === w.id} aria-pressed={sparkWhat === w.id} onclick={() => (sparkWhat = w.id)}>{tl(w.label)}</button>
    {/each}
  </div>

  {#if busy}<p class="sub wait" role="status"><Sign name={sparking ? 'waves' : 'tape'} /> {busy}</p>{/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if notice}<p class="ok" role="status">{notice}</p>{/if}

  {#if spark}
    <div class="spark">
      <div class="row">
        <button class="play" class:on={playingId === 'spark'} onclick={() => (playingId === 'spark' ? stopPlay() : void play('spark', spark!.audio, spark!.loopSec))} aria-label={playingId === 'spark' ? tl('Stop') : tl('Play')}><Icon name={playingId === 'spark' ? 'stop' : 'play'} size={18} /></button>
        <div class="meta">
          <strong>{tl('Spark')} · {whatLabel(spark.spark.what)}</strong>
          <span class="sub">{[spark.spark.mood ? moodLabel(spark.spark.mood) : '', keyLabel(spark.spark.key), `${project.bpm} BPM`].filter(Boolean).join(' · ')}</span>
          <span class="sub seed">{tl('seed {seed}', { seed: spark.spark.seed })}</span>
        </div>
        <button class="fav" aria-label={tl('Discard')} title={tl('Discard')} onclick={() => { if (playingId === 'spark') stopPlay(); spark = null; }}><Icon name="close" size={18} /></button>
      </div>
      <div class="row acts">
        <button class="primary" onclick={keepSpark} disabled={!!busy}><Icon name="heart" /> {tl('Keep it')}</button>
        <button onclick={newSpark} disabled={!!busy}><Icon name="dice" /> {tl('Another')}</button>
        <button onclick={newSound} disabled={!!busy}>{tl('Same notes, new sound')}</button>
      </div>
    </div>
  {/if}

  <div class="bar">
    <div class="chips" role="group" aria-label={tl('Show')}>
      {#each FILTERS as f}
        <button class:sel={filter === f.id} aria-pressed={filter === f.id} onclick={() => (filter = f.id)}>
          {#if f.id === 'fav'}<Icon name="heart" /><span class="sr">{tl('Favourite')}</span>{:else}{tl(f.label)}{/if}{#if f.id === 'all'}&nbsp;{counts.all}{:else if f.id === 'fav'}&nbsp;{counts.fav}{/if}
        </button>
      {/each}
    </div>
    <input class="search" type="search" bind:value={query} placeholder={tl('Search names and notes')} aria-label={tl('Search names and notes')} />
  </div>

  {#if !ideas.length}
    <p class="empty">{tl('No ideas yet. Tap Record and sing the thing stuck in your head, or tap Spark until something makes you smile.')}</p>
  {:else if !shown.length}
    <p class="empty">{tl('Nothing matches.')}</p>
  {/if}

  <ul class="list">
    {#each shown as i (i.id)}
      <li class="idea" class:playing={playingId === i.id}>
        <div class="row">
          <button class="play" class:on={playingId === i.id} onclick={() => toggle(i)} aria-label={playingId === i.id ? tl('Stop') : tl('Play')}><Icon name={playingId === i.id ? 'stop' : 'play'} size={18} /></button>
          <div class="meta">
            {#if renaming === i.id}
              <input class="name" value={i.name} use:focus aria-label={tl('Name')}
                onblur={(e) => rename(i, e.currentTarget.value)}
                onkeydown={(e) => { if (e.key === 'Enter') rename(i, e.currentTarget.value); else if (e.key === 'Escape') renaming = null; }} />
            {:else}
              <button class="title" onclick={() => (renaming = i.id)} title={tl('Rename')}>{i.name}</button>
            {/if}
            <span class="sub"><Icon name={KIND_ICON[i.kind]} size={14} /> {tl(KIND_LABEL[i.kind])} · {fmtSeconds(i.loopSec ?? i.seconds)} · {keyLabel(i.key)} · {i.bpm} BPM · {when(i.created)}</span>
          </div>
          <button class="fav" class:on={i.fav} aria-pressed={i.fav} aria-label={tl('Favourite')} onclick={() => void update(i.id, { fav: !i.fav })}><Icon name="heart" fill={i.fav} size={18} /></button>
        </div>
        {#if noting === i.id}
          <textarea value={i.note} use:focus rows="2" placeholder={tl('Words, chords, where it could go…')} aria-label={tl('Your note')}
            onblur={(e) => { noting = null; void update(i.id, { note: e.currentTarget.value }); }}></textarea>
        {:else if i.note}
          <button class="note" onclick={() => (noting = i.id)}>{i.note}</button>
        {/if}
        <div class="row acts">
          {#if i.kind === 'spark' && i.spark}
            <button class="primary" onclick={() => sparkHere(i.spark!)}>{tl('Into this project')}</button>
          {:else if i.kind === 'voice'}
            <button class="primary" onclick={() => void wordOf(i)}>{tl('Make a track of it')}</button>
            <button onclick={() => void intoSampler(i)}>{tl('Into the sampler')}</button>
          {:else}
            <button class="primary" onclick={() => void intoSampler(i)}>{tl('Into the sampler')}</button>
          {/if}
          <button onclick={() => void chopUp(i)}><Icon name="scissors" /> {tl('Chop it up')}</button>
          <button onclick={() => void openAsProject(i)}>{tl('Start a project')}</button>
          {#if !i.note && noting !== i.id}<button onclick={() => (noting = i.id)}>{tl('Add a note')}</button>{/if}
          <button onclick={() => void saveFile(i)}>WAV</button>
          <button class="danger" aria-label={tl('Delete idea')} onclick={() => void remove(i.id)}><Icon name="close" /></button>
        </div>
      </li>
    {/each}
  </ul>
</section>
{/if}

<style>
  .ideas { --round: max(var(--ctl), 32px); display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-1) 0; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--s-2); }
  header h2 { margin: 0; font-size: var(--fs-display); }
  .sub { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .meta .sub { overflow-wrap: anywhere; }
  .ok { margin: 0; font-size: var(--fs-body); color: var(--text-1); }
  .back { display: inline-flex; align-items: center; gap: 4px; }
  .hero {
    display: grid; grid-template-columns: 1fr auto; column-gap: var(--s-4); align-items: center; text-align: left; padding: var(--s-4);
    border-radius: var(--r-panel); background: var(--surface-2);
  }
  .ht { font-size: var(--fs-display); font-weight: 700; }
  .hs { grid-row: 2; color: var(--text-1); font-size: var(--fs-body); }
  .path { grid-row: 1 / 3; grid-column: 2; display: flex; align-items: center; gap: 6px; }
  .path i { width: 14px; height: 2px; background: currentColor; }
  @media (max-width: 599px) { .hero { grid-template-columns: 1fr; row-gap: 6px; } .path { grid-row: 3; grid-column: 1; } }
  .say { display: grid; grid-template-columns: auto 1fr; column-gap: var(--s-3); align-items: center; text-align: left; min-height: 64px; padding: var(--s-2) var(--s-4); border-radius: var(--r-panel); background: var(--surface-1); }
  .say :global(svg) { grid-row: 1 / 3; }
  .say .t { font-size: var(--fs-title); font-weight: 600; color: var(--text-1); }
  .say .s { font-size: var(--fs-caption); color: var(--text-2); }
  .capture { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s-2); }
  .big {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left;
    min-height: 104px; padding: var(--s-3); border-radius: var(--r-panel); background: var(--surface-1);
  }
  .big .ico { font-size: var(--fs-big); line-height: 1; }
  .big .t { font-size: var(--fs-title); font-weight: 600; color: var(--text-1); }
  .big .s { font-size: var(--fs-caption); color: var(--text-2); }
  .mic .ico { color: var(--danger); }
  .mic { position: relative; }
  .mic.on { background: var(--record); }
  .ear { position: absolute; right: var(--s-3); top: 50%; transform: translateY(-50%); color: var(--on-record); }
  .mic.on .ico, .mic.on .t, .mic.on .s { color: var(--on-record); }
  @media (max-width: 599px) {
    .capture { grid-template-columns: 1fr 1fr; }
    .capture .big { min-height: 88px; }
    .capture .mic { grid-column: 1 / -1; min-height: 64px; display: grid; grid-template-columns: auto 1fr; grid-template-areas: 'ico t' 'ico s'; column-gap: var(--s-3); align-items: center; }
    .mic .ico { grid-area: ico; }
    .mic .t { grid-area: t; }
    .mic .s { grid-area: s; }
  }
  .chips { scroll-snap-type: x proximity; scroll-padding-inline: var(--s-2); margin: 0 calc(-1 * var(--s-2)); padding: 0 var(--s-2); }
  .chips button { scroll-snap-align: start; }
  @media (min-width: 900px) { .chips { flex-wrap: wrap; overflow: visible; margin: 0; padding: 0; } }
  .chips button { padding: 0 12px; }
  .spark, .idea { display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-2); list-style: none; background: var(--surface-1); border-radius: var(--r-panel); }
  .idea.playing { box-shadow: inset 0 0 0 2px var(--on); }
  .row { display: flex; align-items: center; gap: var(--s-2); }
  .acts { flex-wrap: wrap; gap: 4px; }
  .acts button { padding: 0 12px; }
  /* a narrow screen: the main button across the card, the rest share the rows under it and never get narrower than their words */
  @media (max-width: 599px) {
    .acts button { flex: 1 1 auto; padding: 0 10px; }
    .acts .primary { flex-basis: 100%; min-height: 48px; }
    .acts .danger { flex: 0 0 var(--ctl); padding: 0; }
  }
  .play { width: var(--round); height: var(--round); padding: 0; display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 50%; font-size: var(--fs-title); }
  .play.on { background: var(--on); color: var(--on-text); }
  .meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .meta strong { font-size: var(--fs-body); }
  .title { background: none; border: 0; padding: 0; min-height: 0; text-align: left; font-weight: 600; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { min-height: 32px; }
  .fav { width: var(--round); height: var(--round); padding: 0; display: inline-flex; align-items: center; justify-content: center; flex: none; font-size: var(--fs-value); background: none; color: var(--text-2); }
  .fav.on { color: var(--on); }
  .note { background: none; border: 0; padding: 0; min-height: 0; text-align: left; color: var(--text-2); font-size: var(--fs-label); white-space: pre-wrap; }
  textarea { width: 100%; box-sizing: border-box; padding: var(--s-2); }
  .bar { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; justify-content: space-between; margin-top: var(--s-2); }
  .search { flex: 1 1 100%; min-width: 160px; padding: 0 var(--s-3); }
  .bar { position: sticky; top: 0; z-index: 2; background: var(--surface-0); padding: var(--s-1) 0; }
  @media (min-width: 600px) { .search { flex: 1; } }
  .list { display: flex; flex-direction: column; gap: var(--s-2); margin: 0; padding: 0; }
  .empty { margin: var(--s-4) 0; text-align: center; color: var(--text-2); font-size: var(--fs-body); }
</style>
