<script lang="ts">
  import Hero from './Hero.svelte';
  import SoundLab from './SoundLab.svelte';
  import Story from './story/Story.svelte';
  import PhoneScreens from './PhoneScreens.svelte';
  import Finale from './Finale.svelte';
</script>

<main class="home">
  <Hero />

  <SoundLab />

  <Story />

  <PhoneScreens />

  <Finale />
</main>

<style>
  .home { position: relative; isolation: isolate; max-width: 1200px; margin: 0 auto; padding: 0 var(--pad); }
</style>
