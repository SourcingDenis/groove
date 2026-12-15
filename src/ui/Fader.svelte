<script lang="ts">
  import { dbToFader, faderToDb, FADER_MAX, FADER_MIN, formatDb, snapDb } from '../mixer';

  interface Props {
    label: string;
    /** dB */
    value: number;
    /** meter level 0..1 */
    level?: number;
    color?: string;
    height?: number;
    onChange: (db: number) => void;
  }
  let { label, value, level = 0, color = 'var(--accent)', height = 200, onChange }: Props = $props();

  let track: HTMLDivElement;
  let dragging = false;

  function at(e: PointerEvent) {
    const r = track.getBoundingClientRect();
    onChange(snapDb(faderToDb(1 - (e.clientY - r.top) / r.height)));
  }
  function down(e: PointerEvent) {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    at(e);
  }
  function move(e: PointerEvent) { if (dragging) at(e); }
  function up() { dragging = false; }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.5 : e.key.startsWith('Page') ? 6 : 1;
    const dir = e.key === 'ArrowUp' || e.key === 'PageUp' ? 1 : e.key === 'ArrowDown' || e.key === 'PageDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    onChange(snapDb(Math.min(FADER_MAX, Math.max(FADER_MIN, value + dir * step))));
  }
  const pos = $derived(dbToFader(value));
  const zero = dbToFader(0);
</script>

<div class="fader" style:height={`${height}px`}>
  <div
    class="track"
    bind:this={track}
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-orientation="vertical"
    aria-valuemin={FADER_MIN}
    aria-valuemax={FADER_MAX}
    aria-valuenow={value}
    aria-valuetext={`${formatDb(value)} dB`}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <i class="zero" style:bottom={`${zero * 100}%`}></i>
    <i class="fill" style:height={`${pos * 100}%`} style:background={color}></i>
    <i class="cap" style:bottom={`calc(${pos * 100}% - 7px)`}></i>
  </div>
  <div class="meter" aria-hidden="true"><i style:height={`${level * 100}%`}></i></div>
</div>

<style>
  .fader { display: flex; gap: 4px; justify-content: center; }
  .track { position: relative; width: var(--ctl); height: 100%; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); touch-action: none; cursor: ns-resize; }
  .track:focus-visible { outline: 2px solid var(--accent); }
  .fill { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 0 0 max(0px, calc(var(--r-ctl) - 1px)) max(0px, calc(var(--r-ctl) - 1px)); opacity: .35; pointer-events: none; }
  .zero { position: absolute; left: 0; right: 0; height: 1px; background: var(--text-2); pointer-events: none; }
  .cap { position: absolute; left: 3px; right: 3px; height: 14px; background: var(--on); border-radius: 2px; pointer-events: none; box-shadow: 0 1px 2px rgba(0, 0, 0, .5); }
  .meter { position: relative; width: 8px; height: 100%; background: var(--surface-2); border-radius: 2px; overflow: hidden; }
  .meter i { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(to top, var(--meter-ok) 0%, var(--meter-ok) 62%, var(--meter-warn) 82%, var(--meter-clip) 100%); background-size: 100% 200px; background-position: bottom; }
</style>
