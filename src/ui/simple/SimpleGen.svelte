<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import { rankPart, TERM_LABELS, type Features, type Part, type RankedPart } from '../../lab/critic';
  import { passedOver, tasteOf, wrote } from '../critic.svelte';
  import { barsFor, hitsOf, nextRole, ORDER, ROLE_KIND, ROLE_LABEL, roleOf, sceneContext, tiled, type Role } from '../../lab/build';
  import { MOOD_DEFS, MOODS, newSeed, STYLES, type DrumHits, type GenHit, type MoodId, type PartKind } from '../../lab/generate';
  import type { Project } from '../../model';
  import { clipLen, hasClip, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import KindIcon from './KindIcon.svelte';
  import { gen, type Ghost } from './gen.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    playing: boolean;
    cols: Column[];
    col: Column;
    scene: number;
    /** the candidate the roll draws over the clip */
    ghost: Ghost | null;
    /** move to the part of a role (adding its instrument when the project has none) */
    onGoto: (role: Role) => void;
    canAdd: boolean;
  }
  let { project, store, engine, playing, cols, col, scene, ghost = $bindable(), onGoto, canAdd }: Props = $props();

  interface Cand { id: number; seed: number; bars: number; mood: MoodId; parts: Ghost['parts']; from: Role[]; part: Part; features: Features; good: string[]; taught: boolean }

  const role = $derived(roleOf(col.kind));
  const shapeKind: Record<Role, PartKind> = { beat: 'drums', bass: 'bass', chords: 'chords', lead: 'melody', bells: 'melody' };
  const shapes = $derived(role ? STYLES[shapeKind[role]] : []);
  const colOf = (r: Role) => cols.find((c) => roleOf(c.kind) === r && (r !== 'beat' || c.kind === 'beat')) ?? null;
  const filled = $derived(Object.fromEntries(ORDER.map((r) => { const c = colOf(r); return [r, !!c && hasClip(project, c, scene)]; })) as Record<Role, boolean>);

  let cand = $state<Cand | null>(null);
  let history = $state<Cand[]>([]);
  let listening = $state(false);
  let kept = $state(false);
  let counter = 0;
  const at = $derived(cand ? history.findIndex((h) => h.id === cand!.id) : -1);

  // the critic's best takes for the current settings, handed out one by one
  let queue: RankedPart[] = [];
  let queueSig = '';
  /** how many takes the critic hears for each batch */
  const HEARD = 120;

  /**
   * The next candidate for this part, fitted to the rest of the scene, heard straight away. The critic makes
   * 120 takes, scores them against the scene, the mood and what the user kept before, and hands out the best
   * ones that differ. `rolled`: the take on screen was passed over (Another), which tells the critic a little.
   */
  function make(rolled = false) {
    if (!role) return;
    if (rolled && cand && !cand.taught) { passedOver(role, cand.features); cand.taught = true; }
    const bars = gen.want ?? (hasClip(project, col, scene) ? barsFor(clipLen(project, col, scene)) : sceneBars());
    const ctx = sceneContext(project, scene, bars, col.tracks);
    const key = $state.snapshot(project.key);
    const sig = JSON.stringify([role, gen.mood, gen.density, gen.shape[role], bars, key, ctx]);
    if (!queue.length || sig !== queueSig) {
      queue = rankPart(role, { key, mood: gen.mood, bars, density: gen.density, seed: newSeed(), style: gen.shape[role] }, ctx, tasteOf(role), HEARD, 6);
      queueSig = sig;
    }
    const best = queue.shift();
    if (!best) return;
    const { seed, part: res } = best;
    const parts: Ghost['parts'] = role === 'beat'
      ? col.tracks.flatMap((t) => { const k = project.tracks[t].kind as keyof DrumHits; return (res as DrumHits)[k] ? [{ track: t, hits: (res as DrumHits)[k] }] : []; })
      : [{ track: col.tracks[0], hits: res as GenHit[] }];
    const c: Cand = { id: ++counter, seed, bars, mood: gen.mood, parts, from: ctx.from, part: res, features: best.features, good: best.scored.good, taught: false };
    history = [c, ...history].slice(0, 12);
    kept = false;
    show(c);
  }

  function show(c: Cand) {
    cand = c;
    ghost = { bars: c.bars, parts: c.parts };
    void listen();
  }

  /** Plays the candidate in its track's sound; stopped, the rest of the scene plays along with it. */
  async function listen() {
    if (!cand) return;
    const bars = cand.bars;
    const mine = new Set(col.tracks);
    const along = playing ? [] : project.tracks.flatMap((_, t) => {
      if (mine.has(t)) return [];
      const row = tiled(project, scene, t, bars);
      return row ? [{ track: t, hits: hitsOf(row) }] : [];
    });
    listening = true;
    await engine.previewPhrase([...cand.parts, ...along], bars, true, { replace: playing ? col.tracks : [] });
  }
  function hush() {
    engine.stopPreview();
    listening = false;
  }

  /** Writes the candidate into the clip: one undo step. */
  function keep() {
    if (!cand) return;
    hush();
    store.setPhrase(scene, cand.bars, $state.snapshot(cand.parts));
    // the critic waits to see what happens to it: kept, edited, cleared or written over
    wrote(role!, scene, col.tracks, $state.snapshot(cand.part) as Part, $state.snapshot(cand.features));
    cand = null;
    ghost = null;
    kept = true;
  }
  function discard() {
    hush();
    cand = null;
    ghost = null;
  }
  function browse(d: number) {
    const c = history[at - d];
    if (c) show(c);
  }

  function setMood(m: MoodId) {
    gen.mood = m;
    make();
  }
  function setDensity(d: number) {
    gen.density = d;
    make();
  }
  function setShape(s: string) {
    if (!role) return;
    gen.shape[role] = s;
    make();
  }

  const next = $derived(role ? nextRole(filled, role) : null);
  const DENSITY: { v: number; label: string }[] = [{ v: 0.35, label: 'Sparse' }, { v: 0.6, label: 'Medium' }, { v: 0.85, label: 'Busy' }];

  /** What the candidate listens to, in words. */
  function fits(c: Cand): string {
    if (role === 'beat' || !c.from.length) return tl('Sets the groove of the scene');
    const names = c.from.filter((r) => r !== role).map((r) => tl(ROLE_LABEL[r]).toLowerCase());
    return names.length ? tl('Fits the {parts}', { parts: names.join(' · ') }) : tl('Sets the groove of the scene');
  }

  /** An empty clip gets the length of the longest part already in the scene, or two bars. */
  function sceneBars(): number {
    const pt = project.patterns[scene];
    const lens = project.tracks.flatMap((_, t) => (pt.has[t] && !col.tracks.includes(t) ? [Math.min(pt.trackLen[t] ?? pt.length, pt.length)] : []));
    return lens.length ? barsFor(Math.max(...lens)) : 2;
  }
  // a length picked on the roll while a take is shown: a new take of that length
  $effect(() => {
    const w = gen.want;
    if (w && untrack(() => cand && cand.bars !== w)) untrack(make);
  });

  let stepsEl: HTMLDivElement | undefined = $state();
  onMount(() => {
    stepsEl?.querySelector<HTMLElement>('.cur')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    gen.want = null;
    if (role && !hasClip(project, col, scene)) make();
  });
  onDestroy(() => {
    gen.want = null;
    engine.stopPreview();
    ghost = null;
  });
</script>

<div class="gen" aria-label={tl('Generate')}>
  <div class="steps" bind:this={stepsEl} role="group" aria-label={tl('Parts of the track')}>
    {#each ORDER as r, i}
      {@const c = colOf(r)}
      <button class="step" class:cur={r === role} class:done={filled[r]} aria-current={r === role ? 'step' : undefined} disabled={!c && !canAdd}
        style:--c={c ? `var(--clip-${c.color % 14})` : 'var(--text-3)'} onclick={() => r !== role && onGoto(r)}>
        <span class="dot">{#if filled[r]}✓{:else}{i + 1}{/if}</span>
        <KindIcon kind={ROLE_KIND[r]} size={16} />
        <span class="nm">{tl(ROLE_LABEL[r])}</span>
      </button>
    {/each}
  </div>

  {#if role}
    <div class="chips" role="group" aria-label={tl('Mood')}>
      {#each MOODS as m (m.id)}
        <button class:sel={gen.mood === m.id} aria-pressed={gen.mood === m.id} title={tl(MOOD_DEFS[m.id as MoodId].hint)} onclick={() => setMood(m.id as MoodId)}>{tl(m.label)}</button>
      {/each}
    </div>
    <div class="opts">
      <select aria-label={tl('Shape')} value={gen.shape[role]} onchange={(e) => setShape(e.currentTarget.value)}>
        {#each shapes as s (s.id)}<option value={s.id}>{tl(s.label)}</option>{/each}
      </select>
      <div class="seg" role="group" aria-label={tl('Density')}>
        {#each DENSITY as d}
          <button class:sel={gen.density === d.v} aria-pressed={gen.density === d.v} onclick={() => setDensity(d.v)}>{tl(d.label)}</button>
        {/each}
      </div>
    </div>

    <div class="act">
      {#if cand}
        <button class="ic" onclick={() => browse(-1)} disabled={at >= history.length - 1} aria-label={tl('Previous take')}><Icon name="left" size={18} /></button>
        <button class="roll" onclick={() => make(true)}><Icon name="dice" size={18} /> {tl('Another')}</button>
        <button class="ic" onclick={() => browse(1)} disabled={at <= 0} aria-label={tl('Next take')}><Icon name="right" size={18} /></button>
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
        <button class="ic" onclick={discard} aria-label={tl('Discard')}><Icon name="close" size={18} /></button>
        <button class="keep" onclick={keep}>{tl('Use')}</button>
      {:else}
        <button class="roll wide" onclick={() => make()}><Icon name="spark" size={18} /> {hasClip(project, col, scene) ? tl('Roll again') : tl('Generate {part}', { part: tl(ROLE_LABEL[role]).toLowerCase() })}</button>
        {#if next && (kept || filled[role])}
          <button class="keep" onclick={() => onGoto(next)} disabled={!colOf(next) && !canAdd}>{tl('Next: {part}', { part: tl(ROLE_LABEL[next]) })} ›</button>
        {/if}
      {/if}
    </div>
    <p class="cap">
      {#if cand}{#if cand.good.length}<span class="why">{tl('Picked for: {why}', { why: cand.good.map((g) => tl(TERM_LABELS[g])).join(', ') })}</span>{/if}{fits(cand)} · {cand.bars === 1 ? tl('1 bar') : tl('{n} bars', { n: cand.bars })} · {tl('Use writes it, Undo takes it back')}
      {:else if kept && !next}{tl('Every part of the scene is in. Press ▶ to hear it.')}
      {:else if kept}{tl('Written. Go on to the next part, or roll this one again.')}
      {:else}{tl('A dashed line on the roll is a take: listen, roll again, use it.')}{/if}
    </p>
  {:else}
    <p class="cap">{tl('Audio tracks are not generated. Pick a part above.')}</p>
  {/if}
</div>

<style>
  .gen { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 8px; background: var(--surface-1); border-top: 1px solid var(--surface-0); }
  .steps { display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .steps::-webkit-scrollbar { display: none; }
  .step { flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 36px; padding: 0 6px; font-size: var(--fs-caption); background: transparent; border-color: transparent; color: var(--text-3); }
  .step.done { color: var(--text-2); }
  .step.cur { color: var(--text-1); background: var(--surface-2); box-shadow: inset 0 -2px 0 var(--c); }
  .step .dot { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; font-size: 11px; border: 1px solid currentColor; }
  .step.done .dot { background: var(--c); border-color: var(--c); color: var(--surface-0); }
  .step :global(svg) { color: var(--c); }
  @media (max-width: 380px) { .step .nm { display: none; } }
  .chips { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips button { flex: 0 0 auto; min-height: 34px; padding: 0 12px; border-radius: 999px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .opts { display: flex; gap: 6px; }
  .opts select { flex: 1 1 40%; min-width: 0; min-height: 36px; font-size: var(--fs-label); }
  .seg { flex: 1 1 60%; display: flex; gap: 2px; }
  .seg button { flex: 1; min-height: 36px; padding: 0 6px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .sel { background: var(--selected) !important; color: var(--on-selected); }
  .act { display: flex; gap: 4px; align-items: center; }
  .ic { min-width: 40px; min-height: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; }
  .ic.on { background: var(--on); color: var(--on-text); }
  .roll { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 12px; background: var(--surface-2); border-color: transparent; }
  .roll.wide { flex: 1; color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-1)); }
  .keep { margin-left: auto; min-height: 44px; padding: 0 16px; background: var(--accent); color: var(--on-accent); border-color: var(--accent); font-weight: 600; white-space: nowrap; }
  .why { display: block; color: var(--text-2); }
  .cap { margin: 0; font-size: var(--fs-caption); color: var(--text-3); }
</style>
