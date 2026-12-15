<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { concepts } from './content';

  const cards = $derived(concepts());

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

<style>
  .stage { --g: 4px; --dp: var(--s-4); --nw: 54px; --cg: var(--s-3); display: grid; gap: var(--s-4); }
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

  @media (max-width: 520px) {
    .stage { --nw: 40px; --cg: 8px; --g: 3px; --dp: 10px; }
    .nm { font-size: 9px; letter-spacing: .04em; }
  }
  @media (prefers-reduced-motion: reduce) {
    .playhead span { animation: none; }
    [data-phase] .cells i.on { animation: none; }
    .blocks b { animation: none; }
    .song, .lane, .cells i { transition: none; }
  }
</style>
