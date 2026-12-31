<script lang="ts">
  import Icon from './Icon.svelte';
  import Popover from './Popover.svelte';
  import DawPicker from './DawPicker.svelte';
  import type { AnyDaw } from '../export/daw';
  import { tl } from '../i18n.svelte';

  /** What leaves Groove: a link, the song as sound, a package for a DAW. */
  interface Props {
    busy: boolean;
    recSet: boolean;
    renderHint: string;
    stemsHint: string;
    onShareLink: () => void;
    /** given when the beat has recordings, which a plain link leaves behind */
    onSendFile?: () => void;
    onRender: () => void;
    onStems: () => void;
    onRelease: () => void;
    onLive: () => void;
    onDaw: (daw: AnyDaw) => void;
  }
  let p: Props = $props();
</script>

<Popover label={tl('Export')} name={tl('Export')} title={tl('Export')}>
  {#snippet face()}<Icon name="export" /><span class="word">&nbsp;{tl('Export')}</span> <Icon name="caret-down" />{/snippet}
  {#snippet children(close)}
    <button class="item" role="menuitem" disabled={p.busy} onclick={() => { close(); p.onShareLink(); }}>
      <b>{tl('Share a link to this beat')}</b>
      <small>{tl('Whoever opens it can play it and make their own version.')}</small>
    </button>
    {#if p.onSendFile}
      {@const send = p.onSendFile}
      <button class="item" role="menuitem" disabled={p.busy} onclick={() => { close(); send(); }}>
        <b>{tl('Send the beat with its audio')}</b>
        <small>{tl('A .groove file with your recordings and samples. It opens in Groove as a project.')}</small>
      </button>
    {/if}
    <button class="item" role="menuitem" disabled={p.busy || p.recSet} onclick={() => { close(); p.onRender(); }}>
      <b>{tl('Render song to WAV')}</b>
      <small>{p.renderHint}</small>
    </button>
    <button class="item" role="menuitem" disabled={p.busy || p.recSet} onclick={() => { close(); p.onStems(); }}>
      <b>{tl('Export stems (ZIP)')}</b>
      <small>{p.stemsHint}</small>
    </button>
    <button class="item" role="menuitem" disabled={p.busy || p.recSet} onclick={() => { close(); p.onRelease(); }}>
      <b>{tl('Release package')}</b>
      <small>{tl('Every version of the finished track at once, checked for errors.')}</small>
    </button>
    <DawPicker disabled={p.busy || p.recSet} onPick={(d) => { close(); if (d === 'live') p.onLive(); else p.onDaw(d); }} />
  {/snippet}
</Popover>
