<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { chordsFromSteps, generate, generateScene, newSeed, STYLES, stepsOn, type GenHit, type GenKind } from '../lab/generate';
  import { RANGE } from '../lab/phrase';
  import { pitchClassName, SCALES } from '../notes';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import Slider from './Slider.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    selected: number;
  }
  let { project, store, engine, selected }: Props = $props();

  interface Cand {
    id: number;
    scene: boolean;
    bars: number;
    seed: number;
    /** what each kind would write, and where */
    byKind: Partial<Record<GenKind, { track: number; hits: GenHit[] }>>;
    note: string;
  }

  const track = $derived(project.tracks[selected]);
  const kind = $derived<GenKind>(track.kind === 'bass' ? 'bass' : track.kind === 'chord' ? 'chords' : 'melody');
  const styles = $derived(STYLES[kind]);
  const firstOf = (kinds: string[]) => project.tracks.findIndex((t) => kinds.includes(t.kind));

  let styleOf = $state<Record<GenKind, string>>({ bass: 'root', melody: 'stepwise', chords: 'whole' });
  let bars = $state(2);
  let density = $state(0.6);
  let seed = $state(newSeed());
  let note = $state('');
  let cand = $state<Cand | null>(null);
  let history = $state<Cand[]>([]);
  let previewing = $state(false);
  let locked = $state<Record<GenKind, boolean>>({ chords: false, bass: false, melody: false });
  let counter = 0;

  const style = $derived(styleOf[kind]);
  const writes = $derived(cand ? (Object.values(cand.byKind) as { track: number; hits: GenHit[] }[]) : []);
  const KINDS: { id: GenKind; label: string }[] = [
    { id: 'chords', label: 'Chords' },
    { id: 'bass', label: 'Bass' },
    { id: 'melody', label: 'Melody' },
  ];

  const barsText = (n: number) => (n === 1 ? tl('1 bar') : tl('{n} bars', { n }));

  function keyText() {
    const k = project.key.scale === 'chromatic' ? { root: project.key.root, scale: 'minor' } : project.key;
    return `${pitchClassName(k.root)} ${tl(SCALES[k.scale as keyof typeof SCALES].label)}`;
  }

  /** Builds a candidate from the clip's kick and chords and starts hearing it; nothing is written yet. */
  function make(scene: boolean, roll: boolean) {
    if (roll) seed = newSeed();
    const pt = project.patterns[project.current];
    const kickTrack = project.tracks.findIndex((t) => t.kind === 'kick');
    const kickSteps = kickTrack >= 0 && pt.has[kickTrack] ? stepsOn(pt.steps[kickTrack]) : undefined;
    const key = $state.snapshot(project.key);
    let c: Cand;
    if (scene) {
      const tracks = { chords: firstOf(['chord']), bass: firstOf(['bass']), melody: firstOf(['lead']) };
      // a locked kind keeps the hits of the candidate on screen
      const keep: Partial<Record<GenKind, GenHit[]>> = {};
      for (const k of KINDS) if (locked[k.id] && cand?.scene && cand.byKind[k.id]) keep[k.id] = cand.byKind[k.id]!.hits;
      const r = generateScene({ key, bars, density, seed, kickSteps }, { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord }, keep);
      const byKind: Cand['byKind'] = {};
      if (tracks.chords >= 0) byKind.chords = { track: tracks.chords, hits: r.chords };
      if (tracks.bass >= 0) byKind.bass = { track: tracks.bass, hits: r.bass };
      if (tracks.melody >= 0) byKind.melody = { track: tracks.melody, hits: r.melody };
      if (!Object.keys(byKind).length) { note = tl('This project has no bass, lead or chord track.'); return; }
      c = { id: ++counter, scene: true, bars, seed, byKind, note: tl('Scene · {key} · {bars} · seed {seed}', { key: keyText(), bars: barsText(bars), seed }) };
    } else {
      const chordTrack = firstOf(['chord']);
      const chords = kind !== 'chords' && chordTrack >= 0 && pt.has[chordTrack] ? chordsFromSteps(pt.steps[chordTrack], bars) : undefined;
      const hits = generate(kind, {
        key,
        bars,
        style,
        density,
        seed,
        range: RANGE[track.kind],
        kickSteps: kind === 'bass' ? kickSteps : undefined,
        chords: chords?.some((x) => x.length) ? chords : undefined,
        expressive: track.kind === 'bass' || track.kind === 'lead',
      });
      c = { id: ++counter, scene: false, bars, seed, byKind: { [kind]: { track: selected, hits } }, note: tl('{key} · {bars} · {n} notes · seed {seed}', { key: keyText(), bars: barsText(bars), n: hits.length, seed }) };
    }
    show(c);
    history = [c, ...history.filter((h) => h.id !== c.id)].slice(0, 8);
  }

  function show(c: Cand) {
    cand = c;
    note = c.note;
    void play();
  }

  async function play() {
    if (!cand) return;
    previewing = true;
    await engine.previewPhrase(Object.values(cand.byKind) as { track: number; hits: GenHit[] }[], cand.bars, true);
  }

  function stop() {
    engine.stopPreview();
    previewing = false;
  }

  /** Writes the candidate into the clip: one undo step. */
  function use() {
    if (!cand) return;
    stop();
    store.setPhrase(project.current, cand.bars, writes);
    note = tl('Written to the clip: {n} tracks. Undo brings back what was there.', { n: writes.length });
    cand = null;
  }

  onDestroy(() => engine.stopPreview());

  const cells = $derived(cand ? cand.bars * 16 : 0);
  const rowOf = (hits: GenHit[]) => Array.from({ length: cells }, (_, i) => hits.some((h) => h.step === i));
</script>

<div class="gen">
  <p class="hint">{tl('Try a line first: it plays through the track without touching the clip. Press Use to write it.')}</p>

  <div class="seg" role="group" aria-label={tl('Style')}>
    {#each styles as s (s.id)}
      <button class:sel={style === s.id} aria-pressed={style === s.id} onclick={() => (styleOf[kind] = s.id)}>{tl(s.label)}</button>
    {/each}
  </div>
  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each [1, 2, 4] as n}
      <button class:sel={bars === n} aria-pressed={bars === n} onclick={() => (bars = n)}>{barsText(n)}</button>
    {/each}
  </div>
  <Slider label={tl('Density')} value={density} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => (density = v)} />

  <div class="seg">
    <button class="go" onclick={() => make(false, false)}>{tl('Generate')}</button>
    <button onclick={() => make(false, true)}>{tl('🎲 Roll again')}</button>
  </div>
  <div class="seg">
    <button class="go" onclick={() => make(true, false)}>{tl('Generate all: bass + melody + chords')}</button>
    <button onclick={() => make(true, true)}>{tl('🎲 Roll all')}</button>
  </div>
  <p class="hint">{tl('Everything fits together: one progression, the bass plays its roots, the melody lands on its notes. Styles are picked by the seed.')}</p>

  {#if cand}
    <div class="cand" role="group" aria-label={tl('Candidate')}>
      {#each writes as w (w.track)}
        <div class="lane">
          <span class="who">{project.tracks[w.track].name}</span>
          <div class="strip" style:grid-template-columns="repeat({cells}, 1fr)">
            {#each rowOf(w.hits) as on, i}<span class:on class:beat={i % 4 === 0}></span>{/each}
          </div>
        </div>
      {/each}
      {#if cand.scene}
        <div class="seg locks" role="group" aria-label={tl('Keep when rolling')}>
          {#each KINDS as k (k.id)}
            {#if cand.byKind[k.id]}
              <button class:sel={locked[k.id]} aria-pressed={locked[k.id]} onclick={() => (locked[k.id] = !locked[k.id])}>{locked[k.id] ? '🔒' : '🔓'} {tl(k.label)}</button>
            {/if}
          {/each}
        </div>
      {/if}
      <div class="seg">
        <button onclick={() => (previewing ? stop() : void play())}>{previewing ? tl('■ Stop') : tl('▶ Preview')}</button>
        <button class="go" onclick={use}>{tl('Use')}</button>
      </div>
    </div>
  {/if}

  {#if history.length > 1}
    <div class="hist" role="group" aria-label={tl('Earlier tries')}>
      {#each history as h (h.id)}
        <button class:sel={cand?.id === h.id} aria-pressed={cand?.id === h.id} onclick={() => show(h)}>{h.scene ? '◆' : '◇'} {h.seed}</button>
      {/each}
    </div>
  {/if}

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
  .cand { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--border); border-radius: var(--r-ctl); background: var(--surface-2); }
  .lane { display: flex; align-items: center; gap: 8px; }
  .who { width: 56px; flex: none; font-size: var(--fs-label); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .strip { flex: 1; display: grid; gap: 1px; height: 18px; }
  .strip span { background: var(--surface-1, var(--border)); border-radius: 1px; }
  .strip span.beat { background: var(--border); }
  .strip span.on { background: var(--accent); }
  .hist { display: flex; gap: 4px; flex-wrap: wrap; }
  .hist button { min-height: var(--ctl); padding: 0 10px; font-size: var(--fs-label); }
  .hist .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
