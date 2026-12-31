<script lang="ts">
  /**
   * `#/make` and `/make/`: a track made one press at a time, and heard all the while. Beat, bass, chords, melody, a
   * variation, the song; each press is one link of the app's Generate and Develop (lab/chain.ts). Signing in takes the
   * track into the app. A chunk of its own, with the generator in it.
   */
  import { onMount, tick } from 'svelte';
  import { i18n, tl } from '../../i18n.svelte';
  import { account, resumeAccount, signInFirst } from '../../connect/account.svelte';
  import { cameFrom, track } from '../../analytics';
  import { arrBars } from '../../arrangement';
  import { encodeShare } from '../../projects';
  import { TERM_LABELS } from '../../lab/critic';
  import { advance, buildChain, firstNewBar, freshChain, isRoleLink, LINKS, readChain, reroll, restyle, STYLE_IDS, styleOf, toggleTool, type Built, type Chain, type LinkId, type PageRole, type ToolId } from '../../lab/chain';
  import { drawStyle } from '../../lab/pagestyles';
  import { newSeed } from '../../lab/generate';
  import { statistics, measuring } from '../consent.svelte';
  import { ChainPlayer, lapOf, prerender, prerenderSoftly, type Playing } from './chainplayer';
  import { audible, audio, closeAudio } from './mine.svelte';
  import { loadMade, saveMade } from './made';
  import { TRACK_HASH } from './route';
  import ChainGrid from './make/ChainGrid.svelte';
  import SignInCta from './SignInCta.svelte';
  import SiteBar from './SiteBar.svelte';

  const stored = readChain(loadMade()?.chain);
  /** the styles that were drawn, the latest first: a new one is not one of those just heard */
  let seen: string[] = [];
  /** a style asked for by name stays until another is; else every new track draws its own */
  let chosen = false;
  function draw(): string {
    const id = drawStyle(seen, newSeed());
    seen = [id, ...seen];
    return id;
  }
  if (stored) seen = [stored.style];
  let chain = $state.raw<Chain>(stored ?? freshChain(draw()));
  let before = $state.raw<Chain | null>(null);
  /** the project of a state is built once: the one computed ahead is there when it is asked for */
  const made = new WeakMap<Chain, Record<string, Built>>();
  function builtOf(c: Chain): Built {
    const all = made.get(c) ?? {};
    made.set(c, all);
    return (all[i18n.lang] ??= buildChain(c, tl));
  }
  const built = $derived(builtOf(chain));
  const done = $derived(chain.depth);
  const finished = $derived(done === LINKS.length);
  const link = $derived(LINKS[done] as LinkId | undefined);

  let playing = $state(false);
  let head = $state(-1);
  let fresh = $state<PageRole | null>(null);
  let failed = $state('');
  let player: ChainPlayer | null = null;
  let rate = 48000;
  let frame = 0;
  let begin: ReturnType<typeof setTimeout> | undefined;
  /** the next press, computed while nothing else is going on: it is heard the moment it is asked for */
  let ready: { from: Chain; next: Chain } | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;

  const sounding = (): Playing => ({ project: built.project, scene: done === LINKS.length ? null : built.loop });

  const phrase = $derived(chain.bars * 16);
  /** the block of the song that is heard: which scene is drawn, and where the playhead is in it */
  const block = $derived.by(() => {
    if (!finished) return null;
    const bar = Math.max(0, head) >> 4;
    return built.project.arr.find((b) => bar >= b.start && bar < b.start + b.bars) ?? null;
  });
  const scene = $derived(block?.scene ?? built.loop);
  const sections = $derived.by(() => {
    if (!finished) return [];
    const marks = built.project.marks ?? [];
    const end = arrBars(built.project.arr);
    return marks.map((m, i) => ({ ...m, bars: (marks[i + 1]?.bar ?? end) - m.bar }));
  });

  function follow() {
    head = player?.playing ? player.step() : -1;
    if (player?.playing) frame = requestAnimationFrame(follow);
  }
  /** `from`: the step to go on from; without it what plays goes on, and what stands still begins at the start */
  function start(from?: number) {
    // the context has to be asked for inside the press; the first notes may wait for the screen
    const ctx = audio();
    rate = ctx.sampleRate;
    player ??= new ChainPlayer(ctx, sounding);
    if (from !== undefined && player.playing) player.seek(from);
    playing = true;
    clearTimeout(begin);
    begin = setTimeout(() => {
      player?.play(from);
      cancelAnimationFrame(frame);
      follow();
    }, 30);
  }
  function stop() {
    clearTimeout(begin);
    player?.stop();
    cancelAnimationFrame(frame);
    playing = false;
    head = -1;
  }

  function prepare() {
    clearTimeout(idle);
    ready = null;
    if (finished) return;
    const from = chain;
    idle = setTimeout(() => {
      const next = advance(from);
      ready = { from, next };
      // before the first press there is no context to ask: the usual rate of one
      void prerenderSoftly({ project: builtOf(next).project, scene: builtOf(next).loop }, rate, () => chain === from);
    }, 250);
  }

  /** Every change of the track goes through here. */
  async function set(next: Chain, drawn: LinkId | null) {
    before = chain;
    chain = next;
    fresh = drawn && isRoleLink(drawn) ? drawn : null;
    prepare();
    // the screen changes first: the sounds and the copy for later follow the paint
    await new Promise((next) => setTimeout(next, 30));
    if (chain !== next) return;
    prerender(sounding(), rate);
    const code = await encodeShare(built.project);
    if (chain === next && next.depth) saveMade(next, code);
  }

  function press() {
    if (!link) return;
    const next = ready && ready.from === chain ? ready.next : advance(chain);
    if (next === chain) { failed = tl('Nothing came out this time. Press again.'); return; }
    failed = '';
    const made = link;
    const first = done === 0;
    // the song is heard from its first bar, a variation from where it is another melody
    start(made === 'song' ? 0 : made === 'develop' ? firstNewBar(next) * 16 : undefined);
    void set(next, made);
    track('make_step', { step: next.depth, link: made, style: next.style });
    if (next.depth === LINKS.length) track('make_ready', { style: next.style });
    // the headline has done its work: the instrument takes the screen
    if (first || made === 'develop') void tick().then(toStage);
  }

  function toStage() {
    document.getElementById('stage')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function roll(l: LinkId) {
    const next = reroll(chain, l);
    if (next === chain) return;
    start();
    void set(next, l);
    track('make_roll', { link: l, style: next.style });
  }

  let turning = $state(false);
  /** Another style, or the same one again at another tempo, in another key, with other sounds. */
  async function pickStyle(id: string, own = true) {
    if (turning) return;
    chosen = own;
    seen = [id, ...seen];
    if (!done) { void set(freshChain(id), null); return; }
    const from = chain;
    turning = true;
    // the press is seen first
    await new Promise((next) => setTimeout(next, 30));
    const next = restyle(from, id);
    // every sound is another one: the old track plays until they are ready
    const b = builtOf(next);
    await prerenderSoftly({ project: b.project, scene: finished ? null : b.loop }, rate);
    turning = false;
    if (chain !== from) return;
    void set(next, null);
    track('make_roll', { link: 'style', style: id });
  }

  function undo() {
    if (!before) return;
    const to = before;
    void set(to, null);
    before = null;
    if (!to.depth) stop();
  }

  function again() {
    stop();
    void set(freshChain(chosen ? chain.style : draw()), null);
  }

  function pickVariant(i: number) {
    const next = { ...chain, pick: i };
    start(finished ? undefined : firstNewBar(next) * 16);
    void set(next, null);
  }

  function tool(id: ToolId) {
    start();
    void set(toggleTool(chain, id), null);
    track('make_tool', { action: id });
  }

  function jump(bar: number) {
    start(bar * 16);
  }

  let strip = $state<HTMLElement>();
  /** the style that plays is in sight, also when it was drawn */
  $effect(() => {
    const id = chain.style;
    const b = strip?.children[STYLE_IDS.indexOf(id)] as HTMLElement | undefined;
    if (b && strip) strip.scrollTo({ left: b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  const NEXT: Record<LinkId, string> = { beat: 'Start with a beat', bass: 'Next: bass', chords: 'Next: chords', lead: 'Next: melody', develop: 'Next: variation', song: 'Next: make it a song' };
  const STEP: Record<LinkId, string> = { beat: 'Beat', bass: 'Bass', chords: 'Chords', lead: 'Melody', develop: 'Variation', song: 'Song' };
  const TOOL: { id: ToolId; label: string; needs: LinkId }[] = [
    { id: 'invert', label: 'Invert', needs: 'lead' },
    { id: 'retrograde', label: 'Backwards', needs: 'lead' },
    { id: 'diminish', label: '×2 faster', needs: 'lead' },
    { id: 'augment', label: '×2 slower', needs: 'lead' },
    { id: 'octave', label: '+ octave', needs: 'lead' },
    { id: 'kickbass', label: 'Kick and bass apart', needs: 'bass' },
    { id: 'linear', label: 'Drums one at a time', needs: 'beat' },
  ];

  const why = $derived.by(() => {
    if (failed) return failed;
    const last = LINKS[done - 1];
    if (!last) return tl('No account needed to make it and hear it.');
    if (isRoleLink(last)) {
      const good = (chain.why[last] ?? []).filter((g) => TERM_LABELS[g]).map((g) => tl(TERM_LABELS[g]));
      return good.length ? tl('Picked for: {why}', { why: good.join(', ') }) : tl('Written to fit what is already playing.');
    }
    if (last === 'develop') return tl('Three ways on for your melody. Tap one to hear it.');
    return tl(signInFirst() ? 'Your track is ready. Sign in and it opens in your projects.' : 'Your track is ready.');
  });

  onMount(() => {
    document.title = `${tl('Make a track in your browser')} · Groove`;
    track('make_open', { from: cameFrom() || 'direct' });
    prepare();
    // back from a sign-in that did not happen
    void resumeAccount().then((r) => { if (r && 'error' in r) failed = r.error; });
    return () => {
      clearTimeout(idle);
      stop();
      player = null;
      closeAudio();
    };
  });

  const banner = $derived(measuring() && (statistics.answer === null || statistics.ask));
  const seconds = $derived(Math.round((lapOf(sounding()) * 15) / built.project.bpm));
</script>

<svelte:document onvisibilitychange={() => { if (document.visibilityState === 'hidden') stop(); else if (playing && !audible()) stop(); }} />

<SiteBar />

<main class="make">
  <header>
    <h1>{tl('Press.')} <span>{tl('The track writes itself.')}</span></h1>
    <p>{tl('Six presses from silence to a song. You hear every step.')}</p>
  </header>

  <section id="stage" aria-label={tl('Your track')}>
    <div class="styles">
      <div class="strip" role="group" aria-label={tl('Style')} bind:this={strip}>
        {#each STYLE_IDS as id (id)}
          <button aria-pressed={chain.style === id} class:sel={chain.style === id} disabled={turning} onclick={() => pickStyle(id)}>{tl(styleOf(id).label)}</button>
        {/each}
      </div>
      <button class="any" class:turning disabled={turning} onclick={() => pickStyle(draw(), false)} aria-label={tl('Another style')} title={tl('Another style')}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="9" cy="9" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><circle cx="15" cy="15" r="1.5" fill="currentColor" /></svg>
      </button>
    </div>

    <ol class="rail" aria-label={tl('The chain')}>
      {#each LINKS as l, i (l)}
        <li class:done={i < done} class:now={i === done} aria-current={i === done ? 'step' : undefined}><i></i><span>{tl(STEP[l])}</span></li>
      {/each}
    </ol>

    <ChainGrid project={built.project} {scene} steps={phrase} head={head < 0 ? -1 : (head - (block?.start ?? 0) * 16) % phrase} {done} {fresh} onRoll={roll} />

    {#if done > LINKS.indexOf('develop') && chain.variants.length}
      <div class="variants">
        <div class="picks" role="group" aria-label={tl('Variations')}>
          {#each chain.variants as v, i (i)}
            <button aria-pressed={chain.pick === i} class:sel={chain.pick === i} onclick={() => pickVariant(i)}>
              <b>{'ABC'[i]}</b><small>{v.moves.map((m) => tl(m)).join(' + ')}</small>
            </button>
          {/each}
        </div>
        <button class="roll" onclick={() => roll('develop')} aria-label={tl('Three other variations')}>↻</button>
      </div>
    {/if}

    {#if sections.length}
      <div class="song" role="group" aria-label={tl('Song sections')}>
        {#each sections as s (s.bar)}
          {@const on = playing && head >= 0 && head >> 4 >= s.bar && head >> 4 < s.bar + s.bars}
          <button style:flex-grow={s.bars} class:on onclick={() => jump(s.bar)}>{s.label}</button>
        {/each}
      </div>
    {/if}

    <div class="dock" class:raised={banner}>
      <p class="why" aria-live="polite">{why}</p>
      <div class="keys">
        <button class="side" onclick={undo} disabled={!before} aria-label={tl('Undo')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 7 4 12l5 5M4.5 12H15a5 5 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -3)" /></svg>
        </button>
        {#if link}
          <button class="go" onclick={press}>{tl(NEXT[link])}</button>
        {:else}
          <span class="cta"><SignInCta to={TRACK_HASH} open={tl('Open in Groove')} /></span>
        {/if}
        <button class="side" onclick={() => (playing ? stop() : start())} disabled={!done} aria-label={playing ? tl('Stop') : tl('Play')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d={playing ? 'M6 6h12v12H6z' : 'M8 5.5v13l10.5-6.5z'} /></svg>
        </button>
      </div>
    </div>
    {#if done}
      <p class="meta">
        <span>{built.project.bpm} BPM · {finished ? tl('{n} seconds of song', { n: seconds }) : tl('{n} bars, going round', { n: chain.bars })}</span>
        <button onclick={again}>{tl('Start over')}</button>
      </p>
    {/if}
  </section>

  <section class="more" aria-labelledby="twist">
    <h2 id="twist">{tl('Keep twisting')}</h2>
    <p>{tl('Each one changes what is playing. Press again to take it back.')}</p>
    <div class="tools">
      {#each TOOL as t (t.id)}
        <button aria-pressed={chain.tools.includes(t.id)} class:sel={chain.tools.includes(t.id)} disabled={done <= LINKS.indexOf(t.needs)} onclick={() => tool(t.id)}>{tl(t.label)}</button>
      {/each}
    </div>
    {#if done <= LINKS.indexOf('lead')}<p class="fine">{tl('They open as the parts appear.')}</p>{/if}
  </section>

  <section class="why3">
    <article>
      <h2>{tl('Every part hears the others')}</h2>
      <p>{tl('The bass is chosen against your kick, the chords against the bass, the melody against both. That is why it sounds like one track and not like four loops.')}</p>
    </article>
    <article>
      <h2>{tl('Every note is yours to change')}</h2>
      <p>{tl('This is not a finished audio file. In Groove each hit and note is on the grid: move it, mute it, play over it.')}</p>
    </article>
    <article>
      <h2>{tl('It leaves as WAV or into your DAW')}</h2>
      <p>{tl('Export the song, its stems, or a set for Ableton Live, FL Studio, Cubase, Logic Pro or Pro Tools.')}</p>
    </article>
  </section>

  <section class="last">
    {#if finished}
      <h2>{tl(signInFirst() ? 'Your track is ready. Sign in and it opens in your projects.' : 'Your track is ready.')}</h2>
      <SignInCta to={TRACK_HASH} open={tl('Open in Groove')} note={!account.email} />
    {:else}
      <h2>{tl('Six presses. Then it is yours.')}</h2>
      <button class="go" onclick={() => { press(); toStage(); }}>{tl(NEXT[link!])}</button>
    {/if}
  </section>
</main>

<style>
  .make { max-width: 640px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  header { padding: var(--s-4) 0 var(--s-3); }
  h1 { margin: 0; font: 700 clamp(28px, 7.4vw, 48px)/1.04 var(--font); letter-spacing: -0.035em; text-wrap: balance; }
  h1 span { color: var(--now); }
  header p { margin: var(--s-2) 0 0; font-size: var(--fs-body); line-height: 1.5; color: var(--text-2); }
  h2 { margin: 0 0 var(--s-2); font: 700 clamp(20px, 3vw, 26px)/1.15 var(--font); letter-spacing: -0.02em; }

  #stage { min-height: calc(100dvh - 76px); align-content: start; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); scroll-margin-top: 68px; }
  .styles { display: grid; grid-template-columns: minmax(0, 1fr) var(--ctl); gap: var(--s-2); }
  /* one row that moves sideways: the last one in sight is cut, so it is seen that there are more */
  .strip { display: flex; gap: var(--s-1); overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; border-radius: var(--r-ctl, 8px); }
  .strip::-webkit-scrollbar { display: none; }
  .styles button { min-height: var(--ctl); font: 600 var(--fs-body) var(--font); }
  .strip button { flex: none; padding: 0 var(--s-3); white-space: nowrap; }
  .strip button:disabled { opacity: 1; }
  .any { display: grid; place-items: center; padding: 0; color: var(--text-1); }
  .any.turning svg { animation: turn .8s linear infinite; }
  @keyframes turn { to { transform: rotate(360deg); } }

  .rail { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--s-1); margin: 0; padding: 0; list-style: none; }
  .rail i { display: block; height: 4px; border-radius: 2px; background: var(--surface-3); transition: background .3s ease; }
  .rail .done i { background: var(--text-1); }
  .rail .now i { background: var(--now); }
  .rail span { display: block; margin-top: 4px; overflow: hidden; font: var(--fs-caption) var(--font); color: var(--text-2); text-overflow: ellipsis; white-space: nowrap; }
  .rail .now span { color: var(--now); font-weight: 700; }

  .variants { display: grid; grid-template-columns: minmax(0, 1fr) var(--ctl); gap: var(--s-2); }
  .picks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-2); }
  .picks button { display: grid; align-content: start; gap: 2px; min-height: 64px; padding: var(--s-2); text-align: left; }
  .picks b { font: 700 var(--fs-title) var(--mono); }
  .picks small { display: -webkit-box; overflow: hidden; font-size: var(--fs-caption); line-height: 1.3; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; }
  .variants .roll { min-width: var(--ctl); padding: 0; font-size: var(--fs-display); }

  .song { display: flex; gap: 2px; }
  .song button { flex-basis: 0; min-width: 0; min-height: var(--ctl); padding: 0 2px; overflow: hidden; font: 600 var(--fs-caption) var(--font); text-overflow: ellipsis; white-space: nowrap; }
  .song button.on { background: var(--now); color: var(--on-now); }

  /* the one button stays under the thumb while the stage is on screen */
  .dock { position: sticky; bottom: 0; z-index: 4; margin: 0 calc(-1 * var(--s-2)); padding: var(--s-2) var(--s-2) max(var(--s-2), env(safe-area-inset-bottom)); background: color-mix(in srgb, var(--surface-0) 92%, transparent); backdrop-filter: blur(8px); border-radius: var(--r-panel); }
  .dock.raised { bottom: 80px; }
  .why { display: flex; align-items: center; justify-content: center; min-height: 36px; margin: 0 0 var(--s-2); font-size: var(--fs-label); line-height: 1.4; color: var(--text-2); text-align: center; text-wrap: balance; }
  .keys { display: grid; grid-template-columns: 56px minmax(0, 1fr) 56px; gap: var(--s-2); align-items: center; }
  .side { display: grid; place-items: center; height: 56px; padding: 0; color: var(--text-1); }
  .side:disabled { color: var(--text-3); }
  .go { min-height: 56px; padding: var(--s-2) var(--s-4); font: 700 var(--fs-value)/1.2 var(--font); color: var(--on-now); background: var(--now); border-color: var(--now); border-radius: var(--r-panel); transition: transform .1s ease, filter .15s ease; }
  .go:hover { filter: brightness(1.08); }
  .go:active { transform: scale(.98); }
  .cta { display: grid; justify-items: center; }
  .cta :global(.btn) { width: 100%; }
  .cta :global(.signin) { width: 100%; justify-items: stretch; text-align: center; }
  .meta { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); margin: 0; font: var(--fs-caption) var(--mono); color: var(--text-2); }
  .meta button { min-height: var(--ctl); padding: 0; font: var(--fs-label) var(--font); color: var(--text-1); background: none; border: 0; text-decoration: underline; text-underline-offset: 4px; }

  section.more, .why3, .last { padding-top: 64px; }
  .more > p, .why3 p { margin: 0; font-size: var(--fs-title); line-height: 1.6; color: var(--text-2); }
  .tools { display: flex; flex-wrap: wrap; gap: var(--s-2); margin-top: var(--s-4); }
  .tools button { min-height: var(--ctl); padding: 0 var(--s-4); font: 600 var(--fs-body) var(--font); }
  .more .fine { margin-top: var(--s-3); font-size: var(--fs-body); }
  .why3 { display: grid; gap: var(--s-8); }
  .why3 article { padding-top: var(--s-4); border-top: 2px solid var(--divider); }
  .last { display: grid; justify-items: center; gap: var(--s-4); text-align: center; }
  .last h2 { margin: 0; text-wrap: balance; }
  .last .go { padding: 0 var(--s-8); }

  /* a short screen: the words step aside for the instrument */
  @media (max-height: 700px) { header p { display: none; } header { padding-top: var(--s-2); } #stage { gap: var(--s-2); } .picks button { min-height: var(--ctl); padding-block: var(--s-1); } .picks small { -webkit-line-clamp: 1; line-clamp: 1; } .why { min-height: 20px; margin-bottom: var(--s-1); } .side, .go { height: 48px; min-height: 48px; } }
  @media (max-width: 380px) { .rail { gap: 2px; } .go { padding-inline: var(--s-2); font-size: var(--fs-title); } }
  @media (prefers-reduced-motion: reduce) { .rail i, .go { transition: none; } .any.turning svg { animation: none; opacity: .5; } }
</style>
