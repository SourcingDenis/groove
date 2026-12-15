<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { concepts, firstBeat, shortcuts } from './content';

  const cards = $derived(concepts());
  const recipe = $derived(firstBeat());
  const keys = $derived(shortcuts());

  // a toy sequencer: six tracks, sixteen steps, a playhead that runs along the bar
  const LANES = [
    { name: 'Kick', hits: [0, 4, 8, 12], c: 0 },
    { name: 'Snare', hits: [4, 12], c: 1 },
    { name: 'Hat', hits: [2, 6, 10, 14], c: 2 },
    { name: 'Bass', hits: [0, 3, 6, 10, 11], c: 4 },
    { name: 'Chord', hits: [0, 8], c: 5 },
    { name: 'Bell', hits: [5, 9, 13], c: 6 },
  ];
  const SONG = ['Intro', 'Build', 'Drop', 'Break'];

  // the demo walks through the four ideas by itself; a tap on a chip jumps there and restarts the clock
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = $state(0);
  let tick = $state(0);
  $effect(() => {
    void tick;
    if (reduce) return;
    const t = setInterval(() => (phase = (phase + 1) % 4), 4200);
    return () => clearInterval(t);
  });
  const pick = (i: number) => { phase = i; tick++; };
</script>

<section class="how" id="how" aria-labelledby="how-title">
  <h2 id="how-title">{tl('How it works')}</h2>

  <div class="stage" data-phase={phase}>
    <div class="demo" aria-hidden="true">
      <div class="lanes">
        {#each LANES as l, li (l.name)}
          <div class="lane" style="--c: var(--track-{l.c}); --li: {li}">
            <span class="nm">{l.name}</span>
            <div class="cells">
              {#each Array(16) as _, i}<i class:on={l.hits.includes(i)} class:beat={i % 4 === 0} style="--i: {i}"></i>{/each}
            </div>
          </div>
        {/each}
        <div class="playhead"><span></span></div>
      </div>
      <div class="song">
        <span class="nm">{tl('Song')}</span>
        <div class="blocks">
          {#each SONG as b, i}<b style="--b: {i}">{tl(b)}</b>{/each}
        </div>
      </div>
    </div>

    <div class="steps" role="tablist" aria-label={tl('Four ideas')}>
      {#each cards as c, i (c.n)}
        <button role="tab" aria-selected={phase === i} class:sel={phase === i} onclick={() => pick(i)}>
          <span class="n">{c.n}</span><span class="t">{c.title}</span>
        </button>
      {/each}
    </div>
    <p class="caption" aria-live="polite">{cards[phase].text}</p>
  </div>

  <p class="lead">{tl('Groove is built like a clip launcher: small loops you start and stop together, then arrange into a song. Four ideas are all you need.')}</p>

  <ol class="cards">
    {#each cards as c (c.n)}
      <li class="card">
        <span class="num" aria-hidden="true">{c.n}</span>
        <h3>{c.title}</h3>
        <p>{c.text}</p>
        <span class="where">{tl('In the app')}: <b>{c.where}</b></span>
      </li>
    {/each}
  </ol>

  <div class="two">
    <div class="quick">
      <h3>{tl('Your first beat in five minutes')}</h3>
      <ol>
        {#each recipe as r}<li>{r}</li>{/each}
      </ol>
    </div>
    <div class="keys">
      <h3>{tl('Keys')}</h3>
      <dl>
        {#each keys as [k, d]}
          <div><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>
        {/each}
      </dl>
      <p class="note">{tl('On a phone the same things live in the dock at the bottom: ▶ / ■, ● REC, Song and the tempo.')}</p>
    </div>
  </div>
</section>

<style>
  .how { padding-top: 48px; scroll-margin-top: 72px; --g: 4px; --dp: var(--s-4); --nw: 54px; --cg: var(--s-3); }
  h2 { margin: 0 0 var(--s-6); font: 700 clamp(26px, 4vw, 40px)/1.1 var(--mono); letter-spacing: -0.02em; }

  .stage { display: grid; gap: var(--s-4); }
  .demo { position: relative; display: grid; gap: var(--s-4); padding: var(--dp); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 10px; overflow: hidden; box-shadow: 0 12px 48px color-mix(in srgb, var(--accent) 8%, transparent); }
  .lanes { position: relative; display: grid; gap: 8px; }
  .lane { display: grid; grid-template-columns: var(--nw) 1fr; align-items: center; gap: var(--cg); border-radius: 6px; transition: box-shadow .5s ease; }
  .nm { font: 600 11px var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--text-2); }
  .cells { display: grid; grid-template-columns: repeat(16, 1fr); gap: var(--g); }
  .cells i { height: clamp(26px, 4.6vw, 46px); border-radius: 4px; background: var(--surface-2); transition: transform .3s ease, box-shadow .5s ease, filter .5s ease; }
  .cells i.beat { background: color-mix(in srgb, var(--text-3) 30%, var(--surface-2)); }
  .cells i.on { background: var(--c); }

  /* the playhead: one cell wide, stepping through the sixteen cells in two seconds */
  .playhead { position: absolute; inset: 0 0 0 calc(var(--nw) + var(--cg)); pointer-events: none; }
  .playhead span { position: absolute; top: -4px; bottom: -4px; left: 0; width: calc((100% - 15 * var(--g)) / 16); border-radius: 4px; background: color-mix(in srgb, var(--accent) 26%, transparent); box-shadow: 0 0 0 1.5px var(--accent) inset; animation: run 2s steps(16, jump-none) infinite; }
  @keyframes run { from { transform: translateX(0); } to { transform: translateX(calc(15 * (100% + var(--g)))); } }

  /* the song strip appears with idea 4 */
  .song { display: grid; grid-template-columns: var(--nw) 1fr; align-items: center; gap: var(--cg); max-height: 0; opacity: 0; overflow: hidden; transition: max-height .5s ease, opacity .5s ease; }
  .blocks { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--g); }
  .blocks b { display: grid; place-items: center; height: 34px; border-radius: 4px; font: 600 12px var(--mono); letter-spacing: .06em; text-transform: uppercase; color: var(--text-2); background: var(--surface-2); animation: block 8.4s steps(1) infinite; animation-delay: calc(var(--b) * 2.1s); animation-play-state: paused; }
  @keyframes block { 0% { background: var(--accent); color: var(--on-accent); } 25%, 100% { background: var(--surface-2); color: var(--text-2); } }

  /* idea 1: each lane is a loop (outlined); idea 2: the hits pulse; idea 3: the sound glows; idea 4: the song strip */
  [data-phase='0'] .lane { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--c) 70%, transparent); }
  [data-phase='1'] .cells i.on { animation: pulse 1.2s ease-in-out infinite; animation-delay: calc(var(--i) * 70ms); }
  [data-phase='2'] .cells i.on { box-shadow: 0 0 14px 2px var(--c); filter: saturate(1.4) brightness(1.1); }
  [data-phase='3'] .song { max-height: 60px; opacity: 1; }
  [data-phase='3'] .blocks b { animation-play-state: running; }
  @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14); } }

  .steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: var(--s-2); }
  .steps button { display: flex; align-items: baseline; gap: var(--s-2); padding: 10px 12px; text-align: left; font: 600 14px/1.25 var(--mono); color: var(--text-2); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 6px; cursor: pointer; transition: border-color .2s ease, color .2s ease, background .2s ease; }
  .steps button:hover { color: var(--text-1); border-color: var(--text-3); }
  .steps button.sel { color: var(--text-1); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-1)); }
  .steps .n { color: var(--accent); }
  .steps button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .caption { margin: 0; min-height: 3.2em; max-width: 760px; font-size: 16px; line-height: 1.6; color: var(--text-2); }

  .lead { margin: var(--s-8) 0 var(--s-4); max-width: 720px; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .cards { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  .card { position: relative; display: grid; align-content: start; gap: var(--s-2); padding: var(--s-4); background: var(--surface-1); border: 1px solid var(--divider); border-top: 3px solid var(--accent); border-radius: 6px; }
  .num { font: 700 13px var(--mono); color: var(--accent); }
  .card h3 { margin: 0; font: 700 17px/1.25 var(--mono); letter-spacing: -0.01em; text-wrap: balance; }
  .card p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--text-2); }
  .where { margin-top: var(--s-1); font-size: 12px; color: var(--text-3); }
  .where b { color: var(--text-1); font-weight: 600; }

  .two { display: grid; gap: var(--s-8); margin-top: var(--s-8); }
  h3 { margin: 0 0 var(--s-3); font: 700 16px var(--mono); }
  .quick ol { margin: 0; padding-left: 22px; display: grid; gap: var(--s-2); color: var(--text-2); font-size: 15px; line-height: 1.5; }
  .quick li::marker { color: var(--accent); font: 700 13px var(--mono); }
  dl { margin: 0; display: grid; gap: var(--s-2); }
  dl div { display: flex; align-items: baseline; gap: var(--s-3); }
  dt { flex: 0 0 auto; min-width: 150px; }
  dd { margin: 0; color: var(--text-2); font-size: 14px; }
  kbd { font: 600 12px var(--mono); padding: 2px 7px; background: var(--surface-2); border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; color: var(--text-1); }
  .note { margin: var(--s-4) 0 0; font-size: 13px; color: var(--text-3); }

  @media (min-width: 900px) { .two { grid-template-columns: 1.2fr 1fr; } }
  @media (max-width: 520px) {
    .how { --nw: 40px; --cg: 8px; --g: 3px; --dp: 10px; }
    .nm { font-size: 9px; letter-spacing: .04em; }
    dl div { flex-direction: column; gap: 2px; } dt { min-width: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .playhead span { animation: none; }
    [data-phase] .cells i.on { animation: none; }
    .blocks b { animation: none; }
    .song, .lane, .cells i { transition: none; }
  }
</style>
