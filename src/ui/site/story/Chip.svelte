<script lang="ts">
  /** A small button in the story's drawing. Its width follows from the text: 8 px is room enough for any letter of this size. */
  interface Props { x: number; y: number; text: string; icon?: string; tone?: 'plain' | 'accent' | 'on' | 'sel' | 'rec'; /** `x` is the right edge */ end?: boolean }
  let { x, y, text, icon = '', tone = 'plain', end = false }: Props = $props();
  const label = $derived(icon ? `${icon} ${text}` : text);
  const w = $derived(label.length * 8 + 20);
</script>

<g transform="translate({end ? x - w : x} {y})" class="chip {tone}">
  <rect width={w} height="26" rx="6" />
  <text x={w / 2} y="18" text-anchor="middle">{label}</text>
</g>

<style>
  rect { fill: var(--surface-2); stroke: var(--divider); stroke-width: 1.5; }
  text { font: 600 13px var(--font); fill: var(--text-1); }
  .accent rect { stroke: var(--now); } .accent text { fill: var(--now); }
  .on rect { fill: var(--now); stroke: var(--now); } .on text { fill: var(--on-now); }
  .sel rect { fill: var(--on); stroke: var(--on); } .sel text { fill: var(--on-text); }
  .rec rect { stroke: var(--record); } .rec text { fill: var(--record); }
</style>
