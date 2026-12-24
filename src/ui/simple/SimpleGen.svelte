<script lang="ts">
  import Help from '../Help.svelte';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import { rankPart, TERM_LABELS, type Features, type Part, type RankedPart } from '../../lab/critic';
  import { gatherBeat, spreadBeat } from '../../lab/kit';
  import { rerollPiece, similarTakes } from '../../lab/similar';
  import { passedOver, tasteOf, wrote } from '../critic.svelte';
  import { barsFor, hitsOf, loopOf, nextRole, repeatHits, ORDER, orderFor, genTracks, tiled, ROLE_KIND, ROLE_LABEL, roleOf, sceneContext, type Role } from '../../lab/build';
  import { MOOD_DEFS, MOODS, newSeed, STYLES, type DrumHits, type GenHit, type MoodId, type PartKind } from '../../lab/generate';
  import { NEW_BARS, type Project } from '../../model';
  import { holdsNotes, newClipScene } from '../../engine/sequencer';
  import { clipLen, type Column } from '../../simple';
  import DrumPanel from '../DrumPanel.svelte';
  import Sheet from '../Sheet.svelte';
  import DevelopTools from '../DevelopTools.svelte';
  import { notify } from '../toast.svelte';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import KindIcon from './KindIcon.svelte';
  import { DENSITY, gen, type Ghost } from './gen.svelte';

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

  interface Cand { id: number; seed: number; bars: number; mood: MoodId; parts: Ghost['parts']; from: Role[]; part: Part; features: Features; good: string[]; taught: boolean; qid: number; mode: 'fresh' | 'similar' | 'piece' }

  const role = $derived(roleOf(col.kind));
  const shapeKind: Record<Role, PartKind> = { beat: 'drums', bass: 'bass', chords: 'chords', lead: 'melody', bells: 'melody' };
  const shapes = $derived(role ? STYLES[shapeKind[role]] : []);
  const colOf = (r: Role) => (r === role ? col : cols.find((c) => roleOf(c.kind) === r) ?? null);
  /** what a part is written to: every drum of the kit together, whichever of them is open, or the instrument itself */
  const tracksOf = (r: Role): number[] => { const c = colOf(r); return c ? [...new Set([...genTracks(project, c.tracks[0]), ...c.tracks])] : []; };
  const mine = $derived(role ? tracksOf(role) : col.tracks);
  let cand = $state<Cand | null>(null);
  /** the folded drums are developed one at a time: the one chosen, else the first with notes */
  let devPick = $state(-1);
  const devTrack = $derived(col.tracks.includes(devPick) ? devPick : col.tracks.find((t) => holdsNotes(project.patterns[scene], t)) ?? col.tracks[0]);
  const holds = (tracks: number[]) => tracks.some((t) => holdsNotes(project.patterns[scene], t));
  // Generate makes new clips: notes that are there already get Develop, unless a take is still on screen
  const written = $derived(holds(col.tracks));
  const developing = $derived(written && !cand);
  function newClip() {
    const to = newClipScene(project, mine, scene);
    if (to < 0) notify(tl('No scene has an empty slot for it: delete a clip first.'));
    else onScene(to);
  }
  const filled = $derived(Object.fromEntries(ORDER.map((r) => [r, holds(tracksOf(r))])) as Record<Role, boolean>);

  let history = $state<Cand[]>([]);
  let listening = $state(false);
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
    if (!role || !written) return null;
    if (role === 'beat') return gatherBeat(project, mine, (t) => hitsOf(tiled(project, scene, t, bars) ?? []));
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
    const own = cand?.bars ?? (written ? barsFor(clipLen(project, col, scene)) : null);
    const mode: Mode = want === 'similar' ? 'similar' : piece && (cand || own) ? 'piece' : 'fresh';
    const bars = mode === 'fresh' ? gen.want ?? own ?? sceneBars() : own ?? NEW_BARS;
    const ctx = sceneContext(project, scene, bars, mine);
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
    const parts: Ghost['parts'] = role === 'beat' ? spreadBeat(project, res as DrumHits)
      : [{ track: col.tracks[0], hits: res as GenHit[] }];
    const c: Cand = { id: ++counter, seed, bars, mood: gen.mood, parts, from: ctx.from, part: res, features: best.features, good: best.scored.good, taught: false, qid: queue!.id, mode };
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
    // the critic waits to see what happens to it: kept, edited, cleared or written over
    wrote(role!, to, tracks, $state.snapshot(cand.part) as Part, $state.snapshot(cand.features));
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
    if (written && !cand) link(mine, scene); // "Next" after a clip made earlier: it starts the chain
    stay(() => onGoto(r));
  }
  function discard() {
    cand = null;
    ghost = null;
    void listen();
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
    if (!ORDER.some((r) => filled[r])) { const first = orderFor(filled, gen.melodyFirst)[0]; if (first !== role) goto(first); }
  }

  /** the choices in one line, on the button that folds them out */
  const summary = $derived([
    MOODS.find((m) => m.id === gen.mood)?.label,
    role ? shapes.find((s) => s.id === gen.shape[role])?.label : undefined,
    DENSITY.find((d) => d.v === gen.density)?.label,
  ].flatMap((x) => (x ? [tl(x)] : [])).join(' · '));

  /** What the candidate listens to, in words. */
  function fits(c: Cand): string {
    if (role === 'lead' && underMelody && !c.from.length) return tl('The melody: chords and bass will be found under it');
    if (role === 'beat' || !c.from.length) return tl('Sets the groove of the scene');
    if ((role === 'chords' || role === 'bass') && !c.from.includes('chords') && (c.from.includes('lead') || c.from.includes('bells')))
      return tl('Found under the melody');
    const names = c.from.filter((r) => r !== role).map((r) => tl(ROLE_LABEL[r]).toLowerCase());
    return names.length ? tl('Fits the {parts}', { parts: names.join(' · ') }) : tl('Sets the groove of the scene');
  }

  /** An empty clip gets the length of the longest part already in the scene, or eight bars. */
  function sceneBars(): number {
    const pt = project.patterns[scene];
    const lens = project.tracks.flatMap((_, t) => (pt.has[t] && !mine.includes(t) ? [Math.min(pt.trackLen[t] ?? pt.length, pt.length)] : []));
    return lens.length ? barsFor(Math.max(...lens)) : NEW_BARS;
  }
  // a length picked on the roll while a take is shown: a new take of that length
  $effect(() => {
    const w = gen.want;
    if (w && untrack(() => cand && cand.bars !== w)) untrack(() => make());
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

  let machine = $state(false);
  function openMachine() { if (listening) hush(); machine = true; }

  let stepsEl: HTMLDivElement | undefined = $state();
  onMount(() => {
    stepsEl?.querySelector<HTMLElement>('.cur')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    gen.want = null;
    gen.piece = null;
    if (role && !written) make();
    else if (engine.previewing) void listen();
  });
  onDestroy(() => {
    gen.want = null;
    gen.piece = null;
    if (leaving) return; // the next clip's generator is up already
    engine.stopPreview();
    ghost = null;
  });
</script>

<div class="gen" aria-label={developing ? tl('Develop') : tl('Generate')}>
  <!-- Develop needs the room for its tools; "Next" and the tabs above still lead to the other parts -->
  {#if !developing}
  <div class="steps" bind:this={stepsEl} role="group" aria-label={tl('Parts of the track')}>
    {#each order as r, i (r)}
      {@const c = colOf(r)}
      <button class="step" class:cur={r === role} class:done={filled[r]} aria-current={r === role ? 'step' : undefined} disabled={!c && !canAdd}
        style:--c={c ? `var(--clip-${c.color % 14})` : 'var(--text-3)'} onclick={() => r !== role && goto(r)}>
        <span class="dot">{#if filled[r]}✓{:else}{i + 1}{/if}</span>
        <KindIcon kind={ROLE_KIND[r]} size={16} />
        <span class="nm">{tl(ROLE_LABEL[r])}</span>
      </button>
    {/each}
    <button class="order" class:sel={underMelody} aria-pressed={underMelody} disabled={underMelody && !gen.melodyFirst}
      title={underMelody ? tl('Chords and bass are found under the melody') : tl('Start with the melody; chords and bass are found under it')}
      onclick={toggleOrder}>♪ {tl('Melody first')}</button>
  </div>
  {/if}

  {#if developing}
    <div class="act">
      <button class="roll" onclick={newClip} aria-label={tl('New clip')}><Icon name="spark" size={18} /> <span class="t">{tl('New clip')}</span></button>
      {#if role}
        <button class="roll" onclick={() => make(false, 'similar')} aria-label={tl('Similar')} title={tl('A small change to the clip')}><span class="approx" aria-hidden="true">≈</span></button>
      {/if}
      {#if chain.length}
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
      {/if}
      {#if role && next}
        <button class="keep" onclick={() => goto(next)} disabled={!colOf(next) && !canAdd}>{tl('Next: {part}', { part: tl(ROLE_LABEL[next]) })} ›</button>
      {/if}
    </div>
    {#if gen.piece && role}
      <div class="act">
        <button class="roll wide" onclick={() => make()}><Icon name="dice" size={18} /> {tl('Roll the piece {at}', { at: pieceName(gen.piece) })}</button>
        <button class="ic" onclick={() => (gen.piece = null)} aria-label={tl('Whole clip again')}><Icon name="close" size={18} /></button>
      </div>
    {/if}
    <div class="develop">
      {#if col.tracks.length > 1}
        <div class="which" role="group" aria-label={tl('Drums')}>
          {#if role === 'beat'}<button onclick={openMachine}>▦ {tl('Drum machine')}</button>{/if}
          {#each col.tracks as t (t)}
            <button class:sel={t === devTrack} aria-pressed={t === devTrack} onclick={() => (devPick = t)}>{tl(project.tracks[t].name)}</button>
          {/each}
        </div>
      {/if}
      <DevelopTools {project} {store} track={devTrack} bare />
    </div>
  {:else if role}
    <div class="act">
      {#if cand}
        <button class="roll" onclick={() => make(true)} aria-label={gen.piece ? tl('The piece') : tl('Another')}><Icon name="dice" size={18} /> <span class="t">{gen.piece ? tl('The piece') : tl('Another')}</span></button>
        <button class="roll" onclick={() => make(true, 'similar')} aria-label={tl('Similar')} title={tl('A small change to this take')}><span class="approx" aria-hidden="true">≈</span> <span class="t">{tl('Similar')}</span></button>
        <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
          <Icon name={listening ? 'stop' : 'play'} size={18} />
        </button>
        <button class="keep" onclick={keep}>{tl('Use')}</button>
      {:else}
        <button class="roll wide" onclick={() => make()}><Icon name="spark" size={18} /> {tl('Generate {part}', { part: tl(ROLE_LABEL[role]).toLowerCase() })}</button>
      {/if}
    </div>
    <div class="act">
      {#if cand}
        <button class="ic" onclick={() => browse(-1)} disabled={at >= history.length - 1} aria-label={tl('Previous take')}><Icon name="left" size={18} /></button>
        <button class="ic" onclick={() => browse(1)} disabled={at <= 0} aria-label={tl('Next take')}><Icon name="right" size={18} /></button>
      {/if}
      <button class="sum" aria-expanded={gen.tune} aria-controls="gen-tune" onclick={() => (gen.tune = !gen.tune)}>
        <span>{summary}</span><Icon name={gen.tune ? 'up' : 'caret-down'} size={16} />
      </button>
      {#if cand}
        <button class="ic" onclick={discard} aria-label={tl('Discard')}><Icon name="close" size={18} /></button>
      {/if}
    </div>
    {#if role === 'beat'}
      <div class="chips" role="group" aria-label={tl('Rhythm')}>
        <button onclick={openMachine}>▦ {tl('Drum machine')}</button>
        {#each shapes as s (s.id)}
          <button class:sel={gen.shape.beat === s.id} aria-pressed={gen.shape.beat === s.id} title={s.hint ? tl(s.hint) : undefined} onclick={() => setShape(s.id)}>{tl(s.label)}</button>
        {/each}
      </div>
    {/if}
    {#if gen.tune}
    <div class="tune" id="gen-tune">
    <div class="chips" role="group" aria-label={tl('Mood')}>
      {#each MOODS as m (m.id)}
        <button class:sel={gen.mood === m.id} aria-pressed={gen.mood === m.id} title={tl(MOOD_DEFS[m.id as MoodId].hint)} onclick={() => setMood(m.id as MoodId)}>{tl(m.label)}</button>
      {/each}
    </div>
    <div class="opts">
      {#if role !== 'beat'}
        <select aria-label={tl('Shape')} value={gen.shape[role]} onchange={(e) => setShape(e.currentTarget.value)}>
          {#each shapes as s (s.id)}<option value={s.id}>{tl(s.label)}</option>{/each}
        </select>
      {/if}
      <div class="seg" role="group" aria-label={tl('Density')}>
        {#each DENSITY as d}
          <button class:sel={gen.density === d.v} aria-pressed={gen.density === d.v} onclick={() => setDensity(d.v)}>{tl(d.label)}</button>
        {/each}
      </div>
      <Help article="generate-phone" />
    </div>
    </div>
    {/if}
    <p class="cap" title={cand ? fits(cand) : undefined}>
      {#if cand}
        {#if cand.mode === 'similar'}{tl('A small change to the take')}{:else if cand.mode === 'piece' && gen.piece}{tl('Only {at} is new', { at: pieceName(gen.piece) })}{:else}{fits(cand)}{/if}{#if cand.good.length}{' · '}{tl('Picked for: {why}', { why: cand.good.map((g) => tl(TERM_LABELS[g])).join(', ') })}{/if}
      {:else}{tl('A dashed line on the roll is a take: listen, roll again, use it.')}{/if}
    </p>
    {#if gen.piece}
      <button class="piece" onclick={() => (gen.piece = null)} aria-label={tl('Whole clip again')}>{tl('Piece {at}', { at: pieceName(gen.piece) })} ✕</button>
    {:else if cand && role !== 'beat'}
      <!-- the beat has the rhythms in this room, so the kick row stays in sight -->
      <p class="cap tip">↔ {tl('Drag the ruler to change a piece')}</p>
    {/if}
  {:else}
    <p class="cap">{tl('Audio tracks are not generated. Pick a part above.')}</p>
  {/if}
</div>

{#if machine}
  <Sheet title={tl('Drum machine')} onClose={() => (machine = false)}><DrumPanel {project} {store} {engine} {scene} onDone={(s) => { machine = false; cand = null; ghost = null; if (s !== scene) onScene(s); }} /></Sheet>
{/if}

<style>
  .gen { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; background: var(--surface-1); border-top: 1px solid var(--surface-0); }
  .steps { display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .steps::-webkit-scrollbar { display: none; }
  .step { flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 44px; padding: 0 6px; font-size: var(--fs-caption); background: transparent; border-color: transparent; color: var(--text-2); }
  .step.cur { color: var(--text-1); background: var(--surface-2); box-shadow: inset 0 -2px 0 var(--c); }
  .step .dot { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; font-size: 11px; border: 1px solid currentColor; }
  .step.done .dot { background: var(--c); border-color: var(--c); color: var(--surface-0); }
  .step :global(svg) { color: var(--c); }
  @media (max-width: 380px) { .step .nm, .act .roll .t { display: none; } }
  .order { flex: 0 0 auto; min-height: 44px; padding: 0 10px; margin-left: 4px; font-size: var(--fs-caption); white-space: nowrap; background: var(--surface-2); border-color: transparent; color: var(--text-2); }
  .order:disabled { opacity: 1; }
  .roll { white-space: nowrap; }
  .approx { font-size: 20px; line-height: 1; }
  .piece { align-self: flex-start; min-height: 44px; padding: 0 12px; font-size: var(--fs-label); background: color-mix(in srgb, var(--accent) 18%, var(--surface-2)); border-color: transparent; }
  @media (max-height: 600px) { .tip { display: none; } }
  .sum { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px; font-size: var(--fs-label); background: var(--surface-2); border-color: transparent; }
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
  .which { display: flex; overflow-x: auto; scrollbar-width: none; gap: 4px; padding-bottom: 6px; }
  .which button { flex: 0 0 auto; min-height: 44px; padding: 0 10px; font-size: var(--fs-label); }
  .which .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .develop { max-height: max(108px, 17dvh); overflow-y: auto; overscroll-behavior: contain; }
  .cap { margin: 0; font-size: var(--fs-label); color: var(--text-2); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
</style>
