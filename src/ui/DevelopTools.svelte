<script lang="ts">
  import { MAX_TRACKS } from '../tracks';
  import Help from './Help.svelte';
  import Sign from './Sign.svelte';
  import { tl } from '../i18n.svelte';
  import { isMelodic, type Project } from '../model';
  import type { Store } from '../store/store';
  import type { SplitMode, TransformOp } from '../variation';
  import { DISTANCES, type Distance } from '../lab/develop';
  import { newSeed } from '../lab/generate';
  import { writeVariations } from './variations';
  import { notify, notifyUndo } from './toast.svelte';
  import { renderClipLoop } from '../export/render';
  import { newId, registerSample } from '../engine/samples';
  import { saveSample } from '../store/persist';

  /**
   * Ways to develop a clip, after "Making Music" (D. DeSantis): note transformations, variations picked by the
   * critic, near the clip or far from it (from the clip / each from the last), kick and bass as one line, linear
   * drumming, and a melody split between two instruments (hocket / sound-colour melody).
   */
  interface Props { project: Project; store: Store; track: number; open?: boolean; /** the phone's bar: always open, buttons only */ bare?: boolean }
  let { project, store, track, open = $bindable(false), bare = false }: Props = $props();

  const scene = $derived(project.current);
  const pt = $derived(project.patterns[scene]);
  const kind = $derived(project.tracks[track]?.kind);
  const melodic = $derived(!!kind && isMelodic(kind));
  const has = $derived(!!pt?.has[track]);

  const TRANSFORMS: { op: TransformOp; label: string; melodic?: boolean }[] = [
    { op: 'invert', label: 'Invert' },
    { op: 'retrograde', label: 'Backwards' },
    { op: 'augment', label: '×2 slower' },
    { op: 'diminish', label: '×2 faster' },
    { op: 'up', label: 'Step up', melodic: true },
    { op: 'down', label: 'Step down', melodic: true },
    { op: 'octUp', label: '+ octave', melodic: true },
    { op: 'octDown', label: '− octave', melodic: true },
  ];

  let mode = $state<'clones' | 'chain'>('clones');
  let distance = $state<Distance>('develop');
  /** the last variations written and the clip they came from: what was done in each stays on screen while that clip does */
  let made = $state<{ track: number; from: number; list: { scene: number; moves: string[] }[] } | null>(null);
  const shown = $derived(made && made.track === track && made.from === scene ? made.list.filter((m) => project.patterns[m.scene]?.has[track]) : []);
  function variations(count: number) {
    made = { track, from: scene, list: writeVariations(store, track, scene, count, distance, mode) };
  }

  // whole-beat tools work on the first kick / bass / drum tracks that hold a clip in this scene
  const kickT = $derived(project.tracks.findIndex((t, i) => t.kind === 'kick' && pt?.has[i]));
  const bassT = $derived(project.tracks.findIndex((t, i) => t.kind === 'bass' && pt?.has[i]));
  const drumTs = $derived(
    (['kick', 'snare', 'hat'] as const).flatMap((k) => project.tracks.flatMap((t, i) => (t.kind === k && pt?.has[i] ? [i] : []))),
  );
  const others = $derived(project.tracks.flatMap((t, i) => (i !== track && isMelodic(t.kind) ? [i] : [])));
  let splitTo = $state(-1);
  let split = $state<SplitMode>('alternate');
  const target = $derived(others.includes(splitTo) ? splitTo : (others[0] ?? -1));
  // rendering as commitment: the clip becomes audio on a new sampler track, the original is muted
  let freezing = $state(false);
  async function freeze() {
    if (freezing) return;
    if (project.tracks.length >= MAX_TRACKS) { notify(tl('Up to {n} tracks.', { n: MAX_TRACKS })); return; }
    freezing = true;
    try {
      const { wav, bars } = await renderClipLoop($state.snapshot(project) as Project, track, scene);
      const id = newId();
      await registerSample(id, wav);
      await saveSample(id, wav);
      const name = tl('{name} audio', { name: project.tracks[track].name });
      if (store.freezeClip(track, scene, id, name, bars) >= 0) notifyUndo(tl('Frozen into {name}; the original is muted', { name }), store);
    } catch (e) {
      notify(e instanceof Error ? e.message : tl('Could not render the clip'));
    } finally {
      freezing = false;
    }
  }

  const SPLITS: { id: SplitMode; label: string }[] = [
    { id: 'alternate', label: 'Every other note' },
    { id: 'pairs', label: 'In pairs' },
    { id: 'register', label: 'High / low' },
    { id: 'phrase', label: 'Half-bar phrases' },
  ];
</script>

{#snippet tools()}
  {#if kind === 'sampler'}
    {@const t = project.tracks[track]}
    <div class="trow">
      <span class="cap">{tl('Slices')}</span>
      <button disabled={!t.sample || t.slices < 2} onclick={() => { store.scatterClip(track, scene, newSeed()); notifyUndo(tl('Slices scattered over the clip'), store); }}>{tl('Scatter slices')}</button>
    </div>
    <p class="hint">{tl('Running 16ths, a different slice on each step; some play only now and then, so the loop keeps changing. Every press writes a new one over the clip.')}</p>
  {/if}
  {#if !has}
    <p class="hint">{tl('This slot is empty: add some notes first.')}</p>
  {:else}
    <div class="trow">
      <span class="cap">{tl('Transform')}</span><Help article="develop" />
      {#each TRANSFORMS.filter((t) => melodic || !t.melodic) as t (t.op)}
        <button onclick={() => store.transformClip(track, scene, t.op)}>{tl(t.label)}</button>
      {/each}
    </div>
    <div class="trow">
      <span class="cap">{tl('Variations')}</span>
      <div class="seg" role="group" aria-label={tl('How far from the clip')}>
        {#each DISTANCES as d (d.id)}
          <button class:sel={distance === d.id} aria-pressed={distance === d.id} onclick={() => (distance = d.id)}>{tl(d.label)}</button>
        {/each}
      </div>
      <div class="seg" role="group" aria-label={tl('Variations')}>
        <button class:sel={mode === 'clones'} aria-pressed={mode === 'clones'} onclick={() => (mode = 'clones')}>{tl('Each from this one')}</button>
        <button class:sel={mode === 'chain'} aria-pressed={mode === 'chain'} onclick={() => (mode = 'chain')}>{tl('Each from the last')}</button>
      </div>
      <button onclick={() => variations(4)}>×4</button>
      <button onclick={() => variations(8)}>×8</button>
    </div>
    {#if shown.length}
      <ul class="made" aria-label={tl('What was done')}>
        {#each shown as m (m.scene)}<li><b>{m.scene + 1}</b> {m.moves.map((x) => tl(x)).join(' + ')}</li>{/each}
      </ul>
    {/if}
    <p class="hint">{tl('A critic picks the best of hundreds of tries for this scene. A detail: one small change. Develop it: the idea stays and goes somewhere. Contrast: a new part from the same notes. They go into the empty scenes below.')}</p>
    <div class="trow">
      <span class="cap">{tl('Commit')}</span>
      <button disabled={freezing} aria-busy={freezing} onclick={freeze}>{#if freezing}<Sign name="tape" size={18} />&nbsp;{/if}{freezing ? tl('Rendering…') : tl('Freeze to audio')}</button>
    </div>
    <p class="hint">{tl('Freeze renders this clip with its sound and effects onto a new sampler track and mutes the original: no more tweaking, move on.')}</p>
  {/if}
  <div class="trow">
    <span class="cap">{tl('Kick + bass as one line')}</span>
    <button disabled={kickT < 0 || bassT < 0} onclick={() => store.kickBass(scene, kickT, bassT, 'duck')}>{tl('Drop clashes')}</button>
    <button disabled={kickT < 0 || bassT < 0} onclick={() => store.kickBass(scene, kickT, bassT, 'shift')}>{tl('Move clashes')}</button>
  </div>
  <div class="trow">
    <span class="cap">{tl('Linear drums')}</span>
    <button disabled={drumTs.length < 2} onclick={() => store.linearDrums(scene, drumTs, false)}>{tl('Drop clashes')}</button>
    <button disabled={drumTs.length < 2} onclick={() => store.linearDrums(scene, drumTs, true)}>{tl('Move clashes')}</button>
  </div>
  <p class="hint">{tl('One drum at a time; and the bass never plays with the kick — each gets its own moment.')}</p>
  {#if melodic && has}
    <div class="trow">
      <span class="cap">{tl('Split melody')}</span>
      <select aria-label={tl('Into track')} value={target} onchange={(e) => (splitTo = +e.currentTarget.value)}>
        {#each others as i (i)}<option value={i}>{project.tracks[i].name}</option>{/each}
      </select>
      <select aria-label={tl('How')} bind:value={split}>
        {#each SPLITS as s (s.id)}<option value={s.id}>{tl(s.label)}</option>{/each}
      </select>
      <button disabled={target < 0} onclick={() => { store.splitLine(scene, track, target, split); notifyUndo(tl('Melody split with {name}', { name: project.tracks[target].name }), store); }}>{tl('Split')}</button>
    </div>
  {/if}
{/snippet}

{#if bare}
  <div class="dev bare">{@render tools()}</div>
{:else}
  <details class="dev" data-tour="develop" bind:open>
    <summary>{tl('Develop')} · {project.tracks[track]?.name}</summary>
    {@render tools()}
  </details>
{/if}

<style>
  .dev { margin: 4px 0; font-size: var(--fs-label); }
  .trow { display: flex; align-items: center; gap: 6px; margin: 4px 0; flex-wrap: wrap; }
  .cap { align-self: center; color: var(--text-2); padding: 0 4px; min-width: 7em; }
  .hint { margin: 2px 4px 8px; }
  /* the bar under the phone's roll: no paragraphs, each group of tools under its own name */
  .bare { margin: 0; }
  .bare .hint { display: none; }
  .bare .cap { flex: 1 0 100%; padding: 0; }
  .bare .trow { margin: 0 0 8px; }
  .bare .trow > button { flex: 1 1 auto; }
  .seg { display: inline-flex; }
  .seg button { flex: 1 0 auto; white-space: nowrap; }
  .made { list-style: none; margin: 2px 4px 8px; padding: 0; color: var(--text-2); }
  .made li { display: flex; gap: 6px; margin: 2px 0; }
  .made b { flex: none; min-width: 1.2em; color: var(--text); }
</style>
