<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { features, stages } from './content';
  import { APP_HASH, featureHash } from './route';
  import Glyph from './Glyph.svelte';
  import Hero from './Hero.svelte';
  import Story from './story/Story.svelte';
  import PhoneScreens from './PhoneScreens.svelte';
  import { reveal, spotlight } from './fx';
  import SiteBar from './SiteBar.svelte';

  const all = $derived(features());
  const list = $derived(stages().map((s) => ({ ...s, items: all.filter((f) => f.stage === s.id) })));
  // a node takes the colour of its place in the flow
  const colour = (id: string) => `var(--track-${all.findIndex((f) => f.id === id) % 8})`;
</script>

<SiteBar float />

<main class="home">
  <Hero />

  <Story />

  <PhoneScreens />

  <section class="map" aria-labelledby="map-title">
    <div class="maphead">
      <h2 id="map-title">{tl('From an idea to a finished track')}</h2>
      <p>{tl('The whole tool on one diagram. Signal flows left to right; open any block to read what it does and how to try it.')}</p>
    </div>
    <ol class="flow">
      {#each list as s, i (s.id)}
        <li class="stage" style="--i:{i}" use:reveal={i * 90}>
          <div class="shead">
            <span class="n">{s.n}</span>
            <span class="st">{s.title}</span>
          </div>
          <p class="stext">{s.text}</p>
          <ul class="nodes">
            {#each s.items as f, j (f.id)}
              <li use:reveal={i * 90 + 140 + j * 80}>
                <a class="node" use:spotlight href={featureHash(f.id)} style="--c:{colour(f.id)}">
                  <Glyph id={f.id} />
                  <span class="nt">{f.title}</span>
                  <span class="ns">{f.short}</span>
                  <span class="go" aria-hidden="true">→</span>
                </a>
              </li>
            {/each}
          </ul>
        </li>
      {/each}
    </ol>
    <p class="loopback"><span aria-hidden="true">↺</span> {tl('And round again: a shared beat opens as a new project for the next jam.')}</p>
  </section>

  <section class="close">
    <h2>{tl('Ready when you are')}</h2>
    <a class="btn primary big" href={APP_HASH}>{tl('Open Groove')} →</a>
  </section>
</main>

<style>
  .home { position: relative; isolation: isolate; max-width: 1200px; margin: 0 auto; padding: 0 var(--pad) 96px; }

  .map { padding-top: 48px; scroll-margin-top: 8px; }
  .maphead { display: grid; gap: var(--s-2); margin-bottom: var(--s-8); max-width: 720px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; }
  .maphead p { margin: 0; color: var(--text-2); font-size: 16px; line-height: 1.6; }

  .flow { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-6); }
  .stage { position: relative; padding-left: 28px; }
  /* the signal line: down the left on a phone, across the top on a wide screen */
  .stage::before { content: ''; position: absolute; left: 7px; top: 22px; bottom: calc(-1 * var(--s-6)); width: 2px; background: linear-gradient(180deg, var(--divider) 0 38%, color-mix(in srgb, var(--accent) 85%, transparent) 50%, var(--divider) 62% 100%) 0 0 / 100% 300%; animation: flowv 3.4s linear infinite; animation-delay: calc(var(--i) * -0.7s); }
  .stage:last-child::before { bottom: 0; }
  .shead { position: relative; display: flex; align-items: baseline; gap: var(--s-2); }
  .shead::before { content: ''; position: absolute; left: -26px; top: 4px; width: 12px; height: 12px; border-radius: 50%; background: var(--surface-0); border: 2px solid var(--accent); }
  .n { font: 700 13px var(--mono); color: var(--accent); }
  .st { font: 700 13px var(--mono); letter-spacing: .14em; text-transform: uppercase; }
  .stext { margin: 4px 0 var(--s-3); color: var(--text-2); font-size: 13px; }
  .nodes { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }

  .node {
    position: relative;
    display: grid;
    gap: 6px;
    height: 100%;
    padding: var(--s-3) var(--s-3) var(--s-4);
    color: var(--text-1);
    text-decoration: none;
    background: var(--surface-1);
    border: 1px solid var(--divider);
    border-top: 3px solid var(--c);
    border-radius: 6px;
    transition: border-color .15s ease, transform .15s ease, background .15s ease;
  }
  .node:hover, .node:focus-visible { border-color: var(--c); background: radial-gradient(220px circle at var(--mx, 50%) var(--my, 0%), color-mix(in srgb, var(--c) 20%, transparent), transparent 70%), var(--surface-2); transform: translateY(-2px); }
  .node :global(svg) { transition: transform .35s cubic-bezier(.2, .7, .3, 1); transform-origin: 20% 50%; }
  .node:hover :global(svg) { transform: scale(1.08); }
  .node:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .nt { font: 700 16px/1.2 var(--mono); letter-spacing: -0.01em; margin-top: var(--s-1); padding-right: 20px; }
  .ns { font-size: 13px; line-height: 1.45; color: var(--text-2); }
  .go { position: absolute; right: var(--s-3); bottom: var(--s-3); color: var(--text-3); transition: color .15s ease, transform .15s ease; }
  .node:hover .go { color: var(--c); transform: translateX(3px); }

  .loopback { margin: var(--s-6) 0 0; padding-left: 28px; color: var(--text-2); font-size: 13px; }
  .loopback span { color: var(--accent); font-weight: 700; }

  .close { margin-top: 72px; padding: 32px var(--s-6); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-4); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 6px; }

  @media (min-width: 1000px) {
    .flow { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--s-4); align-items: start; }
    .stage { padding-left: 0; padding-top: 28px; }
    .stage::before { left: 6px; right: calc(-1 * var(--s-4)); top: 7px; bottom: auto; width: auto; height: 2px; background: linear-gradient(90deg, var(--divider) 0 38%, color-mix(in srgb, var(--accent) 85%, transparent) 50%, var(--divider) 62% 100%) 0 0 / 300% 100%; animation: flowh 3.4s linear infinite; animation-delay: calc(var(--i) * -0.7s); }
    .stage:last-child::before { right: 0; }
    .stage:not(:last-child)::after { content: '▸'; position: absolute; top: -3px; right: -12px; color: var(--text-3); font-size: 14px; }
    .shead::before { left: 0; top: -28px; }
    .nodes { grid-template-columns: 1fr; }
    .loopback { padding-left: 0; text-align: right; }
  }
  @keyframes flowv { to { background-position: 0 100%; } }
  @keyframes flowh { to { background-position: 100% 0; } }
  @media (prefers-reduced-motion: reduce) { .stage::before { animation: none; } .node, .go { transition: none; } }
</style>
