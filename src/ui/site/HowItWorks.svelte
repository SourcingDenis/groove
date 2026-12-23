<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { concepts, firstBeat, firstBeatPhone, shortcuts } from './content';
  import { reveal } from './fx';
  import { START_HASH } from './route';
  import DiagramFlow from './diagrams/DiagramFlow.svelte';
  import DiagramSteps from './diagrams/DiagramSteps.svelte';
  import DiagramClips from './diagrams/DiagramClips.svelte';
  import DiagramSound from './diagrams/DiagramSound.svelte';
  import DiagramSong from './diagrams/DiagramSong.svelte';

  // one diagram per idea, in the same order as the cards
  const diagrams = [DiagramSteps, DiagramClips, DiagramSound, DiagramSong];

  const cards = $derived(concepts());
  // the recipe for the device you are reading on, switchable
  let onPhone = $state(typeof matchMedia === 'function' && matchMedia('(max-width: 599px)').matches);
  const recipe = $derived(onPhone ? firstBeatPhone() : firstBeat());
  const keys = $derived(shortcuts());
</script>

<section class="how" id="how" aria-labelledby="how-title">
  <h1 id="how-title">{tl('How it works')}</h1>
  <p class="lead">{tl('Groove is built like a clip launcher: small loops you start and stop together, then arrange into a song. Four ideas are all you need.')}</p>

  <figure class="fig overview" use:reveal><DiagramFlow /></figure>

  <ol class="cards">
    {#each cards as c, i (c.n)}
      {@const Dia = diagrams[i]}
      <li class="card" use:reveal>
        <div class="txt">
          <span class="num" aria-hidden="true">{c.n}</span>
          <h3>{c.title}</h3>
          <p>{c.text}</p>
          <span class="where">{tl('In the app')}: <b>{c.where}</b></span>
        </div>
        {#if Dia}<figure class="fig"><Dia /></figure>{/if}
      </li>
    {/each}
  </ol>

  <div class="two">
    <div class="quick" id="first-beat" use:reveal>
      <h3>{tl('Your first beat in five minutes')}</h3>
      <div class="seg" role="group" aria-label={tl('Device')}>
        <button class:sel={!onPhone} aria-pressed={!onPhone} onclick={() => (onPhone = false)}>{tl('Computer and tablet')}</button>
        <button class:sel={onPhone} aria-pressed={onPhone} onclick={() => (onPhone = true)}>{tl('Phone')}</button>
      </div>
      {#key onPhone}
      <ol>
        {#each recipe as r, i}<li use:reveal={i * 70}>{r}</li>{/each}
      </ol>
      {/key}
      <a class="btn primary begin" href={START_HASH}>{tl('Make it step by step')} →</a>
    </div>
    <div class="keys" id="keys" use:reveal={120}>
      <h3>{tl('Keys')}</h3>
      <dl>
        {#each keys as [k, d]}
          <div><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>
        {/each}
      </dl>
      <p class="note">{tl('On a phone: ▶ / ■ and undo sit in the bottom bar; tempo, recording and the song are under ⋯.')}</p>
    </div>
  </div>
</section>

<style>
  .how { padding-top: 48px; scroll-margin-top: 72px; }
  h1 { margin: 0 0 var(--s-4); font: 700 clamp(26px, 4vw, 40px)/1.1 var(--mono); letter-spacing: -0.02em; }
  .lead { margin: 0 0 var(--s-4); max-width: 720px; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .fig { margin: 0; padding: var(--s-3); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 6px; }
  .overview { margin-bottom: var(--s-4); }
  .cards { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); }
  .txt { display: grid; align-content: start; gap: var(--s-2); }
  .card { position: relative; display: grid; align-items: center; gap: var(--s-4); padding: var(--s-4); background: var(--surface-1); border: 1px solid var(--divider); border-top: 3px solid var(--accent); border-radius: 6px; }
  .num { font: 700 13px var(--mono); color: var(--accent); }
  .card h3 { margin: 0; font: 700 17px/1.25 var(--mono); letter-spacing: -0.01em; text-wrap: balance; }
  .card p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--text-2); }
  .where { margin-top: var(--s-1); font-size: 12px; color: var(--text-3); }
  .where b { color: var(--text-1); font-weight: 600; }

  .quick, .keys { scroll-margin-top: 112px; }
  .two { display: grid; gap: var(--s-8); margin-top: var(--s-8); }
  h3 { margin: 0 0 var(--s-3); font: 700 16px var(--mono); }
  .seg { display: inline-flex; gap: 2px; margin-bottom: var(--s-3); padding: 2px; background: var(--surface-1); border: 1px solid var(--divider); border-radius: 6px; }
  .seg button { min-height: 32px; padding: 0 12px; font: 600 12px var(--mono); background: transparent; border-color: transparent; color: var(--text-2); }
  .seg button.sel { background: var(--surface-3); color: var(--text-1); }
  .quick ol { margin: 0; padding-left: 22px; display: grid; gap: var(--s-2); color: var(--text-2); font-size: 15px; line-height: 1.5; }
  .begin { margin-top: var(--s-4); }
  .quick li::marker { color: var(--accent); font: 700 13px var(--mono); }
  dl { margin: 0; display: grid; gap: var(--s-2); }
  dl div { display: flex; align-items: baseline; gap: var(--s-3); }
  dt { flex: 0 0 auto; min-width: 150px; }
  dd { margin: 0; color: var(--text-2); font-size: 14px; }
  kbd { font: 600 12px var(--mono); padding: 2px 7px; background: var(--surface-2); border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; color: var(--text-1); }
  .note { margin: var(--s-4) 0 0; font-size: 13px; color: var(--text-3); }

  @media (min-width: 900px) { .card { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); } .card:nth-child(even) .fig { order: -1; } .two { grid-template-columns: 1.2fr 1fr; } }
  @media (max-width: 520px) {
    dl div { flex-direction: column; gap: 2px; } dt { min-width: 0; }
  }
</style>
