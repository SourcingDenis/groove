<script lang="ts">
  import { tl } from '../i18n.svelte';
  /** Hold to apply, release to reset. x right = 1, y up = 1. */
  let { onChange }: { onChange: (x: number, y: number, active: boolean) => void } = $props();

  let el: HTMLDivElement;
  let pos = $state<{ x: number; y: number } | null>(null);

  function read(e: PointerEvent) {
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
    pos = { x, y };
    onChange(x, y, true);
  }
  function down(e: PointerEvent) {
    el.setPointerCapture(e.pointerId);
    read(e);
  }
  function move(e: PointerEvent) {
    if (pos) read(e);
  }
  function up() {
    if (!pos) return;
    pos = null;
    onChange(0, 0, false);
  }
</script>

<div
  bind:this={el}
  class="pad"
  class:on={pos}
  role="application"
  aria-label={tl('Effects XY pad')}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onlostpointercapture={up}
>
  {#if pos}
    <i class="h" style:top={`${(1 - pos.y) * 100}%`}></i>
    <i class="v" style:left={`${pos.x * 100}%`}></i>
    <b style:left={`${pos.x * 100}%`} style:top={`${(1 - pos.y) * 100}%`}></b>
  {:else}
    <span>{tl('Hold and drag')}</span>
  {/if}
</div>

<style>
  .pad { position: relative; width: 100%; aspect-ratio: 1.6; max-height: 320px; touch-action: none; background: var(--canvas); border-radius: var(--r-panel); overflow: hidden; display: grid; place-items: center; }
  .pad.on { box-shadow: inset 0 0 0 2px var(--c, var(--text-1)); }
  span { color: var(--text-2); font-size: var(--fs-body); pointer-events: none; }
  i { position: absolute; background: color-mix(in srgb, var(--c, var(--text-1)) 50%, transparent); pointer-events: none; }
  .h { left: 0; right: 0; height: 1px; }
  .v { top: 0; bottom: 0; width: 1px; }
  b { position: absolute; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%; background: var(--c, var(--text-1)); pointer-events: none; box-shadow: 0 0 24px color-mix(in srgb, var(--c, var(--text-1)) 60%, transparent); }
</style>
