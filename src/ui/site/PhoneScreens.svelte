<script lang="ts">
  /**
   * The phone's simple interface, drawn as four small live screens: clips, the roll, the sound knobs and the mixer. Pure
   * CSS/SVG, no screenshots. The page stops here (hold.ts) and every gesture slides the next screen in from the right.
   * With reduced motion, or on a low screen, they are a plain row that swipes.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../i18n.svelte';
  import { reveal } from './fx';
  import { addStop, go, next, type Stop } from './hold';

  // clips: [column, row, colour] — column 0 is the Beat
  const CLIPS: [number, number][] = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2], [2, 2], [1, 3]];
  const has = (c: number, r: number) => CLIPS.some(([x, y]) => x === c && y === r);
  const COLS = ['var(--track-0)', 'var(--track-1)', 'var(--track-3)'];

  // roll: [row, step, length] on a 16-step bar
  const NOTES: [number, number, number][] = [[5, 0, 3], [3, 4, 2], [5, 6, 1], [2, 8, 3], [4, 11, 1], [1, 12, 2], [3, 14, 2]];

  // knobs 0..1
  const KNOBS = [0.5, 0.72, 1, 0.65, 0.5, 0.2, 0.35, 0.5];
  const LABELS = ['Tune', 'Length', 'Brightness', 'Volume', 'Pan', 'Delay', 'Reverb', 'Sidechain'];
  function arc(f: number) {
    const R = 13;
    const a0 = -135;
    const a1 = -135 + 270 * f;
    const p = (d: number) => { const a = ((d - 90) * Math.PI) / 180; return `${16 + R * Math.cos(a)} ${16 + R * Math.sin(a)}`; };
    return `M${p(a0)}A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
  }
  const TRACK = arc(1);

  // mixer faders 0..1
  const FADERS = [0.74, 0.62, 0.68, 0.5];

  const screens = $derived([
    { id: 'clips', title: tl('Clips'), text: tl('Columns are instruments, rows are parts of the song, and ▶ by a row number plays the whole row. Tap + to start a clip, tap a clip to play it, tap again to edit.') },
    { id: 'roll', title: tl('Notes'), text: tl('One roll for every instrument: notes in the key for synths, a row per drum on the Beat. Tap, drag right for longer.') },
    { id: 'sound', title: tl('Sounds'), text: tl('Presets and kits with search, eight knobs, and pads to hear the sound right away.') },
    { id: 'mix', title: tl('Mixer'), text: tl('One tall fader per instrument with mute and solo. Everything else waits under ⋯.') },
  ]);

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 500px)', true);
  const touch = new MediaQuery('(pointer: coarse)');
  const calm = $derived(reduced.current || !roomy.current);

  /** ms a screen is on show before the next gesture counts */
  const LOOK = 700;
  let cur = $state(0);
  let ready = $state(false);
  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let stop: Stop | undefined = $state.raw();
  const n = $derived(screens.length);
  $effect(() => {
    if (calm || !track || !pin) return;
    const s: Stop = { track, pin, sideways: true, get n() { return n; }, get cur() { return cur; }, set cur(i) { cur = i; }, get ready() { return ready; } };
    const drop = untrack(() => addStop(s));
    stop = s;
    return drop;
  });
  $effect(() => {
    void cur;
    ready = false;
    const t = setTimeout(() => (ready = true), LOOK);
    return () => clearTimeout(t);
  });
</script>

{#snippet phone(s: (typeof screens)[number])}
  <div class="phone" aria-hidden="true">
    <div class="bar">
      {#if s.id === 'clips'}<i class="b-l">‹</i><b>My beat</b><i class="b-r">⋯</i>
      {:else if s.id === 'roll'}<i class="b-l">‹</i><span class="tabs"><b style="color:var(--track-0)">Beat</b><b class="on" style="color:var(--track-1)">Bass</b><b style="color:var(--track-3)">Lead</b></span>
      {:else if s.id === 'sound'}<i class="b-l">‹</i><b>Bass</b><i class="b-r small">Done</i>
      {:else}<i class="b-l">‹</i><b>Mixer</b><i class="b-r"></i>{/if}
    </div>

    <div class="screen">
      {#if s.id === 'clips'}
        <div class="grid">
          <span class="rh">■</span>
          {#each [0, 1, 2] as c}
            <span class="ch" style="color:{COLS[c]}"><b>{c === 0 ? '▦' : c === 1 ? '∿' : '≋'}</b><small>{[tl('Beat'), tl('Bass'), tl('Lead')][c]}</small></span>
          {/each}
          {#each [0, 1, 2, 3, 4] as r}
            <span class="rl" class:live={r === 0}>{r + 1}<small>▶</small></span>
            {#each [0, 1, 2] as c}
              {#if has(c, r)}
                <span class="clip" class:live={r === 0} style="--c:{COLS[c]}">
                  {#each Array.from({ length: c === 0 ? 8 : 4 }, (_, k) => k) as k}<i style="left:{6 + k * (c === 0 ? 11 : 21)}%;top:{c === 0 ? 30 + (k % 3) * 18 : 25 + ((k * 37 + r * 13) % 50)}%"></i>{/each}
                  {#if r === 0}<em></em>{/if}
                </span>
              {:else}
                <span class="empty">+</span>
              {/if}
            {/each}
          {/each}
        </div>
      {:else if s.id === 'roll'}
        <div class="roll">
          <div class="ruler"><span>1</span><span>1.2</span><span>1.3</span><span>1.4</span></div>
          <div class="lanes">
            {#each [0, 1, 2, 3, 4, 5, 6] as r}<div class="lane"><span>{['D2', 'C2', 'A1', 'G1', 'E1', 'D1', 'C1'][r]}</span></div>{/each}
            <div class="notes">
              {#each NOTES as [r, st, len]}<i style="top:calc({r} * 100% / 7 + 2px);left:{(st / 16) * 100}%;width:calc({(len / 16) * 100}% - 2px)"></i>{/each}
              <em class="head"></em>
            </div>
          </div>
        </div>
      {:else if s.id === 'sound'}
        <div class="sound">
          <div class="seg"><span>{tl('Presets')}</span><span class="on">{tl('Knobs')}</span></div>
          <div class="knobs">
            {#each KNOBS as k, j}
              <span class="knob"><small>{tl(LABELS[j])}</small><svg viewBox="0 0 32 32"><path class="t" d={TRACK} /><path class="f" d={arc(k)} /></svg></span>
            {/each}
          </div>
          <div class="pads">{#each Array.from({ length: 8 }, (_, k) => k) as k}<span style="--d:{k * 0.37}s"></span>{/each}</div>
        </div>
      {:else}
        <div class="mixer">
          {#each FADERS as f, j}
            <div class="strip" style="--c:{['var(--track-0)', 'var(--track-1)', 'var(--track-3)', 'var(--track-5)'][j]}">
              <span class="ms">M</span><span class="ms">S</span>
              <span class="fader"><i style="height:{f * 100}%;--j:{j}"></i></span>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    <div class="foot"><i>↶</i><i>↷</i>{#if s.id === 'roll'}<span class="gen">✦ Generate</span>{:else}<span class="bpm">123 BPM</span>{/if}<span class="play">▶</span></div>
  </div>
{/snippet}
{#snippet words(s: (typeof screens)[number], i: number)}
  <h3>{String(i + 1).padStart(2, '0')} · {s.title}</h3>
  <p>{s.text}</p>
{/snippet}
{#snippet head()}
  <p class="kicker">{tl('On a phone')}</p>
  <h2 id="phones-title">{tl('Three screens and a mixer. Nothing else in the way.')}</h2>
  <p class="sub">{tl('On a phone Groove is as simple as a notebook: clips, notes, sounds. Tempo, the song, sharing and export, live play and the rest sit under one ⋯ button.')}</p>
{/snippet}

<section class="phones" class:calm aria-labelledby="phones-title">
  {#if calm}
    <div class="head" use:reveal>{@render head()}</div>
    <ol class="row">
      {#each screens as s, i (s.id)}<li use:reveal={i * 110}>{@render phone(s)}{@render words(s, i)}</li>{/each}
    </ol>
  {:else}
    <div class="track" style:--n={n} bind:this={track}>
      <div class="pin" bind:this={pin}>
        <div class="head">{@render head()}</div>
        <div class="fit">
          <div class="reel" style:--at={cur}>
            {#each screens as s, i (s.id)}<div class="slide" class:cur={i === cur}>{@render phone(s)}</div>{/each}
          </div>
        </div>
        <ol class="texts">
          {#each screens as s, i (s.id)}<li class:cur={i === cur} class:past={i < cur}>{@render words(s, i)}</li>{/each}
        </ol>
        <nav class="dots" aria-label={tl('On a phone')}>
          {#each screens as s, i (s.id)}<button class:cur={i === cur} aria-current={i === cur ? 'step' : undefined} aria-label={s.title} onclick={() => stop && go(stop, i)}><i></i></button>{/each}
        </nav>
        <button class="next" class:on={ready} aria-disabled={!ready} onclick={() => stop && next(stop)}>
          {#if cur === n - 1}{tl('Further down the page')}{:else if touch.current}{tl('Swipe left')}{:else}{tl('Scroll on')}{/if}
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" class:side={cur < n - 1}><path d={cur < n - 1 ? (touch.current ? 'M10 3l-5 5 5 5' : 'M6 3l5 5-5 5') : touch.current ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} /></svg>
        </button>
      </div>
    </div>
  {/if}
</section>

<style>
  .phones.calm { padding-top: 64px; }

  /* the pinned screen: words, one big phone with its neighbours on the sides, dots, the hint */
  .track { height: calc(100svh + var(--n) * 60svh); }
  .pin { position: sticky; top: 0; height: 100svh; width: 100vw; margin-inline: calc(50% - 50vw); overflow: hidden; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: var(--s-3); padding: var(--s-6) 0 calc(60px + max(12px, env(safe-area-inset-bottom))); box-sizing: border-box; }
  .pin > .head { flex: none; width: 100%; max-width: 1200px; padding: 0 var(--pad); margin: 0; box-sizing: border-box; text-align: center; justify-items: center; }
  .pin .sub { max-width: 640px; }
  /* the phone takes the height that is left; its neighbours look in from the sides */
  .fit { flex: 1 1 auto; min-height: 0; max-height: 520px; width: 100%; container-type: size; }
  .reel { --h: min(100cqh, 494px); --w: calc(var(--h) * 9 / 18.5); --gap: clamp(20px, 5cqw, 56px); height: 100%; display: flex; align-items: center; gap: var(--gap); transform: translateX(calc(50cqw - var(--w) / 2 - var(--at) * (var(--w) + var(--gap)))); transition: transform .55s cubic-bezier(.2, .8, .25, 1); }
  .slide { flex: none; width: var(--w); height: var(--h); opacity: .4; transform: scale(.88); transition: opacity .4s ease, transform .55s cubic-bezier(.2, .8, .25, 1); }
  .slide.cur { opacity: 1; transform: none; }
  .slide .phone { width: 100%; max-width: none; height: 100%; aspect-ratio: auto; box-sizing: border-box; }
  .slide .knob svg { width: min(34px, 90%); height: auto; }
  .slide .bpm, .slide .gen { white-space: nowrap; }
  .slide .play { flex: none; }
  .slide .foot { gap: 6px; }
  .slide .gen { margin: 0; }
  .texts { flex: none; list-style: none; margin: 0; padding: 0 var(--pad); display: grid; max-width: 520px; text-align: center; }
  .texts li { grid-area: 1 / 1; opacity: 0; transform: translateX(24px); transition: opacity .16s ease-in, transform .16s ease-in; }
  .texts .past { transform: translateX(-24px); }
  .texts .cur { opacity: 1; transform: none; transition: opacity .35s ease-out .16s, transform .45s cubic-bezier(.2, .7, .3, 1) .16s; }
  .texts h3 { margin: 0; }
  .texts p { margin: var(--s-1) 0 0; color: var(--text-2); font-size: 14px; line-height: 1.45; }
  .dots { flex: none; display: flex; gap: 6px; }
  .dots button { display: grid; place-items: center; min-width: 32px; min-height: 24px; padding: 0; background: none; border: 0; }
  .dots i { display: block; width: 100%; height: 5px; border-radius: 2px; background: var(--surface-3); transition: background .3s ease; }
  .dots .cur i { background: var(--accent); }
  .next { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: 36px; padding: 0 var(--s-4); font: 600 13px var(--mono); color: var(--text-1); background: none; border: 0; opacity: 0; pointer-events: none; transition: opacity .15s ease; }
  .next.on { opacity: 1; pointer-events: auto; transition: opacity .4s ease; }
  .next svg { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.4s ease-in-out infinite; }
  .next svg.side { animation-name: nudge-side; }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
  @keyframes nudge-side { 0%, 100% { transform: translateX(3px); } 50% { transform: translateX(-3px); } }
  @media (max-width: 899px), (max-height: 820px) { .pin .sub { display: none; } }
  @media (max-height: 720px) { .pin { gap: var(--s-2); padding-top: var(--s-4); } .pin h2 { font-size: 20px; } .texts p { font-size: 13px; } }
  @media (max-height: 600px) { .pin .kicker { display: none; } .pin { padding-top: var(--s-3); } }
  .head { max-width: 720px; display: grid; gap: var(--s-2); margin-bottom: var(--s-6); }
  .kicker { margin: 0; font: 600 12px var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--accent); }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; text-wrap: balance; }
  .sub { margin: 0; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .row { list-style: none; margin: 0 calc(-1 * var(--pad)); padding: 4px var(--pad) 12px; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(220px, 1fr); gap: var(--s-6); overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: var(--pad); scrollbar-width: thin; }
  .row > li { scroll-snap-align: start; display: grid; gap: var(--s-2); align-content: start; }
  h3 { margin: var(--s-2) 0 0; font: 700 15px var(--mono); }
  .row p { margin: 0; color: var(--text-2); font-size: 14px; line-height: 1.5; }

  .phone { width: 100%; max-width: 240px; aspect-ratio: 9 / 18.5; display: flex; flex-direction: column; background: #141414; border: 6px solid #2a2a2a; border-radius: 30px; overflow: hidden; box-shadow: 0 18px 40px rgba(0, 0, 0, .45); font-family: var(--font); color: #f2f2f2; }
  .bar { flex: 0 0 auto; height: 34px; display: flex; align-items: center; justify-content: center; position: relative; background: #1e1e1e; font-size: 12px; }
  .b-l, .b-r { position: absolute; font-style: normal; color: #b4b4b4; }
  .b-l { left: 10px; font-size: 16px; } .b-r { right: 10px; } .b-r.small { font-size: 11px; color: #f2f2f2; }
  .tabs { display: flex; gap: 8px; } .tabs b { font-weight: 600; opacity: .5; } .tabs b.on { opacity: 1; text-decoration: underline; text-underline-offset: 6px; }
  .screen { flex: 1 1 auto; min-height: 0; display: flex; }
  .foot { flex: 0 0 auto; height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 8px; background: #1e1e1e; font-size: 13px; color: #b4b4b4; }
  .foot i { font-style: normal; }
  .bpm { flex: 1; text-align: center; font-size: 10px; }
  .gen { flex: 1; text-align: center; font-size: 10px; color: var(--accent); border: 1px solid var(--accent); border-radius: 99px; padding: 3px 0; margin: 0 6px; }
  .play { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: #333; color: #f2f2f2; font-size: 11px; }

  .grid { flex: 1; display: grid; grid-template-columns: 16px repeat(3, 1fr); grid-template-rows: 30px repeat(5, 1fr); gap: 1px; background: #141414; }
  /* the rail: ■ stops everything, a number and ▶ play a whole row */
  .rh, .rl { display: grid; place-items: center; align-content: center; background: #1e1e1e; color: #b4b4b4; font-size: 8px; line-height: 1; }
  .rl { gap: 3px; background: #282828; }
  .rl small { font-size: 6px; }
  .rl.live { background: #f2f2f2; color: #111; }
  .ch { display: grid; place-items: center; align-content: center; background: #1e1e1e; gap: 1px; }
  .ch b { font-size: 13px; font-weight: 400; line-height: 1; }
  .ch small { font-size: 7px; line-height: 1; color: #b4b4b4; }
  .clip { position: relative; background: color-mix(in srgb, var(--c) 62%, #1e1e1e); overflow: hidden; }
  .clip.live { background: var(--c); }
  .clip i { position: absolute; width: 8%; height: 7%; background: rgba(0, 0, 0, .5); }
  .clip em { position: absolute; left: 0; bottom: 0; height: 3px; background: rgba(0, 0, 0, .55); animation: prog 2.4s linear infinite; }
  .empty { display: grid; place-items: center; background: #282828; color: #6f6f6f; font-size: 14px; }

  .roll { flex: 1; display: flex; flex-direction: column; }
  .ruler { height: 18px; display: grid; grid-template-columns: repeat(4, 1fr); padding-left: 26px; font-size: 8px; color: #b4b4b4; align-items: center; background: #1e1e1e; }
  .lanes { flex: 1; position: relative; display: grid; grid-template-rows: repeat(7, 1fr); }
  .lane { border-bottom: 1px solid #141414; background: #282828 linear-gradient(90deg, #1e1e1e 26px, transparent 26px); }
  .lane span { display: grid; place-items: center; width: 26px; height: 100%; font-size: 8px; color: #b4b4b4; }
  .notes { position: absolute; left: 26px; right: 0; top: 0; bottom: 0; background-image: linear-gradient(90deg, rgba(0, 0, 0, .4) 1px, transparent 1px); background-size: 25% 100%; }
  .notes i { position: absolute; height: calc(100% / 7 - 4px); background: var(--track-1); border-radius: 2px; }
  .notes .head { position: absolute; top: 0; bottom: 0; width: 2px; background: #f2f2f2; animation: head 2.4s linear infinite; }

  .sound { flex: 1; display: flex; flex-direction: column; background: #000; }
  .seg { display: grid; grid-template-columns: 1fr 1fr; font-size: 10px; text-align: center; background: #1e1e1e; }
  .seg span { padding: 7px 0; color: #b4b4b4; } .seg .on { color: var(--track-1); background: #141414; }
  .knobs { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); align-content: center; gap: 8px 2px; padding: 6px 2px; }
  .knob { display: grid; justify-items: center; gap: 2px; } .knob small { font-size: 7px; color: #b4b4b4; white-space: nowrap; overflow: hidden; max-width: 100%; }
  .knob svg { width: 34px; height: 34px; fill: none; stroke-width: 3.5; stroke-linecap: round; }
  .knob .t { stroke: #333; } .knob .f { stroke: var(--track-1); }
  .pads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: #141414; }
  .pads span { aspect-ratio: 1 / .75; background: #282828; animation: hit 2.96s step-end infinite; animation-delay: var(--d); }

  .mixer { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: #141414; }
  .strip { display: flex; flex-direction: column; }
  .ms { height: 26px; display: grid; place-items: center; font-size: 10px; font-weight: 700; color: #b4b4b4; background: #1e1e1e; border-bottom: 1px solid #141414; }
  .fader { flex: 1; position: relative; background: #282828; }
  .fader i { position: absolute; left: 0; right: 0; bottom: 0; background: color-mix(in srgb, var(--c) 75%, #1e1e1e); animation: breathe 4s ease-in-out infinite alternate; animation-delay: calc(var(--j) * -1.1s); transform-origin: bottom; }

  @keyframes prog { from { width: 0; } to { width: 100%; } }
  @keyframes head { from { left: 0; } to { left: 100%; } }
  @keyframes hit { 0% { background: var(--track-1); } 8% { background: #282828; } }
  @keyframes breathe { from { transform: scaleY(.94); } to { transform: scaleY(1.04); } }
  @media (prefers-reduced-motion: reduce) { .clip em, .notes .head, .pads span, .fader i { animation: none; } .clip em { width: 40%; } .notes .head { left: 40%; } }
  @media (min-width: 1000px) { .row { grid-auto-flow: row; grid-template-columns: repeat(4, 1fr); overflow: visible; margin: 0; padding: 4px 0 0; } }
</style>
