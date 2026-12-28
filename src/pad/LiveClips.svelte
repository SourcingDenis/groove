<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<script lang="ts" module>
  /** where the grid was scrolled to: kept while another tab is open */
  const at = { x: 0, y: 0 };
</script>

<script lang="ts">
  import { tl } from '../i18n.svelte';
  import Icon from '../ui/Icon.svelte';
  import Knob from '../ui/simple/Knob.svelte';
  import ClipGrid from '../ui/surface/ClipGrid.svelte';
  import { clipKey, hex, ink, type LiveAsk, type LiveView } from './liveset';

  /** Live's clips on the phone: the grid, and for one track a sheet with its mixer and the knobs of its device. */
  let { live, ask }: { live: LiveView | null; ask: (a: LiveAsk) => void } = $props();

  const set = $derived(live?.set ?? null);
  // what plays counts only for the set it was said of
  const now = $derived(set && live?.now?.g === set.g ? live.now : null);
  const row = (c: number) => now?.tracks[c];
  const clip = (c: number, s: number) => set?.clips.get(clipKey(c, s));
  const soloed = $derived(!!now?.tracks.some((t) => t.solo));
  const cols = $derived(
    set?.tracks.map((t, c) => ({ id: `${set.g}:${c}`, name: t.name, color: hex(t.color), dim: !!row(c)?.mute || (soloed && !row(c)?.solo) })) ?? [],
  );

  // --- one track ---

  let chosen = $state<{ g: number; c: number } | null>(null);
  const open = $derived(chosen && set && chosen.g === set.g && set.tracks[chosen.c] ? chosen.c : null);
  // the sheet lies over the bottom of the grid, which then scrolls further; sideways it stands beside the grid instead
  let tall = $state(0);
  let across = $state(0);
  let room = $state(0);
  function choose(c: number) {
    if (!set) return;
    chosen = { g: set.g, c };
    ask({ do: 'select', g: set.g, track: c });
  }
  const mix = (change: { mute?: boolean; solo?: boolean; arm?: boolean; volume?: number }) => {
    if (set && open !== null) ask({ do: 'mix', g: set.g, track: open, ...change });
  };

  // what a finger is turning shows where the finger is, not where Live last said it was
  let held = $state<Record<string, number>>({});
  const timers: Record<string, ReturnType<typeof setTimeout>> = {};
  function hold(key: string, v: number) {
    held[key] = v;
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => delete held[key], 600);
  }
  function volume(v: number) {
    hold(`v${open}`, v);
    mix({ volume: v });
  }
  function turn(i: number, v: number) {
    const d = now?.device?.d;
    if (d === undefined) return;
    hold(`k${d}:${i}`, v);
    ask({ do: 'param', d, i, v: v / 127 });
  }
</script>

{#if !live}
  <div class="empty">
    <p class="big">{tl('Live’s clips appear here')}</p>
    <ol>
      <li>{tl('On the computer, on Groove Link’s page, press “Install in Live”.')}</li>
      <li>{tl('Restart Live, then in Settings → Link, Tempo & MIDI choose Groove as a Control Surface.')}</li>
    </ol>
  </div>
{:else if !set || !now}
  <div class="empty" role="status"><p>{tl('Reading the set…')}</p></div>
{:else}
  <div class="clips">
    {#if set.more[0] || set.more[1]}
      <p class="hint">{tl('The first {t} tracks and {s} scenes of the set are here.', { t: set.tracks.length, s: set.scenes.length })}</p>
    {/if}
    <div class="body" bind:clientWidth={room}>
      <ClipGrid
        {cols}
        rows={set.scenes.length}
        {at}
        foot={open !== null && across >= room ? tall : 0}
        playing={now.tracks.some((t) => t.playing >= 0)}
        stopping={now.tracks.some((t) => t.fired === -2)}
        headLabel={(c) => tl('Track: {name}', { name: set.tracks[c].name })}
        cellLabel={(c, s) => [tl('{name}, scene {n}', { name: set.tracks[c].name, n: s + 1 }), clip(c, s)?.name].filter(Boolean).join(' · ')}
        scene={(s) => ({
          label: [tl('Play scene {n}', { n: s + 1 }), set.scenes[s].name].filter(Boolean).join(' · '),
          used: set.tracks.some((_, c) => clip(c, s)),
          live: now.tracks.some((t) => t.playing === s),
          queued: now.tracks.some((t) => t.fired === s),
          current: false,
        })}
        has={(c, s) => !!clip(c, s)}
        live={(c, s) => row(c)?.playing === s}
        queued={(c, s) => row(c)?.fired === s}
        progress={() => 0}
        title={(c, s) => clip(c, s)?.name ?? ''}
        tint={(c, s) => { const k = clip(c, s); return k ? hex(k.color) : undefined; }}
        ink={(c, s) => { const k = clip(c, s); return k ? ink(k.color) : undefined; }}
        stops={(c) => (row(c)?.fired === -2 ? 'pending' : (row(c)?.playing ?? -1) >= 0 ? 'playing' : undefined)}
        stopLabel={(c) => tl('Stop {name}', { name: set.tracks[c].name })}
        onStop={(c) => ask({ do: 'stop', g: set.g, track: c })}
        chosen={() => false}
        onTap={(c, s) => ask({ do: 'fire', g: set.g, track: c, scene: s })}
        onHold={(c) => choose(c)}
        onHead={(c) => choose(c)}
        onScene={(s) => ask({ do: 'scene', g: set.g, scene: s })}
        onStopAll={() => ask({ do: 'stopall' })}
      >
        {#snippet head(c)}
          <span class="chip" class:armed={row(c)?.arm} style:color={ink(set.tracks[c].color)}>{row(c)?.mute ? 'M' : row(c)?.solo ? 'S' : ''}</span>
        {/snippet}
      </ClipGrid>

      {#if open !== null && row(open)}
        {@const track = set.tracks[open]}
        {@const r = now.tracks[open]}
        <section class="sheet card" aria-label={track.name} bind:offsetHeight={tall} bind:offsetWidth={across} style:--c={hex(track.color)}>
          <header>
            <i class="swatch"></i><b>{track.name}</b>
            <button class="ic" aria-label={tl('Close')} onclick={() => (chosen = null)}><Icon name="close" /></button>
          </header>
          <div class="mixer">
            <button class:on={r.mute} aria-pressed={r.mute} aria-label={tl('Mute {name}', { name: track.name })} onclick={() => mix({ mute: !r.mute })}>M</button>
            <button class:on={r.solo} aria-pressed={r.solo} aria-label={tl('Solo {name}', { name: track.name })} onclick={() => mix({ solo: !r.solo })}>S</button>
            {#if track.armable}
              <button class="rec" class:on={r.arm} aria-pressed={r.arm} aria-label={tl('Arm for recording')} onclick={() => mix({ arm: !r.arm })}><Icon name="record" /></button>
            {/if}
            <button aria-label={tl('Stop {name}', { name: track.name })} onclick={() => ask({ do: 'stop', g: set.g, track: open! })}><Icon name="stop" /></button>
          </div>
          <label class="volume">
            <span>{tl('Volume')}</span>
            <input type="range" min="0" max="1" step="0.005" value={held[`v${open}`] ?? r.volume} oninput={(e) => volume(e.currentTarget.valueAsNumber)} />
            <span class="num db">{now.sel === open ? now.volumeText : ''}</span>
          </label>
          {#if now.sel !== open}
            <!-- another track was chosen in Live since: its knobs are not this one's -->
            <button onclick={() => choose(open!)}>{tl('Show its knobs')}</button>
          {:else if now.device}
            <p class="device">{now.device.name}</p>
            <div class="knobs">
              {#each now.device.knobs as k, i (i)}
                <Knob label={k.name} value={held[`k${now.device.d}:${i}`] ?? Math.round(k.v * 127)} min={0} max={127} step={1} format={() => k.text} color="var(--c)" onChange={(v) => turn(i, v)} />
              {/each}
            </div>
          {:else}
            <p class="hint">{tl('No device on this track')}</p>
          {/if}
        </section>
      {/if}
    </div>
  </div>
{/if}

<style>
  .empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; color: var(--text-2); }
  .empty p { margin: 0; }
  .empty .big { font-size: var(--fs-display); color: var(--text-1); }
  .empty ol { margin: 0; padding-left: 20px; text-align: left; display: flex; flex-direction: column; gap: 8px; line-height: 1.45; }

  /* the grid takes the width of the page inside its edges, and has no side bar beside it */
  .clips { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; --w: calc(100vw - 16px); --side: 0px; }
  .body { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
  .hint { flex: 0 0 auto; margin: 0; text-align: center; }
  .chip { display: grid; place-items: center; width: 22px; height: 18px; border-radius: 5px; background: var(--c); font-size: var(--fs-caption); font-weight: 700; line-height: 1; }
  .chip.armed { box-shadow: 0 0 0 2px var(--surface-0), 0 0 0 4px var(--record); }

  .sheet { position: absolute; z-index: 6; left: 0; right: 0; bottom: 0; max-height: 100%; overflow: auto; gap: 10px; box-shadow: 0 -8px 24px rgb(0 0 0 / .45); }
  .sheet header { display: flex; align-items: center; gap: 8px; }
  .sheet header b { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .swatch { flex: 0 0 auto; width: 14px; height: 14px; border-radius: 4px; background: var(--c); }
  .mixer { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
  .volume { display: flex; align-items: center; gap: 8px; font-size: var(--fs-label); color: var(--text-2); }
  .volume input { flex: 1 1 0; min-width: 0; }
  .db { min-width: 8ch; text-align: right; font-size: var(--fs-caption); }
  .device { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .knobs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 4px; }

  /* sideways: the sheet stands at the right of the grid */
  @media (orientation: landscape) and (max-height: 500px) {
    .body { flex-direction: row; gap: 8px; }
    .sheet { position: static; flex: 0 0 336px; min-height: 0; box-shadow: none; }
  }
</style>
