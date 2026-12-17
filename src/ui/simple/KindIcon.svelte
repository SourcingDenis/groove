<script lang="ts">
  import type { Column } from '../../simple';
  /** A glyph per instrument: pads for the beat, waves for synths, a waveform for audio. */
  let { kind, size = 24 }: { kind: Column['kind']; size?: number } = $props();
  const PATHS: Record<string, string> = {
    beat: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    bass: 'M3 15c3-6 6 6 9 0s6 6 9 0',
    lead: 'M3 8c2-3 4 3 6 0s4 3 6 0 4 3 6 0M3 13c2-3 4 3 6 0s4 3 6 0 4 3 6 0M3 18c2-3 4 3 6 0s4 3 6 0 4 3 6 0',
    chord: 'M4 6h16v12H4zM8 6v7M12 6v7M16 6v7',
    bell: 'M12 4a6 6 0 0 0-6 6v4l-2 3h16l-2-3v-4a6 6 0 0 0-6-6zM10 20h4',
    sampler: 'M3 12h2M7 8v8M10 5v14M13 9v6M16 7v10M19 11v2',
  };
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={PATHS[kind] ?? PATHS.lead} /></svg>

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
</style>
