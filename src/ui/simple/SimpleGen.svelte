<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import { rankPart, TERM_LABELS, type Features, type Part, type RankedPart } from '../../lab/critic';
  import { rerollPiece, similarTakes } from '../../lab/similar';
  import { passedOver, tasteOf, wrote } from '../critic.svelte';
  import { barsFor, hitsOf, nextRole, ORDER, orderFor, ROLE_KIND, ROLE_LABEL, roleOf, sceneContext, tiled, type Role } from '../../lab/build';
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

  interface Cand { id: number; seed: number; bars: number; mood: MoodId; parts: Ghost['parts']; from: Role[]; part: Part; features: Features; good: string[]; taught: boolean; qid: number; mode: 'fresh' | 'similar' | 'piece' }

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

  // the critic's best takes, handed out one by one. A batch is fresh takes, takes similar to an anchor, or the
  // anchor with one piece rolled again; it is made again when its settings change or it runs out.
  type Mode = 'fresh' | 'similar' | 'piece';
  interface Queue { id: number; mode: Mode; sig: string; items: RankedPart[]; anchor: Part | null; bars: number }
  let queue: Queue | null = null;
  let qid = 0;
  /** how many takes the critic hears for each fresh batch */
  const HEARD = 120;

  /** The clip as it is now, `bars` long, as a part: what a similar take or a piece starts from. */
  function clipPart(bars: number): Part | null {
    if (!role || !hasClip(project, col, scene)) return null;
    if (role === 'beat') {
      const d: DrumHits = { kick: [], snare: [], hat: [] };
      for (const t of col.tracks) {
        const k = project.tracks[t].kind as keyof DrumHits;
        const row = tiled(project, scene, t, bars);
        if (row && k in d) d[k] = hitsOf(row);
      }
      return d;
    }
    const row = tiled(project, scene, col.tracks[0], bars);
    return row ? hitsOf(row) : null;
  }

  /**
   * The next candidate, heard straight away. `fresh`: the critic makes 120 takes fitted to the scene and hands out
   * the best that differ (with a piece chosen on the ruler, only the piece is rolled again). `similar`: small changes
   * to the take on screen (or the clip), the best of them. A take on screen that is rolled past tells the critic a little.
   */
  function make(rolled = false, want: 'fresh' | 'similar' = 'fresh') {
    if (!role) return;
    if (rolled && cand && !cand.taught) { passedOver(role, cand.features); cand.taught = true; }
    const piece = gen.piece;
    // a similar take or a piece keeps the length of what it starts from
    const own = cand?.bars ?? (hasClip(project, col, scene) ? barsFor(clipLen(project, col, scene)) : null);
    const mode: Mode = want === 'similar' ? 'similar' : piece && (cand || own) ? 'piece' : 'fresh';
    const bars = mode === 'fresh' ? gen.want ?? own ?? sceneBars() : own ?? 2;
    const ctx = sceneContext(project, scene, bars, col.tracks);
    const key = $state.snapshot(project.key);
    const settings = JSON.stringify([role, gen.mood, gen.density, gen.shape[role], bars, key, ctx, mode, piece]);
    // the batch goes on while the take on screen came from it (or there is none yet)
    const going = queue && queue.mode === mode && queue.sig === settings && (mode === 'fresh' || cand?.qid === queue.id);
    if (!going || !queue!.items.length) {
      const anchor = mode === 'fresh' ? null : going && queue ? queue.anchor : cand ? ($state.snapshot(cand.part) as Part) : clipPart(bars);
      if (mode !== 'fresh' && !anchor) return;
      const o = { key, mood: gen.mood, bars, density: gen.density, seed: newSeed(), style: gen.shape[role] };
      const taste = tasteOf(role);
      const items = mode === 'fresh' ? rankPart(role, o, ctx, taste, HEARD, 6)
        : mode === 'similar' ? similarTakes({ role, source: anchor!, o, ctx, taste, piece: piece ?? undefined })
        : rerollPiece({ role, source: anchor!, o, ctx, taste, piece: piece! });
      queue = { id: ++qid, mode, sig: settings, items, anchor, bars };
    }
    const best = queue!.items.shift();
    if (!best) return;
    const { seed, part: res } = best;
    const parts: Ghost['parts'] = role === 'beat'
      ? col.tracks.flatMap((t) => { const k = project.tracks[t].kind as keyof DrumHits; return (res as DrumHits)[k] ? [{ track: t, hits: (res as DrumHits)[k] }] : []; })
      : [{ track: col.tracks[0], hits: res as GenHit[] }];
    const c: Cand = { id: ++counter, seed, bars, mood: gen.mood, parts, from: ctx.from, part: res, features: best.features, good: best.scored.good, taught: false, qid: queue!.id, mode };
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
  /** "2.3" for the third beat of bar 2 */
  const beatName = (s: number) => `${Math.floor(s / 16) + 1}.${Math.floor((s % 16) / 4) + 1}`;
  const pieceName = (p: [number, number]) => (p[1] - p[0] <= 4 ? beatName(p[0]) : `${beatName(p[0])}–${beatName(p[1] - 1)}`);
  // a new piece: the next roll is for it
  $effect(() => {
    void gen.piece;
    untrack(() => { if (queue?.mode !== 'fresh') queue = null; });
  });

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

  const order = $derived(orderFor(filled, gen.melodyFirst));
  const next = $derived(role ? nextRole(filled, role, gen.melodyFirst) : null);
  /** the chords and bass of a scene with a melody and no beat are found under it */
  const underMelody = $derived(order[0] === 'lead');
  /** Melody first, or back: in an empty scene it opens the first part of the new order. */
  function toggleOrder() {
    gen.melodyFirst = !gen.melodyFirst;
    if (!ORDER.some((r) => filled[r])) { const first = orderFor(filled, gen.melodyFirst)[0]; if (first !== role) onGoto(first); }
  }
  const DENSITY: { v: number; label: string }[] = [{ v: 0.35, label: 'Sparse' }, { v: 0.6, label: 'Medium' }, { v: 0.85, label: 'Busy' }];

  /** What the candidate listens to, in words. */
  function fits(c: Cand): string {
    if (role === 'lead' && underMelody && !c.from.length) return tl('The melody: chords and bass will be found under it');
    if (role === 'beat' || !c.from.length) return tl('Sets the groove of the scene');
    if ((role === 'chords' || role === 'bass') && !c.from.includes('chords') && (c.from.includes('lead') || c.from.includes('bells')))
      return tl('Found under the melody');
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
    gen.piece = null;
    if (role && !hasClip(project, col, scene)) make();
  });
  onDestroy(() => {
    gen.want = null;
    gen.piece = null;
    engine.stopPreview();
    ghost = null;
  });
</script>

<div class="gen" aria-label={tl('Generate')}>
  <div class="steps" bind:this={stepsEl} role="group" aria-label={tl('Parts of the track')}>
    {#each order as r, i (r)}
      {@const c = colOf(r)}
      <button class="step" class:cur={r === role} class:done={filled[r]} aria-current={r === role ? 'step' : undefined} disabled={!c && !canAdd}
        style:--c={c ? `var(--clip-${c.color % 14})` : 'var(--text-3)'} onclick={() => r !== role && onGoto(r)}>
        <span class="dot">{#if filled[r]}✓{:else}{i + 1}{/if}</span>
        <KindIcon kind={ROLE_KIND[r]} size={16} />
        <span class="nm">{tl(ROLE_LABEL[r])}</span>
      </button>
    {/each}
    <button class="order" class:sel={underMelody} aria-pressed={underMelody} disabled={underMelody && !gen.melodyFirst}
      title={underMelody ? tl('Chords and bass are found under the melody') : tl('Start with the melody; chords and bass are found under it')}
      onclick={toggleOrder}>♪ {tl('Melody first')}</button>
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
        <button class="roll" onclick={() => make(true)}><Icon name="dice" size={18} /> {gen.piece ? tl('The piece') : tl('Another')}</button>
        <button class="roll" onclick={() => make(true, 'similar')} title={tl('A small change to this take')}><span class="approx" aria-hidden="true">≈</span> {tl('Similar')}</button>
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
        <button class="keep" onclick={keep}>{tl('Use')}</button>
      {:else}
        <button class="roll wide" onclick={() => make()}><Icon name="spark" size={18} />
          {gen.piece && hasClip(project, col, scene) ? tl('Roll the piece {at}', { at: pieceName(gen.piece) }) : hasClip(project, col, scene) ? tl('Roll again') : tl('Generate {part}', { part: tl(ROLE_LABEL[role]).toLowerCase() })}</button>
        {#if hasClip(project, col, scene)}
          <button class="roll" onclick={() => make(false, 'similar')} title={tl('A small change to the clip')}><span class="approx" aria-hidden="true">≈</span> {tl('Similar')}</button>
        {/if}
        {#if next && (kept || filled[role])}
          <button class="keep" onclick={() => onGoto(next)} disabled={!colOf(next) && !canAdd}>{tl('Next: {part}', { part: tl(ROLE_LABEL[next]) })} ›</button>
        {/if}
      {/if}
    </div>
    {#if cand || gen.piece || hasClip(project, col, scene)}
      <div class="takes">
        {#if cand}
          <button class="sm" onclick={() => browse(-1)} disabled={at >= history.length - 1} aria-label={tl('Previous take')}><Icon name="left" size={14} /></button>
          <button class="sm" onclick={() => browse(1)} disabled={at <= 0} aria-label={tl('Next take')}><Icon name="right" size={14} /></button>
          <button class="sm" onclick={discard} aria-label={tl('Discard')}><Icon name="close" size={14} /></button>
        {/if}
        {#if gen.piece}
          <span class="piece">{tl('Piece {at}', { at: pieceName(gen.piece) })}
            <button class="x" onclick={() => (gen.piece = null)} aria-label={tl('Whole clip again')}>✕</button></span>
        {:else}
          <span class="tip">↔ {tl('Drag the ruler to change a piece')}</span>
        {/if}
      </div>
    {/if}
    <p class="cap" title={cand ? `${fits(cand)} · ${cand.bars === 1 ? tl('1 bar') : tl('{n} bars', { n: cand.bars })} · ${tl('Use writes it, Undo takes it back')}` : undefined}>
      {#if cand}
        {#if cand.mode === 'similar'}{tl('A small change to the take')}{:else if cand.mode === 'piece' && gen.piece}{tl('Only {at} is new', { at: pieceName(gen.piece) })}{:else}{fits(cand)}{/if}{#if cand.good.length} · {tl('Picked for: {why}', { why: cand.good.map((g) => tl(TERM_LABELS[g])).join(', ') })}{/if}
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
  .order { flex: 0 0 auto; min-height: 36px; padding: 0 10px; margin-left: 4px; font-size: var(--fs-caption); white-space: nowrap; background: var(--surface-2); border-color: transparent; color: var(--text-2); border-radius: 18px; }
  .order.sel { background: var(--selected); color: var(--on-selected); }
  .order:disabled { opacity: 1; }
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
  .approx { font-size: 20px; line-height: 1; }
  .act { flex-wrap: wrap; }
  .act .roll { flex: 1 1 auto; }
  .tip { margin-left: auto; font-size: var(--fs-caption); color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .takes { display: flex; align-items: center; gap: 4px; }
  .sm { min-width: 34px; min-height: 30px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; }
  .piece { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; padding: 0 4px 0 10px; min-height: 30px; border-radius: 999px; font-size: var(--fs-label); background: color-mix(in srgb, var(--accent) 18%, var(--surface-2)); color: var(--text-1); }
  .piece .x { min-width: 26px; min-height: 26px; padding: 0; border-radius: 50%; background: transparent; border-color: transparent; font-size: 12px; }
  .cap { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .cap { margin: 0; font-size: var(--fs-caption); color: var(--text-3); }
</style>
