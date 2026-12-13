<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { chordsFromSteps, generate, generateScene, newSeed, STYLES, stepsOn, type GenKind } from '../lab/generate';
  import { RANGE } from '../lab/phrase';
  import { pitchClassName, SCALES } from '../notes';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';

  interface Props {
    project: Project;
    store: Store;
    selected: number;
  }
  let { project, store, selected }: Props = $props();

  const track = $derived(project.tracks[selected]);
  const firstOf = (kinds: string[]) => project.tracks.findIndex((t) => kinds.includes(t.kind));

  /** Chords, bass and melody in one go, written to their own tracks in one undo step. */
  function runScene(roll: boolean) {
    if (roll) seed = newSeed();
    const pt = project.patterns[project.current];
    const kickTrack = project.tracks.findIndex((t) => t.kind === 'kick');
    const r = generateScene(
      {
        key: $state.snapshot(project.key),
        bars,
        density,
        seed,
        kickSteps: kickTrack >= 0 && pt.has[kickTrack] ? stepsOn(pt.steps[kickTrack]) : undefined,
      },
      { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord },
    );
    const writes = [
      { track: firstOf(['chord']), hits: r.chords },
      { track: firstOf(['bass']), hits: r.bass },
      { track: firstOf(['lead']), hits: r.melody },
    ].filter((w) => w.track >= 0);
    if (!writes.length) { note = tl('This project has no bass, lead or chord track.'); return; }
    store.setPhrase(project.current, bars, writes);
    note = tl('Scene written: {n} tracks · {bars} · seed {seed}', { n: writes.length, bars: bars === 1 ? tl('1 bar') : tl('{n} bars', { n: bars }), seed });
  }
  const kind = $derived<GenKind>(track.kind === 'bass' ? 'bass' : track.kind === 'chord' ? 'chords' : 'melody');
  const styles = $derived(STYLES[kind]);

  let styleOf = $state<Record<GenKind, string>>({ bass: 'root', melody: 'stepwise', chords: 'whole' });
  let bars = $state(2);
  let density = $state(0.6);
  let seed = $state(newSeed());
  let note = $state('');

  const style = $derived(styleOf[kind]);

  function run(roll: boolean) {
    if (roll) seed = newSeed();
    const pt = project.patterns[project.current];
    const chordTrack = project.tracks.findIndex((t) => t.kind === 'chord');
    const kickTrack = project.tracks.findIndex((t) => t.kind === 'kick');
    // bass and melody follow the clip's chords and kick, when it has them
    const chords = kind !== 'chords' && chordTrack >= 0 && pt.has[chordTrack] ? chordsFromSteps(pt.steps[chordTrack], bars) : undefined;
    const kickSteps = kind === 'bass' && kickTrack >= 0 && pt.has[kickTrack] ? stepsOn(pt.steps[kickTrack]) : undefined;
    const range = RANGE[track.kind];
    const hits = generate(kind, {
      key: $state.snapshot(project.key),
      bars,
      style,
      density,
      seed,
      range,
      kickSteps,
      chords: chords?.some((c) => c.length) ? chords : undefined,
      expressive: track.kind === 'bass' || track.kind === 'lead',
    });
    store.setPhrase(project.current, bars, [{ track: selected, hits }]);
    const k = project.key.scale === 'chromatic' ? { root: project.key.root, scale: 'minor' } : project.key;
    const scale = k.scale === 'chromatic' ? '' : SCALES[k.scale as keyof typeof SCALES].label;
    note = tl('{key} · {bars} · {n} notes · seed {seed}', {
      key: `${pitchClassName(k.root)} ${tl(scale)}`,
      bars: bars === 1 ? tl('1 bar') : tl('{n} bars', { n: bars }),
      n: hits.length,
      seed,
    });
  }
</script>

<div class="gen">
  <p class="hint">{tl('Writes a new line into this clip in the project key. Undo brings back what was there.')}</p>

  <div class="seg" role="group" aria-label={tl('Style')}>
    {#each styles as s (s.id)}
      <button class:sel={style === s.id} aria-pressed={style === s.id} onclick={() => (styleOf[kind] = s.id)}>{tl(s.label)}</button>
    {/each}
  </div>
  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each [1, 2, 4] as n}
      <button class:sel={bars === n} aria-pressed={bars === n} onclick={() => (bars = n)}>{n === 1 ? tl('1 bar') : tl('{n} bars', { n })}</button>
    {/each}
  </div>
  <Slider label={tl('Density')} value={density} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => (density = v)} />

  <div class="seg">
    <button class="go" onclick={() => run(false)}>{tl('Generate')}</button>
    <button onclick={() => run(true)}>{tl('🎲 Roll again')}</button>
  </div>
  <div class="seg">
    <button class="go" onclick={() => runScene(false)}>{tl('Generate all: bass + melody + chords')}</button>
    <button onclick={() => runScene(true)}>{tl('🎲 Roll all')}</button>
  </div>
  <p class="hint">{tl('Everything fits together: one progression, the bass plays its roots, the melody lands on its notes. Styles are picked by the seed.')}</p>
  <label class="seed">{tl('Seed')}
    <input type="number" min="0" max="999999" value={seed} aria-label={tl('Seed')} onchange={(e) => (seed = Math.max(0, Math.floor(+e.currentTarget.value || 0)))} />
  </label>
  {#if note}<p class="note" role="status">{note}</p>{/if}
</div>

<style>
  .gen { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
  .hint, .note { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .note { color: var(--on); }
  .seg { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg button { flex: 1; min-width: 0; min-height: var(--ctl); }
  .seg .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .go { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .seed { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); }
  .seed input { width: 110px; min-height: var(--ctl); font: inherit; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; }
</style>
