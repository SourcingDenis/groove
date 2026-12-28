<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';

  /** The page on the computer that runs Groove Link: the code the phone scans, and what to set in Live. */

  interface Way { url: string; qr: string }
  interface State {
    midi: 'port' | 'iac' | 'print';
    phones: number;
    name: Way | null;
    ip: Way | null;
    /** null until a phone or Groove is on: only then does the program join the session */
    link: { bpm: number; peers: number; playing: boolean } | null;
  }
  let st = $state<State | null>(null);
  /** 'elsewhere': this page was opened on another device, which gets no code */
  let lost = $state<'elsewhere' | 'gone' | null>(null);
  async function load() {
    try {
      const r = await fetch('/status', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (r.status === 403) { lost = 'elsewhere'; return; }
      st = await r.json();
      lost = null;
    } catch {
      lost = 'gone';
    }
  }
  onMount(() => {
    void load();
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  });
  const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
  const main = $derived(st ? (st.name ?? st.ip) : null);
  const port = $derived(st?.midi === 'iac' ? 'IAC Driver' : 'Groove');
</script>

<main>
  <div class="page">
  <header>
    <h1>Groove Link</h1>
    <p>{tl('Your iPhone as a controller for Ableton Live')}</p>
  </header>

  {#if lost === 'elsewhere'}
    <p class="err">{tl('This page opens only on the computer that runs Groove Link. On the phone, scan the code there.')}</p>
  {:else if lost === 'gone'}
    <p class="err" role="alert">{tl('Groove Link has stopped.')}</p>
  {:else if st && main}
    <div class="cols">
      <section class="card">
        <img class="code" src={picture(main.qr)} alt={tl('Code for the phone')} width="232" height="232" />
        <p>{tl('Point the iPhone’s camera at the code and open the link.')}</p>
        <a class="url" href={main.url}>{main.url}</a>
        {#if st.name && st.ip}
          <details>
            <summary>{tl('The phone can’t open it?')}</summary>
            <p>{tl('This code uses the computer’s number on the network instead of its name. The phone has to be on the same network: the same Wi-Fi, or the iPhone’s Personal Hotspot over the cable.')}</p>
            <img class="code" src={picture(st.ip.qr)} alt={tl('Code for the phone')} width="232" height="232" />
            <a class="url" href={st.ip.url}>{st.ip.url}</a>
          </details>
        {/if}
      </section>
      <section class="card">
        <h2>{tl('In Live')}</h2>
        <ol>
          <li>{tl('Open Settings → Link, Tempo & MIDI.')}</li>
          <li>{tl('Under MIDI Ports turn on Track and Remote for the input “{port}”.', { port })}</li>
          <li>{tl('For drums: on a Drum Rack track choose MIDI From “{port}”, channel 10, and arm it. For a synth: channel 1.', { port })}</li>
          <li>{tl('For knobs and scenes: press Cmd+M, click a control in Live, then move one on the phone. Press Cmd+M again when done.')}</li>
          <li>{tl('For ▶ and tempo turn on Link and Start Stop Sync in Live, before the phone connects to keep your set’s tempo.')}</li>
        </ol>
        {#if st.midi === 'print'}<p class="err">{tl('Test mode: the notes are printed in the program’s window and do not reach Live.')}</p>{/if}
        <dl>
          <dt>{tl('Phones connected')}</dt>
          <dd class="num">{st.phones}</dd>
          <dt>{tl('Ableton Link')}</dt>
          <dd>
            {#if !st.link}{tl('Joins when a phone connects')}
            {:else}{st.link.peers ? tl('{bpm} BPM, in time with Live', { bpm: Math.round(st.link.bpm) }) : tl('No other Link app yet')}{/if}
          </dd>
        </dl>
      </section>
    </div>
  {/if}
  </div>
</main>

<style>
  /* a page to read and click on a computer, not to play */
  main { height: 100%; overflow: auto; user-select: text; -webkit-user-select: text; }
  .page { max-width: 880px; margin: 0 auto; padding: 32px 24px; display: flex; flex-direction: column; gap: 24px; }
  h1 { margin: 0; font-size: var(--fs-big); }
  header p { margin: 4px 0 0; color: var(--text-2); }
  .cols { display: grid; grid-template-columns: minmax(0, 320px) minmax(0, 1fr); gap: 16px; align-items: start; }
  @media (max-width: 700px) { .cols { grid-template-columns: minmax(0, 1fr); } }
  section { padding: 16px; gap: 12px; }
  h2 { margin: 0; font-size: var(--fs-title); }
  p { margin: 0; line-height: 1.5; }
  .code { align-self: center; border-radius: var(--r-cell); }
  .url { font-family: var(--mono); font-size: var(--fs-caption); color: var(--text-2); overflow-wrap: anywhere; }
  details > :not(summary) { margin-bottom: 8px; }
  details img { display: block; margin-inline: auto; }
  ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; line-height: 1.45; }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; margin: 0; }
  dt { color: var(--text-2); }
  dd { margin: 0; }
</style>
