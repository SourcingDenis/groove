<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { isMelodic, type Project } from '../model';
  import type { Store } from '../store/store';
  import type { SplitMode, TransformOp } from '../variation';
  import { newSeed } from '../lab/generate';
  import { notifyUndo, showToast } from './toast.svelte';

  /**
   * Ways to develop a clip, after "Making Music" (D. DeSantis): note transformations, variations that
   * each make one change (mutation of clones / over generations), kick and bass as one line, linear
   * drumming, and a melody split between two instruments (hocket / sound-colour melody).
   */
  interface Props { project: Project; store: Store; track: number }
  let { project, store, track }: Props = $props();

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
  function variations(count: number) {
    const to = store.variationsBelow(track, scene, mode, count, newSeed());
    if (!to.length) { showToast({ message: tl('No empty scenes below this clip'), undo: () => {} }, 3000); return; }
    notifyUndo(tl('Variations in scenes {a}–{b}', { a: to[0] + 1, b: to[to.length - 1] + 1 }), store);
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
  const SPLITS: { id: SplitMode; label: string }[] = [
    { id: 'alternate', label: 'Every other note' },
    { id: 'pairs', label: 'In pairs' },
    { id: 'register', label: 'High / low' },
    { id: 'phrase', label: 'Half-bar phrases' },
  ];
</script>

<details class="dev" data-tour="develop">
  <summary>{tl('Develop')} · {project.tracks[track]?.name}</summary>
  {#if !has}
    <p class="hint">{tl('This slot is empty: add some notes first.')}</p>
  {:else}
    <div class="trow">
      <span class="cap">{tl('Transform')}</span>
      {#each TRANSFORMS.filter((t) => melodic || !t.melodic) as t (t.op)}
        <button onclick={() => store.transformClip(track, scene, t.op)}>{tl(t.label)}</button>
      {/each}
    </div>
    <div class="trow">
      <span class="cap">{tl('Variations')}</span>
      <div class="seg" role="group" aria-label={tl('Variations')}>
        <button class:sel={mode === 'clones'} aria-pressed={mode === 'clones'} onclick={() => (mode = 'clones')}>{tl('Each from this one')}</button>
        <button class:sel={mode === 'chain'} aria-pressed={mode === 'chain'} onclick={() => (mode = 'chain')}>{tl('Each from the last')}</button>
      </div>
      <button onclick={() => variations(4)}>×4</button>
      <button onclick={() => variations(8)}>×8</button>
    </div>
    <p class="hint">{tl('Each variation changes one thing (rhythm, a pitch, a length, an accent, one note more or less, the ending) and goes into the empty scenes below. Keep the ones you like.')}</p>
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
</details>

<style>
  .dev { margin: 4px 0; font-size: var(--fs-label); }
  .dev summary { cursor: pointer; padding: 6px 2px; color: var(--text-2, inherit); }
  .trow { display: flex; align-items: center; gap: 6px; margin: 4px 0; flex-wrap: wrap; }
  .trow button, .trow select { min-height: var(--ctl, 36px); min-width: 40px; }
  .cap { align-self: center; color: var(--text-2); padding: 0 4px; min-width: 7em; }
  .hint { margin: 2px 4px 8px; color: var(--text-3, var(--text-2)); font-size: var(--fs-small, 0.8em); max-width: 60ch; }
  .seg { display: inline-flex; }
  .seg button.sel { background: var(--accent-bg, var(--accent)); color: var(--accent-fg, inherit); }
</style>
