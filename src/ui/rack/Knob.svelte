<script lang="ts">
  import { clamp, doublePress, travel } from '../range';
  import { faderToDb, dbToFader } from '../../mixer';
  import { tl } from '../../i18n.svelte';

  interface Props {
    label: string;
    /** what a screen reader says when the short label is not enough */
    name?: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    reset: number;
    /** a volume in dB: turns the way a fader moves */
    db?: boolean;
    format: (v: number) => string;
    onGrab?: () => void;
    onChange: (v: number) => void;
  }
  let { label, name = label, value, min, max, step = 0.01, reset, db = false, format, onGrab, onChange }: Props = $props();

  /** px of travel from one end to the other */
  const THROW = 160;
  const toTurn = (v: number) => (db ? dbToFader(v) : (v - min) / (max - min));
  const fromTurn = (f: number) => clamp(Math.round((db ? faderToDb(f) : min + f * (max - min)) / step) * step, min, max);
  const turn = $derived(clamp(toTurn(value), 0, 1));

  // up and right turn it up; the knob goes on from where it was, Shift is fine, a double click resets
  let drag: { x: number; y: number; f: number } | null = null;
  const twice = doublePress();
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    onGrab?.();
    if (twice(el, e.timeStamp, e.clientX, e.clientY)) { onChange(reset); return; }
    drag = { x: e.clientX, y: e.clientY, f: turn };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    drag.f = clamp(drag.f + travel(e.clientX - drag.x + drag.y - e.clientY, THROW, 1, e.shiftKey), 0, 1);
    drag.x = e.clientX;
    drag.y = e.clientY;
    const v = fromTurn(drag.f);
    if (v !== value) onChange(v);
  }
  const up = () => (drag = null);
  function key(e: KeyboardEvent) {
    const by = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
    const to = by !== undefined ? fromTurn(clamp(turn + by, 0, 1)) : e.key === 'Home' ? min : e.key === 'End' ? max : null;
    if (to === null) return;
    e.preventDefault();
    onGrab?.();
    onChange(to);
  }
</script>

<div class="knob">
  <div class="cap" role="slider" tabindex="0" aria-label={name} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={format(value)}
    title={`${name}: ${format(value)}. ${tl('Double-click: back to default. Shift: fine.')}`}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <path class="scale" pathLength="100" d="M8.1 27.9A14 14 0 1 1 27.9 27.9" />
      <path class="arc" pathLength="100" stroke-dasharray={`${turn * 100} 200`} d="M8.1 27.9A14 14 0 1 1 27.9 27.9" />
      <circle cx="18" cy="18" r="10" />
      <path class="hand" d="M18 16V9.5" transform={`rotate(${-135 + turn * 270} 18 18)`} />
    </svg>
  </div>
  <span class="lbl" aria-hidden="true">{label}</span>
</div>

<style>
  .knob { display: flex; flex-direction: column; align-items: center; gap: 1px; width: var(--knob, 48px); }
  .cap { width: 36px; height: 36px; border-radius: 50%; cursor: ns-resize; touch-action: none; }
  svg { display: block; width: 100%; height: 100%; }
  path { fill: none; stroke-width: 2.5; stroke-linecap: round; }
  .scale { stroke: var(--surface-0); }
  .arc { stroke: var(--c, var(--on)); }
  circle { fill: var(--surface-3); stroke: var(--divider); }
  .hand { stroke: var(--text-1); }
  .lbl { max-width: 100%; font-size: var(--fs-caption); line-height: 1.2; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
