<script lang="ts">
  import Help from './Help.svelte';
  import Sign from './Sign.svelte';
  import { tl } from '../i18n.svelte';
  import { LINK_DOWNLOAD, SHIFT_MAX, type Link } from '../live/link';
  import { channelRows, EARLY_MAX, type LiveOut } from '../live/out';
  import type { Track } from '../model';

  interface Props {
    link: Link;
    out: LiveOut;
    tracks: Track[];
    /** bumped whenever the Link state or the settings of what goes to Live change */
    version: number;
    /** a mouse and a keyboard: Groove Link can run on this device. A phone only learns what it does for it. */
    computer: boolean;
  }
  let { link, out, tracks, version, computer }: Props = $props();

  // `version` is read so this re-renders on every change (the Link object is not reactive)
  const st = $derived.by(() => {
    void version;
    return { status: link.status, peers: link.peers, startStop: link.startStop, shift: link.shift, midi: link.midi };
  });
  const o = $derived.by(() => { void version; return out.settings; });
  const rows = $derived(channelRows(tracks, o.drums));
  const port = $derived(st.midi === 'iac' ? 'IAC Driver' : 'Groove');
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
    <div class="into">
      <h4>{tl('Into Live')}<Help article="to-live" /></h4>
      {#if st.midi}
        <label class="check"><input type="checkbox" checked={o.on} onchange={(e) => out.set({ on: e.currentTarget.checked })} />{tl('Play Groove’s notes into Live')}</label>
        {#if o.on}
          <p>{tl('In Live, on a MIDI track choose MIDI From “{port}” and a channel, and set Monitor to In.', { port })}</p>
          <ul class="channels" aria-label={tl('Channels')}>
            {#each rows as r (r.ch)}<li><b>{tl('Ch. {n}', { n: r.ch })}</b> {r.names.join(', ')}</li>{/each}
          </ul>
          <label class="check"><input type="checkbox" checked={o.drums} onchange={(e) => out.set({ drums: e.currentTarget.checked })} />{tl('All drums on channel 10, for one Drum Rack')}</label>
          <label class="check"><input type="checkbox" checked={o.silent} onchange={(e) => out.set({ silent: e.currentTarget.checked })} />{tl('Silence Groove’s own synths and drums')}</label>
          {#if o.silent && tracks.some((t) => t.kind === 'sampler')}<p>{tl('Samples and recordings still sound in Groove: Live doesn’t have their audio.')}</p>{/if}
          <label class="shift">{tl('Send early, ms')}
            <input type="number" min="0" max={EARLY_MAX} step="1" value={o.early} onchange={(e) => { out.set({ early: e.currentTarget.valueAsNumber }); e.currentTarget.value = String(out.settings.early); }} />
          </label>
          <p>{tl('If Live sounds late, raise the number.')}</p>
        {/if}
      {:else}
        <p>{tl('To play Groove’s notes into Live, run the newest Groove Link on a Mac.')}</p>
      {/if}
    </div>
    <button onclick={() => link.disable()}>{tl('Disconnect')}</button>
  {:else}
    <p>{tl('Play in time with Ableton Live and other Link apps: one tempo, one bar. Needs Groove Link, a small program running on this computer.')}</p>
    {#if st.status === 'connecting'}
      <p class="seek" role="status"><Sign name="radio" size={36} /><span>{tl('Looking for Groove Link… Start it on this computer. If the browser asks about access to the local network, allow it.')}</span></p>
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
  .seek { display: flex; align-items: center; gap: var(--s-4); padding: var(--s-2) var(--s-1); }
  a { color: var(--text-1); font-size: var(--fs-body); }
  label { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); min-height: var(--ctl); }
  .shift { justify-content: space-between; }
  .shift input { width: 90px; padding: 0 8px; }
  .pad { display: flex; align-items: center; gap: 4px; padding-top: 8px; border-top: 1px solid var(--divider); }
  .into { display: flex; flex-direction: column; gap: 8px; padding: 8px 0; border-block: 1px solid var(--divider); }
  h4 { display: flex; align-items: center; gap: 4px; margin: 0; font-size: var(--fs-body); }
  .channels { margin: 0; padding: 0; list-style: none; font-size: var(--fs-body); color: var(--text-2); display: flex; flex-direction: column; gap: 2px; }
  .channels b { display: inline-block; min-width: 6ch; font-family: var(--font-mono); font-weight: 500; color: var(--text-1); margin-right: 6px; }
</style>
