<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import { barsFor, buildPart, loopOf, nextRole, repeatHits, ORDER, ROLE_KIND, ROLE_LABEL, roleOf, sceneContext, type Role } from '../../lab/build';
  import { MOOD_DEFS, MOODS, newSeed, STYLES, type DrumHits, type GenHit, type MoodId, type PartKind } from '../../lab/generate';
  import type { Project } from '../../model';
  import { holdsNotes, newClipScene } from '../../engine/sequencer';
  import type { Column } from '../../simple';
  import DevelopTools from '../DevelopTools.svelte';
  import { notify } from '../toast.svelte';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import KindIcon from './KindIcon.svelte';
  import { gen, type Ghost } from './gen.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    cols: Column[];
    col: Column;
    scene: number;
    /** the candidate the roll draws over the clip */
    ghost: Ghost | null;
    /** move to the part of a role (adding its instrument when the project has none) */
    onGoto: (role: Role) => void;
    /** move to this instrument in another scene */
    onScene: (scene: number) => void;
    canAdd: boolean;
  }
  let { project, store, engine, cols, col, scene, ghost = $bindable(), onGoto, onScene, canAdd }: Props = $props();

  interface Cand { id: number; seed: number; bars: number; mood: MoodId; parts: Ghost['parts']; from: Role[] }

  const role = $derived(roleOf(col.kind));
  const shapeKind: Record<Role, PartKind> = { beat: 'drums', bass: 'bass', chords: 'chords', lead: 'melody', bells: 'melody' };
  const shapes = $derived(role ? STYLES[shapeKind[role]] : []);
  const colOf = (r: Role) => cols.find((c) => roleOf(c.kind) === r && (r !== 'beat' || c.kind === 'beat')) ?? null;
  let cand = $state<Cand | null>(null);
  const has = (c: Column) => c.tracks.some((t) => holdsNotes(project.patterns[scene], t));
  // Generate makes new clips: notes that are there already get Develop, unless a take is still on screen
  const written = $derived(has(col));
  const developing = $derived(written && !cand);
  let devTrack = $state(-1);
  const devOn = $derived(col.tracks.includes(devTrack) ? devTrack : (col.tracks.find((t) => holdsNotes(project.patterns[scene], t)) ?? col.tracks[0]));
  function newClip() {
    const to = newClipScene(project, col.tracks, scene);
    if (to < 0) notify(tl('No scene has an empty slot for it: delete a clip first.'));
    else onScene(to);
  }
  const filled = $derived(Object.fromEntries(ORDER.map((r) => { const c = colOf(r); return [r, !!c && has(c)]; })) as Record<Role, boolean>);

  let history = $state<Cand[]>([]);
  let listening = $state(false);
  let counter = 0;
  const at = $derived(cand ? history.findIndex((h) => h.id === cand!.id) : -1);

  /** A new candidate for this part, fitted to the rest of the scene, heard straight away. */
  function make() {
    if (!role) return;
    const bars = gen.want ?? sceneBars();
    const ctx = sceneContext(project, scene, bars, col.tracks);
    const seed = newSeed();
    const res = buildPart(role, { key: $state.snapshot(project.key), mood: gen.mood, bars, density: gen.density, seed, style: gen.shape[role] }, ctx);
    const parts: Ghost['parts'] = role === 'beat'
      ? col.tracks.flatMap((t) => { const k = project.tracks[t].kind as keyof DrumHits; return (res as DrumHits)[k] ? [{ track: t, hits: (res as DrumHits)[k] }] : []; })
      : [{ track: col.tracks[0], hits: res as GenHit[] }];
    const c: Cand = { id: ++counter, seed, bars, mood: gen.mood, parts, from: ctx.from };
    history = [c, ...history].slice(0, 12);
    show(c);
  }

  function show(c: Cand) {
    cand = c;
    ghost = { bars: c.bars, parts: c.parts };
    void listen();
  }

  /** the other parts accepted in this scene, while they still hold notes */
  const chain = $derived(gen.chain.scene !== scene ? [] : gen.chain.parts.flatMap((x) =>
    project.tracks[x.track]?.name === x.name && holdsNotes(project.patterns[scene], x.track) ? [x.track] : []));
  const under = $derived(cand ? chain.filter((t) => !cand!.parts.some((x) => x.track === t)) : chain);
  /** Puts these tracks into the chain of a scene; another scene starts a new one. */
  function link(tracks: number[], to: number) {
    const old = gen.chain.scene === to ? gen.chain.parts.filter((x) => !tracks.includes(x.track)) : [];
    gen.chain = { scene: to, parts: [...old, ...tracks.map((t) => ({ track: t, name: project.tracks[t].name }))] };
  }

  /**
   * Plays the candidate in its track's sound over the parts accepted before it, which go on looping without a break;
   * with no candidate, those parts. Every other clip is silent meanwhile.
   */
  async function listen() {
    if (!cand && !under.length) { hush(); return; }
    const base = loopOf(project, scene, under, cand?.bars ?? 1);
    const parts = [...base.parts, ...(cand ? cand.parts.map((x) => ({ track: x.track, hits: repeatHits(x.hits, cand!.bars, base.bars) })) : [])];
    listening = true;
    engine.onPreviewEnd = () => (listening = false);
    await engine.previewPhrase(parts, base.bars, true, under.length > 0);
  }
  function hush() {
    engine.stopPreview();
    listening = false;
  }

  /** Writes the candidate into a new clip, never over notes (some may have been tapped in under the take): one undo step. */
  function keep() {
    if (!cand) return;
    const tracks = cand.parts.map((x) => x.track);
    const to = newClipScene(project, tracks, scene);
    if (to < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    store.setPhrase(to, cand.bars, $state.snapshot(cand.parts));
    engine.joinScene(tracks, to);
    link(tracks, to);
    cand = null;
    ghost = null;
    if (to !== scene) stay(() => onScene(to));
    else void listen(); // what was accepted goes on looping, for the next part to be tried over it
  }
  /** Moves to another clip without stopping the loop: the generator there takes it over. */
  let leaving = false;
  function stay(go: () => void) {
    leaving = true;
    go();
    void tick().then(() => (leaving = false));
  }
  function goto(r: Role) {
    if (written && !cand) link(col.tracks, scene); // "Next" after a clip made earlier: it starts the chain
    stay(() => onGoto(r));
  }
  function discard() {
    cand = null;
    ghost = null;
    void listen();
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

  /** the choices in one line, on the button that folds them out */
  const summary = $derived([
    MOODS.find((m) => m.id === gen.mood)?.label,
    role ? shapes.find((s) => s.id === gen.shape[role])?.label : undefined,
    DENSITY.find((d) => d.v === gen.density)?.label,
  ].flatMap((x) => (x ? [tl(x)] : [])).join(' · '));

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

  // the accepted parts follow what is done to them meanwhile (Develop, notes tapped in, undo)
  let heard = '';
  $effect(() => {
    const now = JSON.stringify(loopOf(project, scene, under).parts);
    if (now === heard) return;
    const first = !heard;
    heard = now;
    if (!first && untrack(() => listening)) untrack(() => void listen());
  });

  let stepsEl: HTMLDivElement | undefined = $state();
  onMount(() => {
    stepsEl?.querySelector<HTMLElement>('.cur')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    gen.want = null;
    if (role && !written) make();
    else if (engine.previewing) void listen();
  });
  onDestroy(() => {
    gen.want = null;
    if (leaving) return; // the next clip's generator is up already
    engine.stopPreview();
    ghost = null;
  });
</script>

<div class="gen" aria-label={developing ? tl('Develop') : tl('Generate')}>
  <!-- Develop needs the room for its tools; "Next" and the tabs above still lead to the other parts -->
  {#if !developing}
  <div class="steps" bind:this={stepsEl} role="group" aria-label={tl('Parts of the track')}>
    {#each ORDER as r, i}
      {@const c = colOf(r)}
      <button class="step" class:cur={r === role} class:done={filled[r]} aria-current={r === role ? 'step' : undefined} disabled={!c && !canAdd}
        style:--c={c ? `var(--clip-${c.color % 14})` : 'var(--text-3)'} onclick={() => r !== role && goto(r)}>
        <span class="dot">{#if filled[r]}✓{:else}{i + 1}{/if}</span>
        <KindIcon kind={ROLE_KIND[r]} size={16} />
        <span class="nm">{tl(ROLE_LABEL[r])}</span>
      </button>
    {/each}
  </div>
  {/if}

  {#if developing}
    <div class="act">
      <button class="roll" onclick={newClip}><Icon name="spark" size={18} /> {tl('New clip')}</button>
      {#if chain.length}
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
      {/if}
      {#if role && next}
        <button class="keep" onclick={() => goto(next)} disabled={!colOf(next) && !canAdd}>{tl('Next: {part}', { part: tl(ROLE_LABEL[next]) })} ›</button>
      {/if}
    </div>
    {#if col.tracks.length > 1}
      <div class="chips" role="group" aria-label={tl('Drum')}>
        {#each col.tracks as t (t)}
          <button class:sel={t === devOn} aria-pressed={t === devOn} onclick={() => (devTrack = t)}>{project.tracks[t].name}</button>
        {/each}
      </div>
    {/if}
    <div class="develop"><DevelopTools {project} {store} track={devOn} bare /></div>
  {:else if role}
    <div class="act">
      {#if cand}
        <button class="ic" onclick={() => browse(-1)} disabled={at >= history.length - 1} aria-label={tl('Previous take')}><Icon name="left" size={18} /></button>
        <button class="roll" onclick={make} aria-label={tl('Another')}><Icon name="dice" size={18} /> <span class="t">{tl('Another')}</span></button>
        <button class="ic" onclick={() => browse(1)} disabled={at <= 0} aria-label={tl('Next take')}><Icon name="right" size={18} /></button>
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
        <button class="ic" onclick={discard} aria-label={tl('Discard')}><Icon name="close" size={18} /></button>
        <button class="keep" onclick={keep}>{tl('Use')}</button>
      {:else}
        <button class="roll wide" onclick={make}><Icon name="spark" size={18} /> {tl('Generate {part}', { part: tl(ROLE_LABEL[role]).toLowerCase() })}</button>
      {/if}
    </div>
    <button class="sum" aria-expanded={gen.tune} aria-controls="gen-tune" onclick={() => (gen.tune = !gen.tune)}>
      <span>{summary}</span><Icon name={gen.tune ? 'up' : 'caret-down'} size={16} />
    </button>
    {#if gen.tune}
    <div class="tune" id="gen-tune">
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
    </div>
    {/if}
    <p class="cap">
      {#if cand}{fits(cand)} · {cand.bars === 1 ? tl('1 bar') : tl('{n} bars', { n: cand.bars })}
      {:else}{tl('A dashed line on the roll is a take: listen, roll again, use it.')}{/if}
    </p>
  {:else}
    <p class="cap">{tl('Audio tracks are not generated. Pick a part above.')}</p>
  {/if}
</div>

<style>
  .gen { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; background: var(--surface-1); border-top: 1px solid var(--surface-0); }
  .steps { display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .steps::-webkit-scrollbar { display: none; }
  .step { flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 44px; padding: 0 6px; font-size: var(--fs-caption); background: transparent; border-color: transparent; color: var(--text-2); }
  .step.cur { color: var(--text-1); background: var(--surface-2); box-shadow: inset 0 -2px 0 var(--c); }
  .step .dot { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; font-size: 11px; border: 1px solid currentColor; }
  .step.done .dot { background: var(--c); border-color: var(--c); color: var(--surface-0); }
  .step :global(svg) { color: var(--c); }
  @media (max-width: 380px) { .step .nm, .roll .t { display: none; } }
  .sum { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .sum span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tune { display: flex; flex-direction: column; gap: 4px; }
  .chips { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips button { flex: 0 0 auto; min-height: 44px; padding: 0 12px; border-radius: 999px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .opts { display: flex; gap: 6px; }
  .opts select { flex: 1 1 40%; min-width: 0; min-height: 44px; font-size: var(--fs-label); }
  .seg { flex: 1 1 60%; display: flex; gap: 2px; }
  .seg button { flex: 1; min-height: 44px; padding: 0 6px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
  .sel { background: var(--selected) !important; color: var(--on-selected); }
  .act { display: flex; gap: 4px; align-items: center; }
  .ic { min-width: 44px; min-height: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; }
  .ic.on { background: var(--on); color: var(--on-text); }
  .roll { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 12px; background: var(--surface-2); border-color: transparent; }
  .roll.wide { flex: 1; color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-1)); }
  .keep { margin-left: auto; min-height: 44px; padding: 0 16px; background: var(--accent); color: var(--on-accent); border-color: var(--accent); font-weight: 600; white-space: nowrap; }
  /* two rows of tools and the top of the next; the rest scrolls, so the roll above keeps its place */
  .develop { max-height: max(108px, 17dvh); overflow-y: auto; overscroll-behavior: contain; }
  .cap { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
</style>
