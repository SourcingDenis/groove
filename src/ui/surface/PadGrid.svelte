<script lang="ts" module>
  export interface PadView { id: string; label: string; color: string; /** the note to come home to: stands out a little */ tonic?: boolean }
</script>

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { pressure } from '../touch.svelte';

  /**
   * Big pads, the lowest at the bottom left, as many fingers as there are. It tells which pad went down, how hard and when it came
   * up; what that plays is up to whoever uses it (an instrument of the project, or a note sent to Live).
   */
  interface Props {
    pads: PadView[];
    cols: number;
    label: string;
    /** the light a pad gives by itself, 0..1: read on every frame, so the kit glows as it plays */
    level?: (i: number) => number;
    onDown: (finger: string, i: number, vel: number) => void;
    onUp: (finger: string) => void;
    /** pressed with no pointer: a keyboard, a switch */
    onHit: (i: number) => void;
  }
  let { pads, cols, label, level, onDown, onUp, onHit }: Props = $props();

  const rows = $derived(Math.ceil(pads.length / cols));

  /** how hard each pad is held, 0 = not at all */
  let lit = $state<Record<string, number>>({});
  // by finger, not by pad: the pad may be gone (another octave or instrument) before the finger lifts
  const fingers = new Map<number, string>();
  function press(e: PointerEvent, i: number) {
    e.preventDefault();
    lift(e);
    const vel = pressure(e, e.currentTarget as Element);
    fingers.set(e.pointerId, pads[i].id);
    lit[pads[i].id] = vel;
    onDown(`ptr:${e.pointerId}`, i, vel);
  }
  function lift(e: PointerEvent) {
    const id = fingers.get(e.pointerId);
    if (id === undefined) return;
    fingers.delete(e.pointerId);
    if (![...fingers.values()].includes(id)) lit[id] = 0;
    onUp(`ptr:${e.pointerId}`);
  }
  onDestroy(() => { for (const f of fingers.keys()) onUp(`ptr:${f}`); });

  let el: HTMLDivElement | undefined = $state();
  onMount(() => {
    if (!level) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!document.hidden && el) pads.forEach((_, i) => (el!.children[i] as HTMLElement | undefined)?.style.setProperty('--l', level!(i).toFixed(2)));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} onblur={() => { for (const f of [...fingers.keys()]) lift(new PointerEvent('pointercancel', { pointerId: f })); }} />

<div class="pads" role="group" aria-label={label} bind:this={el} style:--n={cols} style:--rows={rows}>
  {#each pads as p, i (p.id)}
    <button
      class="pad"
      class:tonic={p.tonic}
      class:lit={lit[p.id] > 0}
      style:--c={p.color}
      style:--v={lit[p.id] || undefined}
      style:grid-area={`${rows - Math.floor(i / cols)} / ${(i % cols) + 1}`}
      onpointerdown={(e) => press(e, i)}
      oncontextmenu={(e) => e.preventDefault()}
      onclick={(e) => { if (e.detail === 0) onHit(i); }}
    ><span>{p.label}</span></button>
  {/each}
</div>

<style>
  .pads { flex: 1 1 0; min-height: 0; display: grid; grid-template: repeat(var(--rows), minmax(0, 1fr)) / repeat(var(--n), minmax(0, 1fr)); gap: 6px; touch-action: none; }
  .pad {
    min-width: 0; min-height: 0; padding: 8px; display: flex; align-items: flex-end; justify-content: flex-start; text-align: left; line-height: 1.1;
    touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    background: color-mix(in srgb, var(--c) calc(24% + var(--l, 0) * 46%), var(--surface-1)); color: var(--text-1); font-size: var(--fs-label);
  }
  .pad.tonic { background: color-mix(in srgb, var(--c) 46%, var(--surface-1)); }
  .pad span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  /* the harder, the brighter */
  .pad.lit { background: color-mix(in srgb, var(--c) calc(var(--v) * 100%), var(--surface-0)); color: var(--on-track); filter: none; }
</style>
