<script lang="ts">
  /** `#/devices`: the Max for Live devices. A showcase: nothing here can be downloaded yet. */
  import { tl } from '../../i18n.svelte';
  import { liveDevices } from './devices';
  import { reveal } from './fx';
  import SiteBar from './SiteBar.svelte';

  // the pictures by file name, which is the id of the device
  const files = import.meta.glob<string>('./devices/*.webp', { eager: true, import: 'default', query: '?url' });
  const WIDTH: Record<string, number> = { breakback: 702, catchback: 500, jamback: 500, noteback: 480, warpback: 560 };
  const all = $derived(liveDevices());
</script>

<SiteBar />

<main class="page">
  <nav class="crumbs" aria-label={tl('Breadcrumbs')}>
    <a href="#/">← {tl('Feature map')}</a>
    <span aria-hidden="true">/</span>
    <span>{tl('Devices for Ableton Live')}</span>
  </nav>

  <header>
    <!-- words only: Ableton's trademark guidelines allow a phrase about compatibility, less prominent than our own name, and never its logo or the Live icon -->
    <ul class="works">
      <li><small>{tl('Compatible with')}</small> <b>Ableton Live</b></li>
      <li><small>{tl('Runs on')}</small> <b>Max for Live</b></li>
    </ul>
    <h1>{tl('Groove devices')}</h1>
    <p class="lead">{tl('Five devices from the maker of Groove: for breaks, for sampling, and for the good moments nobody recorded.')}</p>
    <p class="state"><b>{tl('Coming soon')}</b> {tl('The devices are being tested and cannot be downloaded yet.')}</p>
  </header>

  {#each all as d, i (d.id)}
    <section style="--c:var(--track-{i})" aria-labelledby="dev-{d.id}" use:reveal={0}>
      <div class="text">
        <p class="kicker">{d.kind}</p>
        <h2 id="dev-{d.id}">{d.name}</h2>
        <p class="title">{d.title}</p>
        <p class="body">{d.lead}</p>
        <ul>{#each d.points as p (p)}<li>{p}</li>{/each}</ul>
      </div>
      <!-- a phone scrolls the picture sideways: shrunk to the screen its text could not be read -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="shot" role="group" tabindex="0" aria-label={tl('{name}: the interface', { name: d.name })}>
        <img src={files[`./devices/${d.id}.webp`]} width={WIDTH[d.id]} height="169" loading="lazy" alt={tl('{name}: the interface', { name: d.name })} />
      </div>
    </section>
  {/each}

  <p class="fine">{tl('Made for Live 12 Suite, or Standard with Max for Live. The pictures are previews of the interface. Ableton, Live and Max for Live are trademarks of Ableton AG. This is an independent project, not authorized, sponsored or approved by Ableton AG.')}</p>
</main>

<style>
  .page { max-width: 1080px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  .crumbs { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; padding: var(--s-4) 0; font: var(--fs-label) var(--font); color: var(--text-2); }
  /* a finger needs more than the line of text */
  .crumbs a { padding: 14px 0; margin: -14px 0; color: var(--text-1); text-decoration: none; }
  .crumbs a:hover { text-decoration: underline; text-underline-offset: 4px; }

  header { padding: var(--s-6) 0 56px; }
  .kicker { margin: 0 0 var(--s-3); font: 600 var(--fs-caption) var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--c, var(--now)); }
  .works { display: flex; flex-wrap: wrap; gap: var(--s-3); margin: 0 0 var(--s-6); padding: 0; list-style: none; }
  .works li { display: grid; gap: 2px; padding: var(--s-3) var(--s-4); background: var(--surface-1); border-radius: var(--r-panel); }
  .works small { font: var(--fs-caption) var(--font); color: var(--text-2); }
  .works b { font: 700 var(--fs-display)/1.2 var(--font); }
  h1 { margin: 0; font: 700 clamp(32px, 5vw, 56px)/1.05 var(--font); letter-spacing: -0.03em; }
  .lead { margin: var(--s-6) 0; font-size: var(--fs-value); line-height: 1.65; color: var(--text-2); max-width: 620px; }
  .state { margin: 0; padding: var(--s-3) var(--s-4); max-width: 620px; box-sizing: border-box; font-size: var(--fs-title); line-height: 1.5; color: var(--text-2); background: var(--surface-1); border-radius: var(--r-panel); }
  .state b { color: var(--text-1); }

  section { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-6); padding: 40px 0; border-top: 1px solid var(--divider); }
  h2 { margin: 0; font: 700 clamp(24px, 3vw, 32px)/1.1 var(--font); letter-spacing: -0.02em; }
  .title { margin: var(--s-2) 0 0; font: 600 var(--fs-value)/1.35 var(--font); }
  .body { margin: var(--s-4) 0 0; font-size: var(--fs-title); line-height: 1.6; color: var(--text-2); }
  section ul { margin: var(--s-4) 0 0; padding: 0; list-style: none; display: grid; gap: var(--s-2); }
  section li { padding-left: var(--s-4); border-left: 3px solid var(--c); font-size: var(--fs-title); line-height: 1.5; }
  .shot { overflow-x: auto; width: fit-content; max-width: 100%; box-sizing: border-box; align-self: start; border-radius: var(--r-panel); background: #363636; } /* the face of the devices in the pictures */
  img { display: block; }
  .fine { margin: var(--s-6) 0 0; font-size: var(--fs-label); line-height: 1.6; color: var(--text-2); max-width: 720px; }

  @media (min-width: 860px) {
    section { grid-template-columns: minmax(0, 1fr) auto; column-gap: 40px; }
    /* the widest device goes under its text */
    section:has(img[width='702']) { grid-template-columns: minmax(0, 1fr); }
  }
</style>
