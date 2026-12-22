<script lang="ts">
  /** A small button in the story's drawing. The font is monospaced, so its width follows from the text. */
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
  text { font: 600 13px var(--mono); fill: var(--text-1); }
  .accent rect { stroke: var(--accent); } .accent text { fill: var(--accent); }
  .on rect { fill: var(--accent); stroke: var(--accent); } .on text { fill: var(--on-accent); }
  .sel rect { fill: var(--selected); stroke: var(--selected); } .sel text { fill: var(--on-selected); }
  .rec rect { stroke: var(--record); } .rec text { fill: var(--record); }
</style>
