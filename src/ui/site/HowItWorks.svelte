<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { concepts, firstBeat, shortcuts } from './content';

  const cards = $derived(concepts());
  const recipe = $derived(firstBeat());
  const keys = $derived(shortcuts());

  // a toy sequencer: four tracks, sixteen steps, a playhead that runs along the bar
  const LANES = [
    { name: 'Kick', hits: [0, 4, 8, 12], c: 0 },
    { name: 'Snare', hits: [4, 12], c: 1 },
    { name: 'Hat', hits: [2, 6, 10, 14], c: 2 },
    { name: 'Bass', hits: [0, 3, 6, 10, 11], c: 4 },
  ];
</script>

<section class="how" id="how" aria-labelledby="how-title">
  <div class="head">
    <h2 id="how-title">{tl('How it works')}</h2>
    <p>{tl('Groove is built like a clip launcher: small loops you start and stop together, then arrange into a song. Four ideas are all you need.')}</p>
  </div>

  <div class="demo" aria-hidden="true">
    {#each LANES as l (l.name)}
      <div class="lane" style="--c: var(--track-{l.c})">
        <span class="nm">{l.name}</span>
        <div class="cells">
          {#each Array(16) as _, i}<i class:on={l.hits.includes(i)} class:beat={i % 4 === 0}></i>{/each}
        </div>
      </div>
    {/each}
    <div class="head-line"><span></span></div>
  </div>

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
  .how { padding-top: 48px; scroll-margin-top: 72px; }
  .head { display: grid; gap: var(--s-2); margin-bottom: var(--s-6); max-width: 720px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; }
  .head p { margin: 0; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .demo { position: relative; display: grid; gap: 6px; padding: var(--s-4); margin-bottom: var(--s-8); max-width: 760px; background: var(--surface-1); border: 1px solid var(--divider); border-radius: 8px; overflow: hidden; }
  .lane { display: grid; grid-template-columns: 52px 1fr; align-items: center; gap: var(--s-3); }
  .nm { font: 600 11px var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--text-2); }
  .cells { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; }
  .cells i { height: 22px; border-radius: 3px; background: var(--surface-2); }
  .cells i.beat { background: color-mix(in srgb, var(--text-3) 30%, var(--surface-2)); }
  .cells i.on { background: var(--c); }
  /* the playhead: one column wide, stepping through the sixteen cells in two seconds */
  .head-line { position: absolute; top: var(--s-4); bottom: var(--s-4); left: calc(var(--s-4) + 52px + var(--s-3)); right: var(--s-4); pointer-events: none; }
  .head-line span { position: absolute; top: 0; bottom: 0; left: 0; width: calc((100% - 45px) / 16 + 3px); border-radius: 3px; background: color-mix(in srgb, var(--accent) 28%, transparent); box-shadow: 0 0 0 1px var(--accent) inset; animation: run 2s steps(16, jump-none) infinite; }
  @keyframes run { from { transform: translateX(0); } to { transform: translateX(calc(15 * 100% )); } }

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
  @media (max-width: 520px) { dl div { flex-direction: column; gap: 2px; } dt { min-width: 0; } }
  @media (prefers-reduced-motion: reduce) { .head-line span { animation: none; } }
</style>
