<script lang="ts">
  import { onMount } from 'svelte';
  import * as Tone from 'tone';
  import Icon from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Library } from '../store/library';
  import { unlock } from '../engine/context';
  import { decodeBlob, newId } from '../engine/samples';
  import { saveIdea } from '../store/persist';
  import { renderProject, renderSeconds } from '../export/render';
  import { ideaName } from '../ideas';
  import { MOOD_DEFS, newSeed } from '../lab/generate';
  import { GENRES, type Genre } from '../lab/starter';
  import { foldTail, heardOnly, worldProject } from '../lab/worlds';
  import { muse, saveMuse, type Node } from './muse.svelte';
  import { notify } from './toast.svelte';

  interface Props {
    phrase: Node;
    project: Project;
    library: Library;
    playing: boolean;
    onToggle: () => Promise<void>;
    /** something here is about to sound: silence the rest of the page */
    onSound: () => void;
    /** a world became the open project */
    onOpened: () => void;
  }
  let { phrase, project, library, playing, onToggle, onSound, onOpened }: Props = $props();

  interface World { key: string; project: Project; audio: Blob; loopSec: number; buffer: AudioBuffer }
  const made = new Map<string, World>();
  let on = $state<string | null>(null);
  let making = $state<string | null>(null);
  let node: AudioBufferSourceNode | null = null;
  /** only the latest tap may start to sound: a render takes a while */
  let asked = 0;

  export function stop() {
    asked++;
    try { node?.stop(); } catch { /* already stopped */ }
    node = null;
    on = null;
    making = null;
  }

  const keyOf = (g: Genre) => `${phrase.id}:${g.id}:${muse.worldSeed}:${JSON.stringify(project.key)}`;

  async function world(g: Genre): Promise<World> {
    const key = keyOf(g);
    const ready = made.get(key);
    if (ready) return ready;
    const p = worldProject(g, $state.snapshot(phrase), $state.snapshot(project.key), muse.worldSeed);
    const audio = await renderProject(heardOnly(p), { loops: 1, scene: true });
    const buffer = await decodeBlob(audio);
    const loopSec = renderSeconds(p, 1);
    const end = Math.min(buffer.length, Math.round(loopSec * buffer.sampleRate));
    for (let c = 0; c < buffer.numberOfChannels; c++) foldTail(buffer.getChannelData(c), end);
    const w = { key, project: p, audio, loopSec, buffer };
    made.set(key, w);
    return w;
  }

  async function play(g: Genre) {
    onSound();
    stop();
    const mine = asked;
    making = g.id;
    try {
      await unlock();
      if (playing) await onToggle();
      const w = await world(g);
      if (mine !== asked) return;
      const ctx = Tone.getContext().rawContext as AudioContext;
      const s = ctx.createBufferSource();
      s.buffer = w.buffer;
      s.loop = true;
      s.loopEnd = w.loopSec;
      s.connect(ctx.destination);
      s.start();
      node = s;
      on = g.id;
    } catch (e) {
      if (mine === asked) notify(e instanceof Error ? e.message : tl('Could not render'));
    } finally {
      if (mine === asked) making = null;
    }
  }
  const toggle = (g: Genre) => (on === g.id || making === g.id ? stop() : void play(g));
  const anywhere = () => void play(GENRES.filter((g) => g.id !== on)[Math.floor(Math.random() * (GENRES.length - (on ? 1 : 0)))]);
  function reroll() {
    const g = GENRES.find((x) => x.id === on);
    stop();
    muse.worldSeed = newSeed();
    saveMuse();
    if (g) void play(g);
  }

  async function keep(g: Genre) {
    const w = await world(g);
    const now = Date.now();
    const stored = await saveIdea({
      id: newId(), kind: 'loop', name: ideaName(`${tl('Muse')} · ${tl(g.label)}`, now), note: '', fav: true, created: now,
      bpm: w.project.bpm, key: { ...w.project.key }, seconds: w.loopSec + 2.5, loopSec: w.loopSec, audio: w.audio, project: w.project,
    });
    notify(stored ? tl('Kept in Ideas.') : tl('Storage is blocked: the idea stays only until you close the page.'));
  }

  async function open(g: Genre) {
    const w = await world(g);
    stop();
    const name = `${tl('Muse')} · ${tl(g.label)}`;
    await library.create(name, w.project);
    notify(tl('Opened as a new project: “{name}”.', { name }));
    onOpened();
  }

  // the transport and the world do not sound over each other
  $effect(() => { if (playing) stop(); });
  // another phrase: what sounds is no longer it
  $effect(() => { void phrase.id; return stop; });
  onMount(() => stop);
</script>

<p class="sub">{tl('The same notes with other sounds, another beat, harmony and tempo. Your project stays as it is.')}</p>
<div class="row">
  <button class="go" onclick={anywhere}><Icon name="dice" /> {tl('Take me somewhere')}</button>
  <button onclick={reroll}>{tl('Another backing')}</button>
</div>
<ul class="grid">
  {#each GENRES as g (g.id)}
    <li class="card" class:playing={on === g.id}>
      <button class="face" onclick={() => toggle(g)} aria-pressed={on === g.id}>
        <span class="name"><Icon name={on === g.id || making === g.id ? 'stop' : 'play'} size={14} /> {tl(g.label)}</span>
        <span class="sub">{making === g.id ? tl('Rendering…') : `${g.bpm} BPM · ${tl(MOOD_DEFS[g.mood].label)}`}</span>
      </button>
      {#if on === g.id}
        <div class="row">
          <button class="go" onclick={() => void open(g)}>{tl('Start a project')}</button>
          <button onclick={() => void keep(g)}>{tl('To Ideas')}</button>
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .sub { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .row { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .go { background: var(--on); color: var(--on-text); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: var(--s-2); margin: 0; padding: 0; align-items: start; }
  .card { display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-2); list-style: none; background: var(--surface-1); border-radius: var(--r-panel); }
  .card.playing { box-shadow: inset 0 0 0 2px var(--on); }
  .face { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-height: 56px; padding: 0; background: none; text-align: left; }
  .name { font-weight: 600; color: var(--text-1); }
</style>
