<script lang="ts">
  import Icon from './Icon.svelte';
  import Popover from './Popover.svelte';
  import { tl } from '../i18n.svelte';

  /** ● in the top bar: the notes under your fingers, what was just played, and everything you hear. */
  interface Props {
    recNotes: boolean;
    recSet: boolean;
    busy: boolean;
    onRecNotes: () => void;
    onRecSet: () => void;
    canCapture: boolean;
    onCapture: () => void;
  }
  let p: Props = $props();
  const recording = $derived(p.recNotes || p.recSet);
</script>

<Popover label={tl('Record')} name={tl('Record')} button={recording ? 'rec on' : 'rec'} tour="record">
  {#snippet face()}<Icon name="record" /><span class="word">&nbsp;{tl('Record')}</span> <Icon name="caret-down" />{/snippet}
  {#snippet children(close)}
    <button class="item" role="menuitemcheckbox" aria-checked={p.recNotes} onclick={() => { close(); p.onRecNotes(); }}>
      <b>{p.recNotes ? tl('Stop recording notes') : tl('Record notes')}</b>
      <small>{tl('Writes what you play and every knob you move into the pattern. If nothing is playing, one bar is counted in first.')}</small>
    </button>
    <button class="item" role="menuitem" disabled={!p.canCapture} onclick={() => { close(); p.onCapture(); }}>
      <b>{tl('Capture')}</b>
      <small>{tl('Makes a clip of what you just played, though nothing was recording.')}</small>
    </button>
    <button class="item" role="menuitemcheckbox" aria-checked={p.recSet} disabled={p.busy && !p.recSet} onclick={() => { close(); p.onRecSet(); }}>
      <b>{p.recSet ? tl('Stop and save') : tl('Record set')}</b>
      <small>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</small>
    </button>
  {/snippet}
</Popover>
