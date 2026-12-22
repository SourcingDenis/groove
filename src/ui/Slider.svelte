<script lang="ts">
  import { tl } from '../i18n.svelte';

  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    /** where a double click puts it */
    reset?: number;
    format?: (v: number) => string;
    onChange: (v: number) => void;
  }
  let { label, value, min, max, step = 0.01, reset, format = (v) => String(Math.round(v * 100) / 100), onChange }: Props = $props();
</script>

<label>
  <span class="name">{label}</span>
  <input type="range" {min} {max} {step} {value} data-reset={reset} title={reset === undefined ? undefined : tl('Double-click: back to default. Shift: fine.')} oninput={(e) => onChange(+e.currentTarget.value)} />
  <output>{format(value)}</output>
</label>

<style>
  label { display: grid; grid-template-columns: 6.5em 1fr minmax(3.6em, max-content); align-items: center; gap: 8px; min-height: var(--ctl); }
  .name { font-size: var(--fs-body); color: var(--text-2); }
  @media (max-width: 599px) {
    label { grid-template-columns: 1fr auto; grid-template-areas: 'name val' 'range range'; row-gap: 0; min-height: 0; padding: 2px 0; }
    .name { grid-area: name; }
    output { grid-area: val; min-width: 0; }
    input { grid-area: range; }
  }
  output { font-size: var(--fs-body); text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  input { width: 100%; height: var(--ctl); margin: 0; accent-color: var(--accent); touch-action: pan-y; }
</style>
