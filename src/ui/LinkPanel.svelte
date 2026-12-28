<script lang="ts">
  import Help from './Help.svelte';
  import { tl } from '../i18n.svelte';
  import { LINK_DOWNLOAD, SHIFT_MAX, type Link } from '../live/link';

  interface Props {
    link: Link;
    /** bumped whenever the Link state changes */
    version: number;
    /** a mouse and a keyboard: Groove Link can run on this device. A phone only learns what it does for it. */
    computer: boolean;
  }
  let { link, version, computer }: Props = $props();

  // `version` is read so this re-renders on every change (the Link object is not reactive)
  const st = $derived.by(() => {
    void version;
    return { status: link.status, peers: link.peers, startStop: link.startStop, shift: link.shift };
  });
</script>

<div class="card">
  {#if !computer}
    <h3>{tl('Ableton Live')}<Help article="controller" /></h3>
    <p>{tl('This phone can be a controller for Ableton Live: its clips, pads, keys and knobs. On the Mac, download Groove Link and open it, then scan the code it shows with this phone’s camera.')}</p>
    <a href={LINK_DOWNLOAD} target="_blank" rel="noopener">{tl('Download Groove Link')}</a>
  {:else}
  <h3>{tl('Ableton Link')}<Help article="perform" /></h3>
  {#if st.status === 'on'}
    <p role="status">{st.peers ? tl('Playing in time with other apps: {n}', { n: st.peers }) : tl('Connected. No other Link app yet: turn on Link in Ableton Live.')}</p>
    <label class="check"><input type="checkbox" checked={st.startStop} onchange={(e) => link.setStartStop(e.currentTarget.checked)} />{tl('Start and stop together')}</label>
    <label class="shift">{tl('Shift Groove, ms')}
      <input type="number" min={-SHIFT_MAX} max={SHIFT_MAX} step="1" value={st.shift} onchange={(e) => { link.setShift(e.currentTarget.valueAsNumber); e.currentTarget.value = String(link.shift); }} />
    </label>
    <p>{tl('If Groove sounds early, raise the number; if late, lower it.')}</p>
    <button onclick={() => link.disable()}>{tl('Disconnect')}</button>
  {:else}
    <p>{tl('Play in time with Ableton Live and other Link apps: one tempo, one bar. Needs Groove Link, a small program running on this computer.')}</p>
    {#if st.status === 'connecting'}
      <p role="status">{tl('Looking for Groove Link… Start it on this computer. If the browser asks about access to the local network, allow it.')}</p>
      <button onclick={() => link.disable()}>{tl('Cancel')}</button>
    {:else}
      <button onclick={() => link.enable()}>{tl('Connect')}</button>
    {/if}
    <a href={LINK_DOWNLOAD} target="_blank" rel="noopener">{tl('Download Groove Link')}</a>
  {/if}
  <div class="pad">
    <p>{tl('On a Mac, Groove Link also makes your iPhone a controller for Live.')}</p>
    <Help article="controller" />
  </div>
  {/if}
</div>

<style>
  .card { background: var(--surface-1); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
  h3 { display: flex; align-items: center; gap: 4px; margin: 0; font-size: var(--fs-body); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  a { color: var(--text-1); font-size: var(--fs-body); }
  label { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); min-height: var(--ctl); }
  .shift { justify-content: space-between; }
  .shift input { width: 90px; padding: 0 8px; }
  .pad { display: flex; align-items: center; gap: 4px; padding-top: 8px; border-top: 1px solid var(--divider); }
</style>
