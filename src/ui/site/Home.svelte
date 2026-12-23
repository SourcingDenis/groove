<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { APP_HASH } from './route';
  import Hero from './Hero.svelte';
  import Story from './story/Story.svelte';
  import PhoneScreens from './PhoneScreens.svelte';
  import SiteBar from './SiteBar.svelte';
</script>

<SiteBar float />

<main class="home">
  <Hero />

  <Story />

  <PhoneScreens />

  <section class="close">
    <h2>{tl('Ready when you are')}</h2>
    <a class="btn primary big" href={APP_HASH}>{tl('Open Groove')} →</a>
  </section>
</main>

<style>
  .home { position: relative; isolation: isolate; max-width: 1200px; margin: 0 auto; padding: 0 var(--pad) 96px; }
  h2 { margin: 0; font: 700 clamp(22px, 3vw, 32px)/1.15 var(--mono); letter-spacing: -0.02em; }
  .close { margin-top: 72px; padding: 32px var(--s-6); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-4); background: var(--surface-1); border: 1px solid var(--divider); border-radius: 6px; }
</style>
