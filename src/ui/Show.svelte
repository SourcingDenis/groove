<script lang="ts">
  import { flushSync, onDestroy, onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { micSays } from '../engine/mic';
  import { Link, type LinkDeps } from '../live/link';
  import type { Project } from '../model';
  import { keepAwake } from '../pwa/pwa';
  import { sessionOr, TapClock } from '../visual/clock';
  import { BANDS, canShare, openComputer, openInput, SHARE_SAYS, ShareError, type Listening } from '../visual/input';
  import { grooveSound, loadLook, LOOK_KEY, openerStage, outsideSound, type GrooveStage } from '../visual/sources';
  import Icon from './Icon.svelte';
  import VisualCanvas from './VisualCanvas.svelte';

  /**
   * The picture alone, for a projector or OBS (#/show): nothing on it once the sound is chosen. Opened from Groove it
   * follows that window; the scene, palette and intensity are the ones chosen there.
   */
  let look = $state(loadLook());
  let stage = $state.raw<GrooveStage | null>(openerStage());
  let outside = $state.raw<Listening | null>(null);
  let choosing = $state(!openerStage());
  let problem = $state('');
  let opening = $state(false);
  let gone = false;

  // Ableton Link only to know the beat of outside sound: nothing here plays or changes a project
  const nothing: Pick<LinkDeps, 'store' | 'engine'> = {
    store: { get: () => ({ bpm: 120 }) as Project, setBpm: () => {}, subscribe: () => () => {}, loads: 0 },
    engine: { isPlaying: false, play: async () => {}, stop: () => {}, lead: null, retune: () => {} },
  };
  let link: Link | null = null;
  let linkState = $state(0);
  const tapped = new TapClock(performance.now());

  const words = () => ({ bar: tl('Bar').toUpperCase(), next: '→', silence: tl('Silence') });
  const sound = $derived.by(() => {
    const src = outside;
    if (src) {
      return outsideSound(src, {
        beats: sessionOr(link, tapped),
        title: () => (src.kind === 'computer' ? tl(src.label) : src.label),
        words: () => ({ bar: tl('Bar').toUpperCase(), from: link && link.bpm !== null ? 'Ableton Link' : tl('Tap'), names: BANDS.map((b) => tl(b.name)) }),
      });
    }
    return stage ? grooveSound(stage, words) : null;
  });
  const linked = $derived.by(() => { void linkState; return !!link && link.bpm !== null; });

  async function listenTo(open: () => Promise<Listening>) {
    if (opening) return;
    opening = true;
    problem = '';
    try {
      const next = await open();
      if (gone) { next.close(); return; }
      outside?.close();
      outside = next;
      choosing = false;
      next.onEnded = () => { if (outside === next) { next.close(); outside = null; choosing = !stage; } };
      if (!link) { link = new Link(nothing); link.onChange = () => linkState++; linkState++; }
    } catch (e) {
      problem = tl(e instanceof ShareError ? SHARE_SAYS[e.problem] : micSays(e));
    } finally {
      opening = false;
    }
  }
  function follow() {
    outside?.close();
    outside = null;
    choosing = false;
    problem = '';
  }

  // the controls fade when nobody moves the pointer
  let awake = $state(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    awake = true;
    clearTimeout(timer);
    timer = setTimeout(() => (awake = false), 2500);
  }
  let box: HTMLElement | undefined = $state();
  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box?.requestFullscreen?.().catch(() => {});
  }
  const tap = () => tapped.tap(performance.now());
  // a double click on the picture, not two taps on a button
  const onDouble = (e: MouseEvent) => { if (!(e.target as Element).closest('button')) toggleFull(); };
  function onKey(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'f') toggleFull();
    else if (e.key === 't' && outside && !linked) tap();
  }

  onMount(() => {
    wake();
    keepAwake(true);
    // the window that opened this one may reload or close: look for it again
    const watch = setInterval(() => {
      const s = openerStage();
      if (s === stage) return;
      stage = s;
      if (!s && !outside) choosing = true;
    }, 500);
    // a change of scene in the other window
    const looks = (e: StorageEvent) => { if (e.key === LOOK_KEY) look = loadLook(); };
    window.addEventListener('storage', looks);
    return () => { clearInterval(watch); window.removeEventListener('storage', looks); };
  });
  onDestroy(() => {
    gone = true;
    clearTimeout(timer);
    outside?.close();
    link?.disable();
    keepAwake(false);
  });
</script>

<!-- the canvas stops listening to the other window before this one goes -->
<svelte:window onkeydown={onKey} onpagehide={() => flushSync(() => { outside?.close(); outside = null; stage = null; })} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<main class="show" class:asleep={!awake && !choosing} bind:this={box} onpointermove={wake} onpointerdown={wake} ondblclick={onDouble}>
  {#if sound}<VisualCanvas {sound} {look} />{/if}

  {#if choosing}
    <div class="choose" role="dialog" aria-label={tl('Sound source')}>
      <h1>{tl('Visuals')}</h1>
      <p>{tl('What should the picture follow?')}</p>
      <div class="list">
        {#if stage}<button onclick={follow}>Groove</button>{/if}
        {#if canShare()}<button disabled={opening} onclick={() => void listenTo(openComputer)}>{tl('Computer sound')}</button>{/if}
        <button disabled={opening} onclick={() => void listenTo(() => openInput())}>{tl('Audio input')}</button>
      </div>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <p class="hint">{tl('The sound stays in this browser: it is only drawn, never sent or recorded.')}</p>
      {#if !stage}<p class="hint">{tl('To show what Groove plays, open this window from Visuals in Groove.')}</p>{/if}
      <p class="hint">{tl('F: full screen. T: tap the beat.')}</p>
    </div>
  {:else}
    <div class="corner" class:gone={!awake}>
      {#if outside && !linked}<button onpointerdown={tap} onclick={(e) => { if (e.detail === 0) tap(); }}>{tl('Tap')}</button>{/if}
      <button onclick={() => (choosing = true)}>{tl('Sound source')}</button>
      <button class="ic" onclick={toggleFull} aria-label={tl('Full screen')}><Icon name="fullscreen" size={18} /></button>
    </div>
  {/if}
</main>

<style>
  .show { position: fixed; inset: 0; background: #060607; color: #fff; overflow: hidden; user-select: none; -webkit-user-select: none; }
  .show.asleep { cursor: none; }
  .choose { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s-3); min-height: 100%; padding: var(--s-4); text-align: center; }
  .choose h1 { margin: 0; font-size: var(--fs-display); }
  .choose p { margin: 0; max-width: 46ch; }
  .list { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s-2); }
  .list button { min-width: 160px; min-height: 56px; }
  .choose .hint { font-size: var(--fs-body); color: #9a9ea7; }
  .problem { padding: var(--s-2) var(--s-3); border-left: 3px solid var(--danger); }
  .corner { position: absolute; right: 12px; bottom: 12px; display: flex; gap: var(--s-2); transition: opacity .3s; }
  .corner.gone { opacity: 0; pointer-events: none; }
  .corner button { background: rgba(0, 0, 0, .55); color: #fff; }
</style>
