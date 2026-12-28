<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { feel, setFeel } from './feel.svelte';
</script>

<div class="seg" role="group" aria-label={tl('Mouse and keys')}>
  <button class:sel={!feel.live} aria-pressed={!feel.live} onclick={() => setFeel('groove')}>Groove</button>
  <button class:sel={feel.live} aria-pressed={feel.live} onclick={() => setFeel('live')}>{tl('As in Ableton Live')}</button>
</div>
<p>{feel.live
  ? tl('A click selects, a double click adds a note or a clip, the triangle launches. Tab, F1–F10, Ctrl/⌘ + R, L, O and others do what they do in Live, not in the browser. Shift + Tab, then Tab, moves the focus.')
  : tl('A click launches a clip and draws a note. Tab, the F keys, Ctrl/⌘ + R and others stay with the browser.')}</p>

<style>
  .seg { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg button { min-width: 96px; }
  .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
</style>
