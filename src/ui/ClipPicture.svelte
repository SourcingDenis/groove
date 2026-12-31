<script lang="ts">
  import type { Thumb } from '../simple';

  /** The notes of a clip as a small picture: time across, pitch up. One path, so a full grid stays light. */
  let { notes, tall = false }: { notes: Thumb[]; /** one line of drum hits: strokes, not dots */ tall?: boolean } = $props();
  const H = $derived(tall ? 64 : 9);
  const d = $derived(notes.map((n) => `M${(n.x * 100).toFixed(2)} ${(n.y * (100 - H)).toFixed(1)}h${Math.max(1.2, n.w * 100 - 0.8).toFixed(2)}v${H}H${(n.x * 100).toFixed(2)}z`).join(''));
</script>

<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path {d} /></svg>

<style>
  svg { display: block; width: 100%; height: 100%; pointer-events: none; }
  path { fill: currentColor; }
</style>
