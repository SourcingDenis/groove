<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { DEFAULT_NOTES, isMelodic, type Step, type Track } from '../model';
  import { chordName, noteName } from '../notes';
  import Visualizer from './Visualizer.svelte';

  interface Props {
    projectName: string;
    pattern: number;
    patternName: string;
    bpm: number;
    song: boolean;
    track: Track;
    /** the track's steps in the shown scene */
    steps: Step[];
    /** steps the track plays before it loops */
    length: number;
    /** step playing now, -1 when stopped */
    pos: number;
    bins: () => Float32Array | null;
  }
  let p: Props = $props();

  // the step shown: the one playing, else the last lit one before it, else the first lit one
  const shown = $derived.by(() => {
    const on = (i: number) => p.steps[i]?.on;
    if (p.pos >= 0) {
      for (let i = p.pos; i >= 0; i--) if (on(i)) return i;
      return -1;
    }
    for (let i = 0; i < p.length; i++) if (on(i)) return i;
    return -1;
  });
  const readout = $derived.by(() => {
    if (!isMelodic(p.track.kind)) {
      const hits = p.steps.slice(0, p.length).filter((s) => s.on).length;
      return tl('{n} hits · {len} steps', { n: hits, len: p.length });
    }
    if (shown < 0) return '—';
    const st = p.steps[shown];
    const notes = (st.notes.length ? st.notes : DEFAULT_NOTES[p.track.kind] ?? []).slice().sort((a, b) => a - b);
    const chord = chordName(notes);
    return notes.map(noteName).join(' ') + (chord ? `  ${chord}` : '');
  });
  // 16 lights: the page of the clip the playhead is on
  const page = $derived(Math.floor(Math.max(0, p.pos) / 16) * 16);
  const lights = $derived(Array.from({ length: Math.min(16, Math.max(0, p.length - page)) }, (_, i) => page + i));
</script>

<section class="lcd" aria-label={tl('Display')}>
  <p class="info">
    {p.projectName} · {tl('pattern {n}', { n: p.pattern + 1 })} «{p.patternName}» · {p.song ? tl('song') : tl('session')} · {p.bpm}
  </p>
  <p class="name">{p.track.name}</p>
  <p class="notes" aria-live="off">{readout}</p>
  <div class="lights" aria-hidden="true">
    {#each lights as s}
      <i class:on={p.steps[s]?.on} class:now={s === p.pos} class:beat={s % 4 === 0}></i>
    {/each}
  </div>
  <div class="viz"><Visualizer bins={p.bins} height={72} /></div>
</section>

<style>
  .lcd { background: var(--canvas); border: 1px solid var(--divider); border-radius: var(--r-panel); padding: 12px 14px 10px; display: flex; flex-direction: column; gap: 6px; font-family: var(--mono); color: var(--text-1); }
  p { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .info { font-size: var(--fs-caption); color: var(--text-2); letter-spacing: .02em; }
  .name { font-family: var(--font); font-size: var(--fs-display); font-weight: 700; line-height: 1.1; }
  .notes { font-size: var(--fs-body); letter-spacing: .04em; }
  .lights { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; margin-top: 4px; }
  .lights i { height: 16px; border-radius: 3px; background: var(--surface-2); }
  .lights i.beat { background: var(--surface-3); }
  .lights i.on { background: color-mix(in srgb, var(--text-1) 45%, var(--surface-2)); }
  .lights i.now { background: var(--text-1); box-shadow: 0 0 10px 1px color-mix(in srgb, var(--text-1) 70%, transparent); }
  .viz :global(canvas) { border: 0; background: transparent; }
</style>
