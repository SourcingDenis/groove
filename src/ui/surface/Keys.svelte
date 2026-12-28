<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { PianoKey } from '../../live/pads';
  import { pressure } from '../touch.svelte';

  /** A keyboard, an octave to a row, the lowest at the bottom. A finger may slide from key to key. Notes outside the key are there, but dark. */
  interface Props {
    octaves: PianoKey[][];
    color: string;
    label: string;
    onDown: (finger: string, note: number, vel: number) => void;
    onUp: (finger: string) => void;
    onHit: (note: number) => void;
  }
  let { octaves, color, label, onDown, onUp, onHit }: Props = $props();

  let lit = $state<Record<number, number>>({});
  const fingers = new Map<number, number>();

  const keyAt = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]') ?? null;
  function press(e: PointerEvent, key: HTMLElement) {
    const note = Number(key.dataset.note);
    if (fingers.get(e.pointerId) === note) return;
    lift(e);
    // on a keyboard the near edge has the longer lever
    const vel = pressure(e, key, false);
    fingers.set(e.pointerId, note);
    lit[note] = vel;
    onDown(`ptr:${e.pointerId}`, note, vel);
  }
  function down(e: PointerEvent) {
    const key = keyAt(e);
    if (!key) return;
    e.preventDefault();
    press(e, key);
  }
  function move(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return;
    const key = keyAt(e);
    if (key) press(e, key);
  }
  function lift(e: PointerEvent) {
    const note = fingers.get(e.pointerId);
    if (note === undefined) return;
    fingers.delete(e.pointerId);
    if (![...fingers.values()].includes(note)) lit[note] = 0;
    onUp(`ptr:${e.pointerId}`);
  }
  onDestroy(() => { for (const f of fingers.keys()) onUp(`ptr:${f}`); });

  /** where a black key stands: over the line between two white ones, as a share of the row */
  const place = (row: PianoKey[], i: number) => (row.slice(0, i).filter((k) => !k.black).length / row.filter((k) => !k.black).length) * 100;
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} onblur={() => { for (const f of [...fingers.keys()]) lift(new PointerEvent('pointercancel', { pointerId: f })); }} />

<div class="keys" role="group" aria-label={label} style:--c={color}>
  {#each [...octaves].reverse() as row}
    <!-- the row listens for all its keys, so that a finger can slide -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="row" style:--whites={row.filter((k) => !k.black).length} onpointerdown={down} onpointermove={move} oncontextmenu={(e) => e.preventDefault()}>
      {#each row as k, i (k.note)}
        <button class={k.black ? 'black' : 'white'} class:out={!k.fits} class:tonic={k.tonic} class:lit={lit[k.note] > 0} data-note={k.note}
          style:left={k.black ? `${place(row, i)}%` : undefined} style:--v={lit[k.note] || undefined}
          aria-label={k.label} onclick={(e) => { if (e.detail === 0) onHit(k.note); }}><span aria-hidden="true">{k.black ? '' : k.label}</span></button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .keys { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; touch-action: none; }
  .row { position: relative; flex: 1 1 0; min-height: 0; display: flex; gap: 3px; touch-action: none; }
  button { min-width: 0; min-height: 0; padding: 0 0 8px; display: flex; align-items: flex-end; justify-content: center; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; font-size: var(--fs-caption); }
  .white { flex: 1 1 0; background: color-mix(in srgb, var(--c) 30%, var(--surface-2)); color: var(--text-1); }
  .white.tonic { background: color-mix(in srgb, var(--c) 52%, var(--surface-2)); }
  .white.out { background: var(--surface-1); color: var(--text-2); }
  .black { position: absolute; top: 0; z-index: 1; width: min(44px, 80% / var(--whites)); transform: translateX(-50%); height: 58%; border-radius: 0 0 8px 8px; background: color-mix(in srgb, var(--c) 34%, var(--key-black)); box-shadow: 0 0 0 3px var(--surface-0); }
  .black.tonic { background: color-mix(in srgb, var(--c) 62%, var(--key-black)); }
  .black.out { background: var(--key-black); }
  .white.lit, .black.lit { background: color-mix(in srgb, var(--c) calc(var(--v) * 100%), var(--surface-0)); color: var(--on-track); filter: none; }
</style>
