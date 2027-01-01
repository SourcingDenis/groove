<script lang="ts">
  /**
   * The phone's simple interface, drawn as four small live screens: clips, the roll, the sound knobs and the mixer, each with its bar at the bottom. Pure
   * CSS/SVG, no screenshots. The page stops here (hold.ts) and every gesture slides the next screen in from the right.
   * With reduced motion, or on a low screen, they are a plain row that swipes.
   */
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { tl } from '../../i18n.svelte';
  import Icon, { type IconName } from '../Icon.svelte';
  import KindIcon from '../simple/KindIcon.svelte';
  import { reveal } from './fx';
  import { addStop, go, next, type Stop } from './hold';

  // the four instruments a new project opens with, in their colours
  const COLS = [
    { kind: 'beat', name: 'Drums', c: 'var(--track-0)' },
    { kind: 'bass', name: 'Bass', c: 'var(--track-4)' },
    { kind: 'chord', name: 'Chords', c: 'var(--track-1)' },
    { kind: 'lead', name: 'Lead', c: 'var(--track-7)' },
  ] as const;
  // clips: [column, row]
  const CLIPS: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [0, 2]];
  const has = (c: number, r: number) => CLIPS.some(([x, y]) => x === c && y === r);
  // "+" stands in the first free row under a column's clips
  const FREE = COLS.map((_, c) => CLIPS.reduce((m, [x, y]) => (x === c ? Math.max(m, y + 1) : m), 0));

  // the bar at the bottom: two places, ▶, two places
  const PLACES: { id: string; icon: IconName; label: string }[] = [
    { id: 'map', icon: 'nav-map', label: 'Map' },
    { id: 'clips', icon: 'nav-create', label: 'Clips' },
    { id: 'pads', icon: 'pads', label: 'Pads' },
    { id: 'mix', icon: 'nav-mix', label: 'Mix' },
  ];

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
  const FADERS = [0.74, 0.62, 0.5, 0.68];

  const screens = $derived([
    { id: 'clips', title: tl('Clips'), text: tl('Columns are instruments, rows are parts of the song. Tap + to start a clip, tap a clip to play it: its notes and sound are then right under the grid.') },
    { id: 'roll', title: tl('Notes'), text: tl('One roll for every instrument: notes in the key for synths, a row per drum of the kit. Tap, drag right for longer, pinch to zoom.') },
    { id: 'sound', title: tl('Sounds'), text: tl('Presets and kits with search, eight knobs, and pads to hear the sound right away.') },
    { id: 'mix', title: tl('Mix'), text: tl('One tall fader per instrument with mute and solo. Pan, sends and the master are one tap further.') },
  ]);

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)', true);
  const roomy = new MediaQuery('(min-height: 500px)', true);
  const touch = new MediaQuery('(pointer: coarse)');
  const calm = $derived(reduced.current || !roomy.current);

  let cur = $state(0);
  let track: HTMLElement | undefined = $state();
  let pin: HTMLElement | undefined = $state();
  let stop: Stop | undefined = $state.raw();
  const n = $derived(screens.length);
  $effect(() => {
    if (calm || !track || !pin) return;
    const s: Stop = { track, pin, sideways: true, get n() { return n; }, get cur() { return cur; }, set cur(i) { cur = i; } };
    const drop = untrack(() => addStop(s));
    stop = s;
    return drop;
  });
</script>

{#snippet place(id: string, at: string)}
  {@const x = PLACES.find((q) => q.id === id)!}
  <span class="pl" class:cur={id === at}><Icon name={x.icon} size={13} /><small>{tl(x.label)}</small></span>
{/snippet}
{#snippet phone(s: (typeof screens)[number])}
  <div class="phone" aria-hidden="true">
    <div class="bar">
      <i class="b-l">‹</i>
      {#if s.id === 'clips'}<b class="name">My beat</b><span class="num">124</span><span class="dots3">⋯</span>
      {:else if s.id === 'roll'}
        <span class="tabs">{#each COLS.slice(0, 3) as c, k}<b class:on={k === 1} style:color={c.c}>{tl(c.name)}</b>{/each}</span><span class="word">{tl('Sound')}</span>
      {:else if s.id === 'sound'}<b class="name">{tl('Bass')}</b><span>↶</span>
      {:else}<b class="name">{tl('Mix')}</b><span class="word">{tl('Fold')}</span>{/if}
    </div>

    <div class="screen">
      {#if s.id === 'clips'}
        <div class="grid">
          <span class="rh">■</span>
          {#each COLS as c}
            <span class="ch" style:color={c.c}><KindIcon kind={c.kind} size={13} /><small>{tl(c.name)}</small></span>
          {/each}
          {#each [0, 1, 2, 3, 4] as r}
            <span class="rl" class:live={r === 0}>{r + 1}<small>▶</small></span>
            {#each COLS as c, k}
              {#if has(k, r)}
                <span class="clip" class:live={r === 0} style:--c={c.c}>
                  {#each Array.from({ length: k === 0 ? 8 : 4 }, (_, n) => n) as n}<i style="left:{8 + (k === 0 ? n % 4 : n) * 22}%;top:{k === 0 ? 34 + (n >> 2) * 26 : 25 + ((n * 37 + k * 13 + r * 29) % 50)}%"></i>{/each}
                  {#if r === 0}<em></em>{/if}
                </span>
              {:else}
                <span class="empty">{r === FREE[k] ? '+' : ''}</span>
              {/if}
            {/each}
          {/each}
          <div class="strip" style:--c={COLS[1].c}>
            <span>■</span><span><Icon name="pencil" size={11} /><em>{tl('Notes')}</em></span><span><Icon name="wave" size={11} /><em>{tl('Sound')}</em></span><span><Icon name="copy" size={11} /><em>{tl('Copy')}</em></span><span>⋯</span>
          </div>
        </div>
      {:else if s.id === 'roll'}
        <div class="roll">
          <div class="over">
            {#each NOTES as [r, st, len]}{#each [0, 1, 2, 3] as bar}<i style="top:{14 + r * 11}%;left:{((bar * 16 + st) / 64) * 100}%;width:{(len / 64) * 100}%"></i>{/each}{/each}
            <em class="win"></em>
          </div>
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
          <div class="faders">
            {#each FADERS as f, j}
              <div class="strip-m" style:--c={COLS[j].c}>
                <span class="ic-m" style:color={COLS[j].c}><KindIcon kind={COLS[j].kind} size={12} /><small>{tl(COLS[j].name)}</small></span>
                <span class="ms"><b>M</b><b>S</b></span>
                <span class="fader"><i style="height:{f * 100}%;--j:{j}"></i></span>
              </div>
            {/each}
          </div>
          <span class="more">{tl('Balance the mix')}</span>
          <span class="more">{tl('Sidechain')} ›</span>
        </div>
      {/if}
    </div>

    <div class="foot">
      {#if s.id === 'roll'}
        <span class="pl"><b class="num">0%</b><small>{tl('Quant')}</small></span>
        <span class="pl"><b class="num">8</b><small>{tl('Length')}</small></span>
        <span class="play">▶</span>
        <span class="pl"><Icon name="spark" size={13} /><small>{tl('Develop')}</small></span>
        <span class="pl"><Icon name="more" size={13} /><small>{tl('More')}</small></span>
      {:else}
        {@const at = s.id === 'mix' ? 'mix' : 'clips'}
        {@render place('map', at)}{@render place('clips', at)}
        <span class="play">▶</span>
        {@render place('pads', at)}{@render place('mix', at)}
      {/if}
    </div>
  </div>
{/snippet}
{#snippet words(s: (typeof screens)[number], i: number)}
  <h3>{String(i + 1).padStart(2, '0')} · {s.title}</h3>
  <p>{s.text}</p>
{/snippet}
{#snippet head()}
  <p class="kicker">{tl('On a phone')}</p>
  <h2 id="phones-title">{tl('Four places and Play, under your thumb.')}</h2>
  <p class="sub">{tl('Map, Clips, Pads and Mix at the bottom of the screen, Play between them. The song, tempo, sharing and export and the rest wait under ⋯.')}</p>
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
        <button class="next" onclick={() => stop && next(stop)}>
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
  .texts { flex: none; list-style: none; margin: 0; padding: 0 var(--pad); display: grid; max-width: 520px; text-align: center; }
  .texts li { grid-area: 1 / 1; opacity: 0; transform: translateX(24px); transition: opacity .16s ease-in, transform .16s ease-in; }
  .texts .past { transform: translateX(-24px); }
  .texts .cur { opacity: 1; transform: none; transition: opacity .35s ease-out .16s, transform .45s cubic-bezier(.2, .7, .3, 1) .16s; }
  .texts h3 { margin: 0; }
  .texts p { margin: var(--s-1) 0 0; color: var(--text-2); font-size: 14px; line-height: 1.45; }
  .dots { flex: none; display: flex; gap: 6px; }
  .dots button { display: grid; place-items: center; min-width: 32px; min-height: 24px; padding: 0; background: none; border: 0; }
  .dots i { display: block; width: 100%; height: 5px; border-radius: 2px; background: var(--surface-3); transition: background .3s ease; }
  .dots .cur i { background: var(--now); }
  .next { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: 36px; padding: 0 var(--s-4); font: 600 13px var(--font); color: var(--text-1); background: none; border: 0; }
  .next svg { fill: none; stroke: var(--now); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.4s ease-in-out infinite; }
  .next svg.side { animation-name: nudge-side; }
  @keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
  @keyframes nudge-side { 0%, 100% { transform: translateX(3px); } 50% { transform: translateX(-3px); } }
  @media (max-width: 899px), (max-height: 820px) { .pin .sub { display: none; } }
  @media (max-height: 720px) { .pin { gap: var(--s-2); padding-top: var(--s-4); } .pin h2 { font-size: 20px; } .texts p { font-size: 13px; } }
  @media (max-height: 600px) { .pin .kicker { display: none; } .pin { padding-top: var(--s-3); } }
  .head { max-width: 720px; display: grid; gap: var(--s-2); margin-bottom: var(--s-6); }
  .kicker { margin: 0; font: 600 12px var(--font); letter-spacing: .12em; text-transform: uppercase; color: var(--now); }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
  .sub { margin: 0; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .row { list-style: none; margin: 0 calc(-1 * var(--pad)); padding: 4px var(--pad) 12px; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(220px, 1fr); gap: var(--s-6); overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: var(--pad); scrollbar-width: thin; }
  .row > li { scroll-snap-align: start; display: grid; gap: var(--s-2); align-content: start; }
  h3 { margin: var(--s-2) 0 0; font: 700 15px var(--font); }
  .row p { margin: 0; color: var(--text-2); font-size: 14px; line-height: 1.5; }

  .phone { width: 100%; max-width: 240px; aspect-ratio: 9 / 18.5; display: flex; flex-direction: column; background: var(--surface-0); border: 6px solid var(--divider); border-radius: 30px; overflow: hidden; box-shadow: 0 18px 40px rgba(0, 0, 0, .45); font-family: var(--font); color: var(--text-1); container-type: inline-size; }
  .bar { flex: 0 0 auto; height: 32px; display: flex; align-items: center; gap: 8px; padding: 0 10px; font-size: 12px; color: var(--text-2); white-space: nowrap; overflow: hidden; }
  .b-l { font-style: normal; font-size: 16px; }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--text-1); font-weight: 600; }
  .num { font-family: var(--mono); font-size: 10px; letter-spacing: -.02em; }
  .dots3 { font-weight: 700; }
  .word { font-size: 10px; }
  .tabs { flex: 1; min-width: 0; display: flex; gap: 8px; overflow: hidden; font-size: 10px; } .tabs b { font-weight: 600; opacity: .5; } .tabs b.on { opacity: 1; text-decoration: underline; text-underline-offset: 5px; }
  .screen { flex: 1 1 auto; min-height: 0; display: flex; }
  /* the bar under the thumb: the open place is lit, with a mark over it */
  .foot { flex: 0 0 auto; height: 42px; display: grid; grid-template-columns: 1fr 1fr 34px 1fr 1fr; align-items: center; padding: 0 2px; background: var(--surface-1); color: var(--text-2); }
  .pl { position: relative; align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; }
  .pl small { max-width: 100%; overflow: hidden; white-space: nowrap; font-size: 7px; line-height: 1; }
  .pl b { font-size: 11px; line-height: 13px; color: var(--text-1); font-weight: 500; }
  .pl.cur { color: var(--text-1); }
  .pl.cur::before { content: ''; position: absolute; top: 0; left: 30%; right: 30%; height: 2px; background: var(--text-1); }
  .play { justify-self: center; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-3); color: var(--text-1); font-size: 11px; }

  .grid { position: relative; flex: 1; display: grid; grid-template-columns: 18px repeat(4, 1fr); grid-template-rows: 32px repeat(5, 1fr) 34px; gap: 2px; padding-right: 2px; background: var(--surface-0); }
  /* the rail: ■ stops everything, a number and ▶ play a whole row */
  .rh, .rl { display: grid; place-items: center; align-content: center; color: var(--text-2); font: 8px/1 var(--mono); }
  .rl { gap: 3px; }
  .rl small { font-size: 6px; }
  .rl.live { color: var(--text-1); box-shadow: inset 2px 0 0 var(--now); }
  .ch { display: grid; justify-items: center; align-content: center; gap: 2px; min-width: 0; }
  .ch small { max-width: 100%; overflow: hidden; white-space: nowrap; font-size: 7px; line-height: 1; color: var(--text-2); }
  .clip { position: relative; border-radius: 5px; background: color-mix(in srgb, var(--c) 30%, var(--surface-2)); overflow: hidden; }
  .clip.live { background: var(--c); }
  .clip i { position: absolute; width: 10%; height: 6%; background: rgba(0, 0, 0, .5); }
  .clip:not(.live) i { background: color-mix(in srgb, var(--c) 80%, var(--text-1)); }
  .clip em { position: absolute; left: 0; bottom: 0; height: 3px; background: rgba(0, 0, 0, .55); animation: prog 2.4s linear infinite; }
  .empty { display: grid; place-items: center; border-radius: 5px; background: var(--surface-1); color: var(--text-2); font-size: 14px; }
  /* what the clip tapped last offers */
  .strip { grid-column: 1 / -1; display: flex; gap: 2px; margin: 0 2px 2px; padding: 3px; border-radius: 9px; border-top: 2px solid var(--c); background: var(--surface-2); }
  .strip span { flex: 1; display: flex; align-items: center; justify-content: center; gap: 3px; border-radius: 6px; background: var(--surface-3); font-size: 8px; white-space: nowrap; overflow: hidden; }
  .strip span:first-child, .strip span:last-child { flex: 0 0 22px; }
  .strip em { font-style: normal; }
  /* a small phone has no room for the words: the glyphs say it */
  @container (max-width: 200px) { .strip em { display: none; } }

  .roll { flex: 1; display: flex; flex-direction: column; }
  /* the whole clip at a glance, with what is on screen framed */
  .over { position: relative; flex: 0 0 26px; margin: 0 4px; }
  .over i { position: absolute; height: 2px; background: var(--track-4); }
  .win { position: absolute; left: 0; top: 0; bottom: 0; width: 25%; border: 1.5px solid var(--text-1); border-radius: 3px; }
  .ruler { height: 16px; display: grid; grid-template-columns: repeat(4, 1fr); padding-left: 26px; font: 8px var(--mono); color: var(--text-2); align-items: center; }
  .lanes { flex: 1; position: relative; display: grid; grid-template-rows: repeat(7, 1fr); }
  .lane { border-bottom: 1px solid var(--surface-0); background: var(--surface-2) linear-gradient(90deg, var(--surface-1) 26px, transparent 26px); }
  .lane span { display: grid; place-items: center; width: 26px; height: 100%; font: 7px var(--mono); color: var(--text-2); }
  .notes { position: absolute; left: 26px; right: 0; top: 0; bottom: 0; background-image: linear-gradient(90deg, rgba(0, 0, 0, .4) 1px, transparent 1px); background-size: 25% 100%; }
  .notes i { position: absolute; height: calc(100% / 7 - 4px); background: var(--track-4); border-radius: 2px; }
  .notes .head { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--text-1); animation: head 2.4s linear infinite; }

  .sound { flex: 1; display: flex; flex-direction: column; background: var(--canvas); }
  .seg { display: grid; grid-template-columns: 1fr 1fr; font-size: 10px; text-align: center; background: var(--surface-1); margin: 0 6px; padding: 2px; border-radius: 8px; }
  .seg span { padding: 5px 0; color: var(--text-2); border-radius: 6px; } .seg .on { color: var(--on-text); background: var(--on); }
  .knobs { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); align-content: center; gap: 8px 2px; padding: 6px 2px; }
  .knob { display: grid; justify-items: center; gap: 2px; } .knob small { font-size: 7px; color: var(--text-2); white-space: nowrap; overflow: hidden; max-width: 100%; }
  .knob svg { width: 34px; height: 34px; fill: none; stroke-width: 3.5; stroke-linecap: round; }
  .knob .t { stroke: var(--surface-3); } .knob .f { stroke: var(--track-4); }
  .pads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; padding: 0 6px 6px; }
  .pads span { aspect-ratio: 1 / .75; border-radius: 5px; background: var(--surface-2); animation: hit 2.96s step-end infinite; animation-delay: var(--d); }

  .mixer { flex: 1; display: flex; flex-direction: column; background: var(--surface-0); }
  .faders { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; }
  .strip-m { display: flex; flex-direction: column; min-height: 0; }
  .ic-m { display: grid; justify-items: center; align-content: center; gap: 2px; height: 30px; min-width: 0; }
  .ic-m small { max-width: 100%; overflow: hidden; white-space: nowrap; font-size: 7px; line-height: 1; color: var(--text-2); }
  .ms { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; height: 22px; }
  .ms b { display: grid; place-items: center; font-size: 8px; color: var(--text-2); background: var(--surface-1); }
  .fader { flex: 1; position: relative; background: var(--surface-2); }
  .fader i { position: absolute; left: 0; right: 0; bottom: 0; background: color-mix(in srgb, var(--c) 75%, var(--surface-1)); animation: breathe 4s ease-in-out infinite alternate; animation-delay: calc(var(--j) * -1.1s); transform-origin: bottom; }
  .more { display: grid; place-items: center; height: 24px; margin-top: 1px; background: var(--surface-1); font-size: 8px; color: var(--text-2); }

  @keyframes prog { from { width: 0; } to { width: 100%; } }
  @keyframes head { from { left: 0; } to { left: 100%; } }
  @keyframes hit { 0% { background: var(--track-4); } 8% { background: var(--surface-2); } }
  @keyframes breathe { from { transform: scaleY(.94); } to { transform: scaleY(1.04); } }
  @media (prefers-reduced-motion: reduce) { .clip em, .notes .head, .pads span, .fader i { animation: none; } .clip em { width: 40%; } .notes .head { left: 40%; } }
  @media (min-width: 1000px) { .row { grid-auto-flow: row; grid-template-columns: repeat(4, 1fr); overflow: visible; margin: 0; padding: 4px 0 0; } }
</style>
