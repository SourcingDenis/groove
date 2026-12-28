<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { clamp, doublePress, travel } from './range';
  import { formatParam, fromSlider, toSlider, type ParamDef } from '../devices';

  /** A two-parameter pad that stays where you leave it: x = frequency (left low, right high), y = amount (up = more). */
  interface Props {
    x: ParamDef;
    y: ParamDef;
    xv: number;
    yv: number;
    onChange: (xv: number, yv: number) => void;
  }
  let { x, y, xv, yv, onChange }: Props = $props();

  let el: HTMLDivElement;
  let drag = $state(false);
  const px = $derived(toSlider(x, xv));
  const py = $derived(toSlider(y, yv));

  const isDouble = doublePress();
  let last = { x: 0, y: 0, sx: 0, sy: 0 };
  function down(e: PointerEvent) {
    el.setPointerCapture(e.pointerId);
    if (isDouble(0, e.timeStamp, e.clientX, e.clientY)) { drag = false; onChange(x.def, y.def); return; }
    drag = true;
    const r = el.getBoundingClientRect();
    // with Shift it goes on from where the point is
    last = { x: e.clientX, y: e.clientY, sx: e.shiftKey ? px : clamp((e.clientX - r.left) / r.width, 0, 1), sy: e.shiftKey ? py : clamp(1 - (e.clientY - r.top) / r.height, 0, 1) };
    if (!e.shiftKey) onChange(fromSlider(x, last.sx), fromSlider(y, last.sy));
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const r = el.getBoundingClientRect();
    last = {
      x: e.clientX, y: e.clientY,
      sx: clamp(last.sx + travel(e.clientX - last.x, r.width, 1, e.shiftKey), 0, 1),
      sy: clamp(last.sy + travel(last.y - e.clientY, r.height, 1, e.shiftKey), 0, 1),
    };
    onChange(fromSlider(x, last.sx), fromSlider(y, last.sy));
  }
  function up() { drag = false; }
  function key(e: KeyboardEvent) {
    const d = e.shiftKey ? 0.1 : 0.02;
    const dx = e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0;
    const dy = e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    onChange(fromSlider(x, Math.min(1, Math.max(0, px + dx))), fromSlider(y, Math.min(1, Math.max(0, py + dy))));
  }
</script>

<div
  bind:this={el}
  class="pad"
  class:on={drag}
  role="slider"
  tabindex="0"
  aria-label={`${tl(x.label)} × ${tl(y.label)}`}
  aria-valuetext={`${formatParam(x, xv)}, ${formatParam(y, yv)}`}
  aria-valuenow={Math.round(px * 100)}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={key}
>
  <i class="h" style:top={`${(1 - py) * 100}%`}></i>
  <i class="v" style:left={`${px * 100}%`}></i>
  <b style:left={`${px * 100}%`} style:top={`${(1 - py) * 100}%`}></b>
  <small class="lo">{tl(x.label)} →</small>
  <small class="hi">{tl(y.label)} ↑</small>
  <output>{formatParam(x, xv)} · {formatParam(y, yv)}</output>
</div>

<style>
  .pad { position: relative; width: 100%; aspect-ratio: 2.4; min-height: 96px; touch-action: none; background: var(--canvas); border-radius: var(--r-ctl); overflow: hidden; cursor: crosshair; }
  .pad.on, .pad:focus-visible { box-shadow: inset 0 0 0 2px var(--c, var(--text-1)); }
  i { position: absolute; background: color-mix(in srgb, var(--c, var(--text-1)) 45%, transparent); pointer-events: none; }
  .h { left: 0; right: 0; height: 1px; }
  .v { top: 0; bottom: 0; width: 1px; }
  b { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; background: var(--c, var(--text-1)); pointer-events: none; box-shadow: 0 0 16px color-mix(in srgb, var(--c, var(--text-1)) 60%, transparent); }
  small { position: absolute; font-size: var(--fs-label); color: var(--text-2); pointer-events: none; }
  .lo { left: 6px; bottom: 4px; }
  .hi { left: 6px; top: 4px; }
  output { position: absolute; right: 6px; bottom: 4px; font-size: var(--fs-label); color: var(--text-2); font-variant-numeric: tabular-nums; pointer-events: none; }
</style>
