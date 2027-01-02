<script lang="ts">
  /** A beat someone shared, all in its link (`#beat=…`) or kept on the server (`/s/?b=<id>`): hear it, make a version of it. Nobody signs in for either. */
  import { onMount } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { track } from '../../analytics';
  import { getShared, noteShared, reportShared, sharedFile, sharedUrl } from '../../connect/shared.svelte';
  import { pitchClassName, SCALES } from '../../notes';
  import { shareLink } from '../../share';
  import { readLink, readShared, silentTracks, type SharedBeat } from '../../store/shared';
  import { LINK_HASH, MAKE_HASH, REMIX_HASH, sharedHref } from './route';
  import type { SharedPlayer } from './sharedplayer';
  import SiteBar from './SiteBar.svelte';
  import Sign from '../Sign.svelte';

  let { id, code }: { id: string | null; /** the beat itself, from a `#beat=` link */ code?: string } = $props();

  let status = $state<'asking' | 'here' | 'gone' | 'unread' | 'offline'>('asking');
  let beat = $state.raw<SharedBeat | null>(null);
  let player = $state.raw<SharedPlayer | null>(null);
  let soundFailed = $state(false);
  let playing = $state(false);
  let at = $state(0);
  let said = $state('');
  let asking = 0;

  async function open() {
    const turn = ++asking;
    status = 'asking';
    if (code !== undefined) {
      const b = await readLink(code);
      if (turn !== asking) return;
      track('shared_open', { found: b ? 'yes' : 'no' });
      beat = b;
      status = b ? 'here' : 'unread';
      if (b) void loadSound(b);
      return;
    }
    try {
      const answer = id ? await getShared(id) : null;
      if (turn !== asking) return;
      track('shared_open', { found: answer ? 'yes' : 'no' });
      if (!answer) { status = 'gone'; return; }
      beat = readShared(answer);
      status = beat ? 'here' : 'unread';
      if (beat) void loadSound(beat);
    } catch {
      if (turn === asking) status = 'offline';
    }
  }

  // the sound is got ready while the page is read, so Play starts at once
  async function loadSound(b: SharedBeat) {
    soundFailed = false;
    try {
      const { SharedPlayer } = await import('./sharedplayer');
      const p = await SharedPlayer.load(b.project, (s) => sharedFile(b.id, s));
      p.onPlace = (x) => { if (playing) at = x; };
      if (b === beat && !left) player = p;
    } catch {
      if (b === beat) soundFailed = true;
    }
  }

  function stop() {
    if (playing) player?.stop();
    playing = false;
    at = 0;
  }
  async function toggle() {
    if (!player || !beat) return;
    if (playing) return stop();
    playing = true;
    try {
      await player.play();
      if (!playing) { player.stop(); return; } // stopped while the sound was being built
      if (beat.id) noteShared(beat.id, 'play');
      track('shared_play', { mode: beat.project.arr.length ? 'song' : 'loop' });
    } catch {
      playing = false;
      soundFailed = true;
    }
  }

  async function share(b: SharedBeat) {
    const url = b.id ? sharedUrl(b.id) : location.href;
    const r = await shareLink(navigator, { title: `${title} · Groove`, text: tl('Hear it and make your own version: {name}', { name: title }), url });
    said = r === 'copied' ? tl('Link copied') : r === 'failed' ? url : '';
  }

  let reporting = $state(false);
  let why = $state('');
  let sending = $state(false);
  async function report(e: SubmitEvent) {
    e.preventDefault();
    if (!beat || sending) return;
    sending = true;
    try {
      await reportShared(beat.id, why.trim());
      reporting = false;
      why = '';
      said = tl('Thank you. We will look at it.');
    } catch {
      said = tl('No connection. Check the internet and try again.');
    }
    sending = false;
  }

  const title = $derived(beat?.name || tl('A beat made in Groove'));
  const silent = $derived(beat ? silentTracks(beat.project) : []);
  const facts = $derived.by(() => {
    if (!beat) return '';
    const { bpm, key } = beat.project;
    // "all notes" is no key to speak of
    return key.scale === 'chromatic' ? `${bpm} BPM` : `${bpm} BPM · ${pitchClassName(key.root)} ${tl(SCALES[key.scale]?.label ?? key.scale)}`;
  });
  const parts = $derived(beat ? beat.project.tracks.filter((_, i) => beat!.project.patterns.some((p) => p.has[i])) : []);
  $effect(() => { document.title = `${title} · Groove`; });

  let left = false;
  onMount(() => {
    void open();
    return () => { left = true; asking++; stop(); };
  });
</script>

<svelte:document onvisibilitychange={() => { if (document.visibilityState === 'hidden') stop(); }} />

<SiteBar />

<main class="page">
  {#if status === 'here' && beat}
    {@const b = beat}
    <h1>{title}</h1>
    {#if b.author}<p class="by">{b.author}</p>{/if}
    <p class="facts">{facts}</p>
    {#if b.parent}
      <p class="from">{tl('A remix of')} {#if b.parent.id && b.id}<a href={sharedHref(b.parent.id)}>{b.parent.name}</a>{:else}{b.parent.name}{/if}{b.parent.author ? ` · ${b.parent.author}` : ''}</p>
    {/if}

    <div class="line" aria-hidden="true"><i style:transform={`scaleX(${at})`}></i></div>
    <div class="acts">
      <button class="btn big play" onclick={() => void toggle()} disabled={!player} aria-busy={!player && !soundFailed} aria-pressed={playing}>
        {#if !player && !soundFailed}<Sign name="record" size={22} />{:else}<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={playing ? 'M6 6h12v12H6z' : 'M8 5.5v13l10.5-6.5z'} /></svg>{/if}
        {playing ? tl('Stop') : player || soundFailed ? tl('Play') : tl('Loading the sound…')}
      </button>
      <a class="btn big primary" href={b.id ? REMIX_HASH + b.id : LINK_HASH + code}>{tl('Make a remix')} →</a>
      <button class="btn big" onclick={() => void share(b)}>{tl('Share')}</button>
    </div>
    {#if soundFailed}
      <p class="said" role="alert">{tl('The sound did not load.')} <button onclick={() => void loadSound(b)}>{tl('Try again')}</button></p>
    {/if}
    <p class="said" role="status">{said}</p>
    {#if silent.length}<p class="said">{tl('A link carries no recordings, so these tracks are silent: {names}. The author can send the beat as a file with its audio.', { names: silent.join(', ') })}</p>{/if}
    <p class="note">{tl('A remix opens as your own project: change any note and sound. The original stays as it is.')}</p>

    <ul class="parts" aria-label={tl('Tracks')}>
      {#each parts as t, i (i)}<li style="--c:var(--clip-{t.color})">{t.name}</li>{/each}
    </ul>

    {#if reporting}
      <form onsubmit={(e) => void report(e)}>
        <label for="why">{tl('What is wrong with this beat?')}</label>
        <textarea id="why" bind:value={why} required maxlength="500" rows="3"></textarea>
        <div class="acts"><button class="btn" disabled={sending}>{tl('Send the report')}</button><button class="btn" type="button" onclick={() => (reporting = false)}>{tl('Cancel')}</button></div>
      </form>
    {:else if b.id}
      <button class="quiet" onclick={() => (reporting = true)}>{tl('Report this beat')}</button>
    {/if}
  {:else if status === 'asking'}
    <div class="open"><Sign name="record" size={72} /><p class="facts" role="status">{tl('Opening the beat…')}</p></div>
  {:else if status === 'offline'}
    <h1>{tl('The beat did not load')}</h1>
    <p class="note" role="alert">{tl('No connection. Check the internet and try again.')}</p>
    <button class="btn big primary" onclick={() => void open()}>{tl('Try again')}</button>
  {:else}
    <h1>{status === 'gone' ? tl('This beat is not here') : tl('This beat can’t be opened')}</h1>
    <p class="note">{status === 'gone' ? tl('Its author took it back, or the link is not complete.') : tl('The link is cut short, or the beat was made in a newer Groove. Ask for the link again, or reload the page.')}</p>
    <a class="btn big primary" href={MAKE_HASH}>{tl('Make a track')} →</a>
  {/if}
</main>

<style>
  .page { max-width: 760px; margin: 0 auto; padding: 56px var(--pad) 96px; }
  h1 { margin: 0; font: 700 clamp(30px, 6vw, 56px)/1.05 var(--font); letter-spacing: -0.03em; overflow-wrap: anywhere; }
  .by { margin: var(--s-3) 0 0; font-size: var(--fs-value); color: var(--text-1); overflow-wrap: anywhere; }
  .facts { margin: var(--s-3) 0 0; font: var(--fs-title) var(--mono); color: var(--text-2); }
  .from { margin: var(--s-3) 0 0; font-size: var(--fs-title); color: var(--text-2); overflow-wrap: anywhere; }
  .from a { color: var(--text-1); }
  .line { height: 6px; margin: var(--s-8) 0 var(--s-6); background: var(--surface-2); border-radius: 3px; overflow: hidden; }
  .line i { display: block; height: 100%; background: var(--now); transform-origin: left; }
  .acts { display: flex; flex-wrap: wrap; gap: var(--s-3); }
  .open { display: grid; justify-items: center; gap: var(--s-4); padding: 64px 0; }
  .play > svg:not([data-sign]) { fill: currentColor; }
  .note { margin: var(--s-3) 0 var(--s-6); font-size: var(--fs-title); line-height: 1.6; color: var(--text-2); }
  .said { margin: var(--s-3) 0 0; min-height: 20px; font-size: var(--fs-body); color: var(--text-2); overflow-wrap: anywhere; }
  .parts { display: flex; flex-wrap: wrap; gap: var(--s-2); margin: 0 0 var(--s-8); padding: 0; list-style: none; }
  .parts li { padding: 6px 10px; font-size: var(--fs-body); background: var(--surface-1); border-left: 3px solid var(--c); border-radius: var(--r-ctl); }
  .quiet { background: none; color: var(--text-2); font-size: var(--fs-body); padding: 0; min-height: 44px; text-decoration: underline; text-underline-offset: 4px; }
  form { display: grid; gap: var(--s-3); }
  textarea { width: 100%; box-sizing: border-box; padding: 10px; font: var(--fs-title) var(--font); color: var(--text-1); background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-ctl); resize: vertical; }
  @media (max-width: 480px) { .page { padding-top: 32px; } .acts .btn.big { flex: 1 1 100%; } }
</style>
