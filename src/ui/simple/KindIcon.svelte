<script lang="ts">
  import type { TrackKind } from '../../model';
  /** A glyph per instrument: every drum its own, waves for synths, a waveform for audio; 'beat' is the whole kit. */
  let { kind, preset = '', size = 24 }: { kind: TrackKind | 'beat'; /** tells a clap from a snare */ preset?: string; size?: number } = $props();
  const PATHS: Record<string, string> = {
    beat: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    kick: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    snare: 'M4 9c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9',
    hat: 'M3 11c5-2 13-2 18 0M3 14c5 2 13 2 18 0M12 5v4M12 16v4',
    open: 'M3 9c5-3 13-3 18 0M3 16c5 3 13 3 18 0M12 3v3M12 19v2',
    clap: 'M7 13V7.5a1.5 1.5 0 0 1 3 0V11M10 11V5.500a1.500 1.500 0 0 1 3 0V11M13 11V7a1.500 1.500 0 0 1 3 0v7a6 6 0 0 1-6 6c-3 0-4-2-6-6 1.500-1 2.500 0 3 1M19 4l1.500-1.500M20 8h2',
    tom: 'M5 7c0-1.400 3-2.500 7-2.500s7 1.100 7 2.500-3 2.500-7 2.500S5 8.400 5 7zM5 7v9c0 1.400 3 2.500 7 2.500s7-1.100 7-2.500V7M8 19l-1.500 2.500M16 19l1.500 2.500',
    cymbal: 'M3 9c6-4 12-4 18 0-6 2-12 2-18 0zM12 10v11M9 21h6',
    bass: 'M3 15c3-6 6 6 9 0s6 6 9 0',
    lead: 'M3 8c2-3 4 3 6 0s4 3 6 0 4 3 6 0M3 13c2-3 4 3 6 0s4 3 6 0 4 3 6 0M3 18c2-3 4 3 6 0s4 3 6 0 4 3 6 0',
    chord: 'M4 6h16v12H4zM8 6v7M12 6v7M16 6v7',
    bell: 'M12 4a6 6 0 0 0-6 6v4l-2 3h16l-2-3v-4a6 6 0 0 0-6-6zM10 20h4',
    sampler: 'M3 12h2M7 8v8M10 5v14M13 9v6M16 7v10M19 11v2',
  };
  const glyph = $derived(kind !== 'snare' && kind !== 'hat' ? kind
    : /^clap/.test(preset) ? 'clap' : /^(tom|conga)/.test(preset) ? 'tom' : /^open/.test(preset) ? 'open' : /^(ride|crash)/.test(preset) ? 'cymbal' : kind);
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={PATHS[glyph] ?? PATHS.lead} /></svg>

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
</style>
