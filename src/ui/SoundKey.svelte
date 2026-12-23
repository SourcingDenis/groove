<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { KEY_PAGE } from '../connect/soundgen';
  import { setSoundKey, soundKey } from '../connect/soundkey.svelte';

  let typed = $state('');
  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!typed.trim()) return;
    setSoundKey(typed);
    typed = '';
  }
</script>

{#if soundKey.value}
  <p>{tl('The ElevenLabs key ending in {end} is saved in this browser.', { end: soundKey.value.slice(-4) })}</p>
  <button class="danger" onclick={() => setSoundKey('')}>{tl('Remove the key')}</button>
{:else}
  <p>{tl('Sounds are made by ElevenLabs with your own key. It stays in this browser: not in projects, links, files or sync.')}</p>
  <p>{tl('Make a separate key with access to Sound Effects only and a credit limit.')} <a href={KEY_PAGE} target="_blank" rel="noopener noreferrer">{tl('Get a key')}</a></p>
  <form onsubmit={save}>
    <input type="password" bind:value={typed} autocomplete="off" spellcheck="false" placeholder={tl('ElevenLabs key')} aria-label={tl('ElevenLabs key')} />
    <button type="submit" disabled={!typed.trim()}>{tl('Save')}</button>
  </form>
{/if}

<style>
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  a { color: var(--accent); }
  form { display: grid; grid-template-columns: 1fr auto; gap: 4px; width: 100%; }
  input { min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
</style>
