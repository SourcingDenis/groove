<script lang="ts">
  import { clamp, doublePress, travel } from '../range';

  /** A round knob: drag up or down (or sideways) to turn it, double-tap to reset; arrow keys for the keyboard. */
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    /** where a double-tap puts it */
    reset?: number;
    /** the arc grows from here (0 for a pan or tune knob in the middle) */
    origin?: number;
    format?: (v: number) => string;
    color?: string;
    onChange: (v: number) => void;
  }
  let { label, value, min, max, step = 0.01, reset, origin = min, format, color = 'var(--accent)', onChange }: Props = $props();

  const SWEEP = 270;
  const R = 26;
  const C = 32;
  const norm = (v: number) => (Math.min(max, Math.max(min, v)) - min) / (max - min || 1);
  const angle = (f: number) => -135 + f * SWEEP;
  function point(deg: number) {
    const a = ((deg - 90) * Math.PI) / 180;
    return [C + R * Math.cos(a), C + R * Math.sin(a)];
  }
  function arc(from: number, to: number) {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    if (b - a < 0.5) return '';
    const [x0, y0] = point(a);
    const [x1, y1] = point(b);
    return `M${x0} ${y0}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  }
  const track = arc(angle(0), angle(1));
  const fill = $derived(arc(angle(norm(origin)), angle(norm(value))));

  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  let drag = $state<{ y: number; x: number; v: number } | null>(null);
  const isDouble = doublePress();
  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { y: e.clientY, x: e.clientX, v: value };
    if (isDouble(0, e.timeStamp, e.clientX, e.clientY) && reset !== undefined) { onChange(reset); drag = null; }
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    // 200 px of travel covers the whole range; with Shift it takes ten times as much
    const next = clamp(drag.v + travel(drag.y - e.clientY + (e.clientX - drag.x), 200, max - min, e.shiftKey), min, max);
    drag = { y: e.clientY, x: e.clientX, v: next };
    const v = snap(next);
    if (v !== value) onChange(v);
  }
  function up() { drag = null; }
  function key(e: KeyboardEvent) {
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    onChange(snap(value + dir * Math.max(step, (max - min) / 50)));
  }
  const text = $derived(format ? format(value) : String(Math.round(value * 100) / 100));
</script>

<div class="knob" style:--k={color}>
  <span class="lbl">{label}</span>
  <div
    class="dial"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value}
    aria-valuetext={text}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path class="t" d={track} />
      {#if fill}<path class="f" d={fill} />{/if}
    </svg>
    <span class="val">{text}</span>
  </div>
  <!-- the finger covers the dial: the value rides above it -->
  {#if drag}<span class="bubble" aria-hidden="true" style:left={`${drag.x}px`} style:top={`${Math.max(44, drag.y - 56)}px`}>{text}</span>{/if}
</div>

<style>
  .knob { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
  .lbl { font-size: var(--fs-label); color: var(--text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dial { position: relative; width: 72px; height: 72px; touch-action: none; cursor: ns-resize; border-radius: 50%; }
  .dial:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  svg { width: 100%; height: 100%; fill: none; stroke-linecap: round; }
  .t { stroke: var(--surface-3); stroke-width: 6; }
  .f { stroke: var(--k); stroke-width: 6; }
  .bubble { position: fixed; z-index: 30; transform: translate(-50%, -100%); padding: 4px 12px; border-radius: 999px; background: var(--on); color: var(--on-text); font-size: var(--fs-value); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
  .val { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums; pointer-events: none; }
</style>
