<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { FLAT_VEL, pianoKeys } from '../live/pads';
  import { pitchClassName, SCALES } from '../notes';
  import Icon from '../ui/Icon.svelte';
  import Sign from '../ui/Sign.svelte';
  import Knob from '../ui/simple/Knob.svelte';
  import Keys from '../ui/surface/Keys.svelte';
  import PadGrid from '../ui/surface/PadGrid.svelte';
  import XYPad from '../ui/XYPad.svelte';
  import { keepAwake } from './awake';
  import LiveClips from './LiveClips.svelte';
  import { Conn } from './conn';
  import { CHANNEL, DRUM_NOTES, Hands, KNOB_CC, liveName, midiValue, SCENE_NOTES, XY_CC, type Msg } from './hands';
  import type { LiveAsk } from './liveset';
  import { loadSetup, OCTAVES, saveSetup, type Tab } from './setup';

  /** A phone as a controller for Live: its clips, drum pads, a keyboard in a key, knobs, an XY pad and scene buttons. */

  const secret = encodeURIComponent(new URLSearchParams(location.search).get('k') ?? '');
  const conn = new Conn({
    socket: () => new WebSocket(`ws://${location.host}/ws?k=${secret}`),
    now: () => performance.now(),
    ask: async () => {
      try {
        const r = await fetch(`/alive?k=${secret}`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
        return r.status === 204 ? 'yes' : r.status === 403 ? 'old' : 'no';
      } catch {
        return 'no';
      }
    },
    reload: () => {
      // once in a while: a computer that answers but never takes the line must not make the page spin
      const at = 'groove.pad.reloaded';
      if (Date.now() - Number(sessionStorage.getItem(at) ?? 0) < 15_000) return;
      sessionStorage.setItem(at, String(Date.now()));
      location.reload();
    },
  });
  const hands = new Hands((m) => conn.send(m));
  /** a press with no finger to lift: a keyboard or a switch */
  function hit(ch: number, n: number) {
    const id = `hit:${ch}:${n}`;
    hands.down(id, ch, n, FLAT_VEL);
    setTimeout(() => hands.up(id), 150);
  }

  let status = $state(conn.status);
  let session = $state(conn.session);
  let live = $state.raw(conn.live);
  conn.onChange = () => { status = conn.status; session = conn.session; live = conn.live; };
  const on = $derived(status === 'on');
  // with Live's script, ▶ and the tempo are Live's own; without it they go through Link
  const own = $derived(live?.now ?? null);
  const tempo = $derived(own ? own.bpm : session?.bpm);
  const playing = $derived(own ? own.playing : (session?.playing ?? false));
  const ask = (a: LiveAsk) => conn.send({ t: 'live', ...a });
  /** the beat of the bar that sounds now, -1 when nothing plays */
  let beat = $state(-1);

  onMount(() => {
    const ticking = setInterval(() => conn.tick(), 200);
    conn.tick();
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      beat = own ? own.beat : session?.playing && conn.clock.ready ? ((Math.floor(conn.clock.beatAt(performance.now())) % 4) + 4) % 4 : -1;
    };
    raf = requestAnimationFrame(frame);
    return () => { clearInterval(ticking); cancelAnimationFrame(raf); hands.releaseAll(); conn.close(); };
  });
  function seen() {
    if (document.visibilityState === 'hidden') hands.releaseAll();
    else { conn.wake(); keepAwake(); }
  }

  // ▶ and the tempo reach Live through Link: pressed without it, say so. The words lie over the page and move nothing under a finger.
  // Link takes a moment to find Live, so it counts as missing only once it has stayed so.
  let alone = false;
  let told = $state(false);
  let hush: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    if (!(on && session?.peers === 0)) { alone = false; told = false; return; }
    const t = setTimeout(() => (alone = true), 2500);
    return () => clearTimeout(t);
  });
  function transport(m: Msg) {
    conn.send(m);
    if (!alone) return;
    told = true;
    clearTimeout(hush);
    hush = setTimeout(() => (told = false), 4000);
  }

  let setup = $state(loadSetup());
  $effect(() => saveSetup($state.snapshot(setup)));

  function nudge(d: number) {
    if (tempo === undefined) return;
    const bpm = Math.min(999, Math.max(20, Math.round(tempo) + d));
    if (own) ask({ do: 'tempo', bpm });
    else transport({ t: 'tempo', bpm });
  }
  function toggle() {
    if (own) ask({ do: 'play', on: !own.playing });
    else transport({ t: session?.playing ? 'stop' : 'start' });
  }

  const TABS: { id: Tab; label: string }[] = [{ id: 'clips', label: 'Clips' }, { id: 'pads', label: 'Pads' }, { id: 'keys', label: 'Keys' }, { id: 'knobs', label: 'Knobs' }];

  // a phone on its side
  let width = $state(0);
  let height = $state(0);
  const wide = $derived(width > height * 1.3);

  const pads = DRUM_NOTES.map((n) => ({ id: `d${n}`, label: liveName(n), color: 'var(--track-0)' }));
  const octave = (o: number, top = false) => pianoKeys({ root: setup.root, scale: setup.scale }, o, top).map((k) => ({ ...k, label: liveName(k.note) }));
  const octaves = $derived(wide ? [[...octave(setup.octave), ...octave(setup.octave + 1, true)]] : [octave(setup.octave), octave(setup.octave + 1)]);

  function turn(i: number, v: number) {
    setup.knobs[i] = v;
    conn.send({ t: 'cc', ch: CHANNEL.control, n: KNOB_CC[i], v });
  }
  let sent = [-1, -1];
  function move(x: number, y: number, held: boolean) {
    // the last value stays when the finger lifts: a filter must not slam shut
    if (!held) return;
    const next = [midiValue(x), midiValue(y)];
    next.forEach((v, i) => { if (v !== sent[i]) conn.send({ t: 'cc', ch: CHANNEL.control, n: XY_CC[i], v }); });
    sent = next;
    setup.xy = { x, y };
  }
  /** one direction alone, so that Live can learn which is which */
  function teach(i: 0 | 1) {
    const v = setup.xy ? midiValue(i ? setup.xy.y : setup.xy.x) : 64;
    conn.send({ t: 'cc', ch: CHANNEL.control, n: XY_CC[i], v });
  }
</script>

<svelte:window onpointerup={keepAwake} ontouchend={keepAwake} onpagehide={() => hands.releaseAll()} onblur={() => hands.releaseAll()} />
<svelte:document onvisibilitychange={seen} />

<main class="pad-app" class:wide bind:clientWidth={width} bind:clientHeight={height}>
  <header>
    <p class="line" role="status"><i class="dot" class:on></i><span>{on ? tl('Connected') : status === 'refused' ? tl('Old link') : tl('Looking…')}</span></p>
    <div class="tempo">
      <button class="ic" aria-label={tl('Slower')} disabled={!on || tempo === undefined} onclick={() => nudge(-1)}>−</button>
      <span class="num bpm" aria-label={tl('Tempo')}>{tempo === undefined ? '–' : Math.round(tempo)}</span>
      <button class="ic" aria-label={tl('Faster')} disabled={!on || tempo === undefined} onclick={() => nudge(1)}>+</button>
    </div>
    <div class="beats" aria-hidden="true">{#each [0, 1, 2, 3] as b}<i class:now={beat === b}></i>{/each}</div>
    <button class="ic go" class:on={playing} disabled={!on} aria-label={playing ? tl('Stop') : tl('Play')}
      onclick={toggle}><Icon name={playing ? 'stop' : 'play'} size={20} /></button>
  </header>

  <div class="seg tabs" role="tablist" aria-label={tl('What to play')}>
    {#each TABS as t (t.id)}<button role="tab" class:sel={setup.tab === t.id} aria-selected={setup.tab === t.id} onclick={() => (setup.tab = t.id)}>{tl(t.label)}</button>{/each}
  </div>

  <div class="stage">
    {#if told}<p class="toast" role="status">{tl('For ▶ and tempo turn on Link in Live.')}</p>{/if}
    {#if setup.tab === 'clips'}
      <LiveClips {live} {ask} />
    {:else if setup.tab === 'pads'}
      <PadGrid {pads} cols={wide ? 8 : 4} label={tl('Drum pads')}
        onDown={(finger, i, vel) => hands.down(finger, CHANNEL.drums, DRUM_NOTES[i], vel)} onUp={(finger) => hands.up(finger)}
        onHit={(i) => hit(CHANNEL.drums, DRUM_NOTES[i])} />
    {:else if setup.tab === 'keys'}
      <div class="row">
        <select aria-label={tl('Key')} bind:value={setup.root}>
          {#each Array.from({ length: 12 }, (_, i) => i) as r}<option value={r}>{pitchClassName(r)}</option>{/each}
        </select>
        <select class="scale" aria-label={tl('Scale')} bind:value={setup.scale}>
          {#each Object.entries(SCALES) as [id, s] (id)}<option value={id}>{tl(s.label)}</option>{/each}
        </select>
        <button class="ic oct" aria-label={tl('Octave down')} disabled={setup.octave <= OCTAVES.min} onclick={() => setup.octave--}>−</button>
        <button class="ic oct" aria-label={tl('Octave up')} disabled={setup.octave >= OCTAVES.max} onclick={() => setup.octave++}>+</button>
      </div>
      <Keys {octaves} color="var(--track-4)" label={tl('Keyboard')}
        onDown={(finger, note, vel) => hands.down(finger, CHANNEL.keys, note, vel)} onUp={(finger) => hands.up(finger)}
        onHit={(note) => hit(CHANNEL.keys, note)} />
    {:else}
      <div class="desk">
        <div class="knobs" role="group" aria-label={tl('Knobs')}>
          {#each KNOB_CC as cc, i (cc)}
            <Knob label={String(i + 1)} value={setup.knobs[i]} min={0} max={127} step={1} onChange={(v) => turn(i, v)} />
          {/each}
        </div>
        <div class="xy">
          <XYPad fill at={setup.xy} hint={tl('Two controls at once')} onChange={move} />
          <div class="teach">
            <button onclick={() => teach(0)}>{tl('Send X')}</button>
            <button onclick={() => teach(1)}>{tl('Send Y')}</button>
          </div>
        </div>
        <div class="scenes" role="group" aria-label={tl('Scenes')}>
          {#each SCENE_NOTES as n, i (n)}
            <button aria-label={tl('Play scene {n}', { n: i + 1 })}
              onpointerdown={(e) => { e.preventDefault(); hands.down(`scene:${e.pointerId}`, CHANNEL.control, n, 1); }}
              onpointerup={(e) => hands.up(`scene:${e.pointerId}`)} onpointercancel={(e) => hands.up(`scene:${e.pointerId}`)}
              onpointerleave={(e) => hands.up(`scene:${e.pointerId}`)} oncontextmenu={(e) => e.preventDefault()}
              onclick={(e) => { if (e.detail === 0) hit(CHANNEL.control, n); }}><span class="num">{i + 1}</span></button>
          {/each}
        </div>
      </div>
    {/if}

    {#if !on}
      <div class="cover" role="alert">
        {#if status === 'refused'}
          <p class="big">{tl('This link is old')}</p>
          <p>{tl('Scan the code on the computer again.')}</p>
        {:else}
          <Sign name="radio" size={72} />
          <p class="big">{tl('Looking for the computer…')}</p>
          <p>{tl('Groove Link has to be running, and the phone on the same network as the computer.')}</p>
        {/if}
      </div>
    {/if}
  </div>
</main>

<style>
  .pad-app { height: 100%; display: flex; flex-direction: column; gap: 8px; padding: 8px; touch-action: manipulation; }
  header { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }
  .line { flex: 1 1 0; min-width: 0; margin: 0; display: flex; align-items: center; gap: 6px; font-size: var(--fs-label); color: var(--text-2); white-space: nowrap; }
  .line span { overflow: hidden; text-overflow: ellipsis; }
  .dot { flex: 0 0 auto; width: 10px; height: 10px; border-radius: 50%; box-shadow: inset 0 0 0 2px var(--text-3); }
  .dot.on { background: var(--on); box-shadow: none; }
  .tempo { display: flex; align-items: center; }
  .tempo button { background: transparent; font-size: var(--fs-value); }
  .bpm { min-width: 3ch; text-align: center; font-size: var(--fs-value); }
  .beats { display: flex; gap: 4px; }
  .beats i { width: 8px; height: 8px; border-radius: 2px; background: var(--surface-3); }
  .beats i.now { background: var(--now); }
  .go { flex: 0 0 52px; }
  .tabs { flex: 0 0 auto; }
  .stage { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
  .toast { position: absolute; z-index: 4; top: 0; left: 0; right: 0; width: fit-content; max-width: 100%; margin: 0 auto; padding: 8px 12px; border-radius: var(--r-panel); background: var(--on); color: var(--on-text); font-size: var(--fs-body); text-align: center; pointer-events: none; }
  .row { flex: 0 0 auto; display: flex; gap: 6px; }
  .row select { flex: 0 0 72px; min-width: 0; }
  .row .scale { flex: 1 1 auto; }
  .oct { flex: 0 0 44px; font-size: var(--fs-display); }

  .desk { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; --c: var(--track-2); }
  .knobs { flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 4px; }
  .xy { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
  .teach { flex: 0 0 auto; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .scenes { flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .scenes button { min-width: 0; min-height: 52px; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .scenes .num { font-size: var(--fs-value); }

  .cover { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; background: color-mix(in srgb, var(--surface-0) 92%, transparent); }
  .cover p { margin: 0; color: var(--text-2); }
  .cover .big { font-size: var(--fs-display); color: var(--text-1); }

  /* sideways: the head and the tabs share a row, the knobs, the XY pad and the scenes stand side by side */
  .wide { display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) minmax(0, 280px); }
  .wide .tabs { grid-area: 1 / 2; }
  .wide .stage { grid-area: 2 / 1 / 3 / 3; }
  .wide .desk { display: grid; grid-template: minmax(0, 1fr) / auto minmax(0, 1fr) 148px; }
  .wide .knobs { align-content: center; grid-template-columns: repeat(4, 76px); }
  .wide .scenes { grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(0, 1fr); }
</style>
