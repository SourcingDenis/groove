<script module lang="ts">
  import type { Take } from './ownsound';
  /** Sounds made since the page was opened. They cost credits, so closing the panel or changing the track keeps them. */
  const made = $state<{ takes: Take[] }>({ takes: [] });
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { isMelodic, isSampled, NO_ROOT, type Track } from '../model';
  import { createSound, creditsFor, MAX_SECONDS, MAX_TEXT, MIN_SECONDS, SoundError, type SoundFault, type SoundUse } from '../connect/soundgen';
  import { setSoundKey, soundKey } from '../connect/soundkey.svelte';
  import { getSample } from '../engine/samples';
  import type { Engine } from '../engine/engine';
  import { noteLabel, padNotes } from '../simple';
  import type { Store } from '../store/store';
  import { keepTake, soundOf, takeOf } from './ownsound';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import Slider from './Slider.svelte';
  import SoundKey from './SoundKey.svelte';

  interface Props { track: Track; index: number; store: Store; engine: Engine; sampleVersion: number; onLoaded: () => void; onSave: (take: Take) => Promise<void> }
  let { track, index, store, engine, sampleVersion, onLoaded, onSave }: Props = $props();

  const melodic = $derived(isMelodic(track.kind));
  const use = $derived<SoundUse>(melodic ? 'note' : track.kind === 'sampler' ? 'any' : 'hit');
  let text = $state('');
  /** set by hand; until then as long as the kind of track usually needs */
  let chosen = $state<number | null>(null);
  const seconds = $derived(chosen ?? (melodic ? 2 : track.kind === 'sampler' ? 4 : 1));
  let loop = $state(false);
  let busy = $state(false);
  let error = $state('');
  let saved = $state<string[]>([]);
  let playing = $state('');
  let gone = false;
  let player: { audio: HTMLAudioElement; url: string } | null = null;

  const FAULTS: Record<SoundFault, () => string> = {
    key: () => tl('ElevenLabs did not accept the key. Check it, or make a new one.'),
    rights: () => tl('The key has no access to Sound Effects. Allow it in the settings of the key.'),
    credits: () => tl('Not enough credits on the ElevenLabs account, or the key has reached its limit.'),
    text: () => tl('ElevenLabs could not take this description. Put it another way.'),
    busy: () => tl('ElevenLabs is busy. Try again in a minute.'),
    offline: () => tl('No connection to ElevenLabs. Check the internet.'),
    other: () => tl('ElevenLabs could not make the sound. Try again later.'),
  };

  function quiet() {
    if (!player) return;
    player.audio.pause();
    URL.revokeObjectURL(player.url);
    player = null;
    playing = '';
  }
  function listen(t: Take) {
    const again = playing === t.id;
    quiet();
    if (again) return;
    const url = URL.createObjectURL(t.blob);
    const audio = new Audio(url);
    audio.onended = quiet;
    player = { audio, url };
    playing = t.id;
    void audio.play().catch(quiet);
  }
  // a request already sent is paid for: its sound is kept for the next time the panel opens
  onDestroy(() => { gone = true; quiet(); });

  async function create() {
    if (busy || !text.trim()) return;
    busy = true;
    error = '';
    const kind = track.kind;
    const said = text.trim();
    const round = loop && kind !== 'kick' && kind !== 'snare' && kind !== 'hat';
    try {
      const blob = await createSound(soundKey.value, { text: said, seconds, loop: round, use });
      const take = await takeOf(blob, said.slice(0, 24), kind, round);
      made.takes = [take, ...made.takes].slice(0, 20);
      if (!gone) listen(take);
    } catch (e) {
      error = e instanceof SoundError ? FAULTS[e.fault]() : tl('The sound came back but could not be read.');
    } finally {
      busy = false;
    }
  }

  async function put(t: Take) {
    const at = index;
    const kind = track.kind;
    quiet();
    await keepTake(t);
    if (store.get().tracks[at]?.kind !== kind) return;
    // a take made for a drum has not been asked for its note
    const ready = isMelodic(kind) && t.root === undefined ? { ...(await takeOf(t.blob, t.name, kind, !!t.loop)), id: t.id } : t;
    store.useSample(at, soundOf(ready));
    engine.samplesReady();
    onLoaded();
    void engine.audition(at, kind === 'sampler' ? [0] : isMelodic(kind) ? padNotes(store.get(), at, 4) : []);
  }

  async function load(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    error = '';
    busy = true;
    try {
      await put(await takeOf(file, file.name.replace(/\.[^.]+$/, '').slice(0, 24), track.kind, false));
    } catch (err) {
      error = err instanceof Error && err.name === 'Error' ? err.message : tl('This file could not be read as audio.');
    } finally {
      busy = false;
    }
  }

  async function keep(t: Take) {
    await keepTake(t);
    await onSave(t);
    saved = [...saved, t.id];
  }

  const own = $derived(isSampled(track));
  const missing = $derived.by(() => { void sampleVersion; return own && !getSample(track.sample); });
  const root = $derived(track.root ?? NO_ROOT);
  const note = $derived(Math.round(root));
  const cents = $derived(root - note);
  function setRoot(v: number) {
    store.setSampleRoot(index, v + cents);
  }
</script>

{#if own}
  <div class="own">
    <div class="line">
      <span class="name">{tl('Plays')}: <b>{track.sampleName}</b></span>
      <button onclick={() => store.setSample(index, null, '')}>{tl('Back to the preset')}</button>
    </div>
    {#if missing}<p class="err">{tl('Its audio is not in this browser, so the preset plays.')}</p>{/if}
    {#if melodic}
      <Slider label={tl('Its own note')} value={note} min={12} max={108} step={1} format={noteLabel} onChange={setRoot} />
      <div class="opts">
        <button onclick={() => setRoot(note - 12)}>−8va</button>
        <button onclick={() => setRoot(note + 12)}>+8va</button>
        <button class:sel={track.loop} aria-pressed={!!track.loop} onclick={() => store.setSampleLoop(index, !track.loop)}>{tl('Loop')}</button>
      </div>
      <p>{tl('Sounds higher or lower than the notes say? Move its own note.')}</p>
    {/if}
  </div>
{/if}

<details class="fold" data-tour="prompt">
  <summary>{tl('Sound from words')}</summary>
  {#if !soundKey.value}
    <SoundKey />
  {:else}
    <form onsubmit={(e) => { e.preventDefault(); void create(); }}>
      <textarea bind:value={text} rows="2" maxlength={MAX_TEXT} aria-label={tl('Describe the sound')}
        placeholder={melodic ? tl('Warm analog brass, slightly detuned') : track.kind === 'sampler' ? tl('Rain on a tin roof') : tl('Short punchy kick with a wooden click')}></textarea>
      <Slider label={tl('Length')} value={seconds} min={MIN_SECONDS} max={MAX_SECONDS} step={0.5} format={(v) => tl('{n} s', { n: v })} onChange={(v) => (chosen = v)} />
      <div class="opts">
        {#if use !== 'hit'}<button type="button" class:sel={loop} aria-pressed={loop} onclick={() => (loop = !loop)}>{tl('Loop')}</button>{/if}
        <button type="submit" class="primary" disabled={busy || !text.trim()}>{busy ? tl('Creating…') : made.takes.length ? tl('Create another · {n} credits', { n: creditsFor(seconds) }) : tl('Create · {n} credits', { n: creditsFor(seconds) })}</button>
      </div>
    </form>
  {/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#each made.takes as t (t.id)}
    <div class="take">
      <button class="hear" onclick={() => listen(t)} aria-label={playing === t.id ? tl('Stop') : tl('Listen to {name}', { name: t.name })}><Icon name={playing === t.id ? 'stop' : 'play'} /></button>
      <span class="name">{t.name}<small>{tl('{n} s', { n: Math.round(t.seconds * 10) / 10 })}{#if t.root !== undefined}{' · '}{noteLabel(Math.round(t.root))}{/if}</small></span>
      <button onclick={() => void put(t)}>{tl('Use')}</button>
      {#if t.kind !== 'sampler'}<button onclick={() => void keep(t)} disabled={saved.includes(t.id)}>{saved.includes(t.id) ? tl('Saved') : tl('Save')}</button>{/if}
    </div>
  {/each}
  {#if made.takes.length}<p>{tl('Sounds you neither use nor save are gone when the page closes.')}</p>{/if}
  {#if track.kind !== 'sampler'}
    <label class="btn" class:off={busy}>{tl('Play a file as this instrument')}<input type="file" accept="audio/*" onchange={load} disabled={busy} hidden /></label>
  {/if}
  <div class="foot">
    <Help article="sound-words" text={tl('Describe one sound, not a tune. A price in credits is on the button, and nothing is sent until you press it.')} />
    {#if soundKey.value}<button class="link" onclick={() => setSoundKey('')}>{tl('Remove the key')}</button>{/if}
  </div>
</details>

<style>
  .own, form { display: flex; flex-direction: column; gap: 6px; }
  .own { border: 1px solid var(--accent); border-radius: var(--r-ctl); padding: 8px; }
  .line { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-body); }
  .name small { display: block; color: var(--text-2); }
  p { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .err { color: var(--danger, #ff6b6b); font-size: var(--fs-body); }
  .fold { border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 8px; }
  .fold[open] { padding-bottom: 8px; }
  .fold[open] > :global(* + *) { margin-top: 6px; }
  summary { min-height: var(--ctl); display: flex; align-items: center; font-size: var(--fs-body); cursor: pointer; }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 8px 10px; user-select: text; -webkit-user-select: text; }
  .opts { display: flex; gap: 4px; }
  .opts button { flex: 1; }
  .opts .primary { flex: 3; }
  .take { display: grid; grid-template-columns: var(--ctl) 1fr auto auto; gap: 4px; align-items: center; }
  .hear { padding: 0; }
  .btn { display: flex; align-items: center; justify-content: center; min-height: var(--ctl); border: 1px solid var(--border); border-radius: var(--r-ctl); background: var(--surface-2); font-size: var(--fs-body); cursor: pointer; }
  .btn.off { opacity: 0.5; }
  .foot { display: flex; align-items: center; justify-content: space-between; }
  .link { background: none; border: 0; color: var(--text-2); font-size: var(--fs-label); }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
