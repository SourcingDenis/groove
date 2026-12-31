<script lang="ts">
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import { onDestroy, tick } from 'svelte';
  import { barsText, tl } from '../i18n.svelte';
  import { MOOD_DEFS, MOODS, newSeed, STYLES, stepsOn, type DrumHits, type GenHit, type MoodId, type PartKind } from '../lab/generate';
  import { pickScene } from '../lab/scene';
  import { rollKept } from '../lab/similar';
  import { pitchClassName, SCALES } from '../notes';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import { holdsNotes, newClipScene } from '../engine/sequencer';
  import { gatherBeat, spreadBeat } from '../lab/kit';
  import { BARS, genTracks, loopOf, nextRole, repeatHits, ROLE_LABEL, roleOf } from '../lab/build';
  import { filledRoles, roleTracks, sceneBars } from '../lab/guide';
  import { gen } from './simple/gen.svelte';
  import { notify } from './toast.svelte';
  import Slider from './Slider.svelte';
  import { trackColor } from './color';
  import AcidPanel from './AcidPanel.svelte';
  import DrumPanel from './DrumPanel.svelte';
  import { sceneContext, type Role } from '../lab/build';
  import { rankPart, TERM_LABELS, type Features, type Part as CPart } from '../lab/critic';
  import { passedOver, shown, shownLately, tasteOf, wrote } from './critic.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    selected: number;
    /** show the acid critic; the Generate sheet has it, the Sound page does not */
    acid?: boolean;
    /** the slot holds notes already: take the person to Develop on this track */
    onDevelop?: (track: number) => void;
    /** go to another track: with it, a written part leads on to the next one */
    onTrack?: (track: number) => void;
    /** build the rest in the step-by-step guide */
    onGuide?: () => void;
  }
  let { project, store, engine, selected, acid = true, onDevelop, onTrack, onGuide }: Props = $props();

  interface Part { kind: PartKind; track: number; hits: GenHit[] }
  /** a part the critic picked: what it needs to learn from it */
  interface Pick { role: Role; tracks: number[]; part: CPart; features: Features; taught?: boolean }
  interface Cand {
    id: number;
    scene: boolean;
    bars: number;
    seed: number;
    /** what each line would write, and on which track */
    parts: Part[];
    note: string;
    critics: Pick[];
  }

  const track = $derived(project.tracks[selected]);
  const isDrum = $derived(['kick', 'snare', 'hat'].includes(track.kind));
  const kind = $derived<PartKind>(isDrum ? 'drums' : track.kind === 'bass' ? 'bass' : track.kind === 'chord' ? 'chords' : 'melody');
  const styles = $derived(STYLES[kind]);
  const firstOf = (kinds: string[]) => project.tracks.findIndex((t) => kinds.includes(t.kind));

  // mood, shapes and density are shared with the phone's generator and the guide: a project started in a style goes on in it
  const role = $derived(roleOf(track.kind));
  const melodyRole = $derived<Role>(role === 'bells' ? 'bells' : 'lead');
  const styleOf = $derived<Record<PartKind, string>>({ bass: gen.shape.bass, melody: gen.shape[melodyRole], chords: gen.shape.chords, drums: gen.shape.beat });
  function setStyle(k: PartKind, id: string) {
    gen.shape[k === 'drums' ? 'beat' : k === 'melody' ? melodyRole : k] = id;
  }
  const mood = $derived(gen.mood);
  const moodLabel = $derived(tl(MOOD_DEFS[mood].label));
  const styleHint = $derived(styles.find((s) => s.id === styleOf[kind])?.hint);
  // a new part is as long as the parts already in the scene
  // svelte-ignore state_referenced_locally
  let bars = $state<number>(sceneBars(project, project.current));
  const density = $derived(gen.density);
  let seed = $state(newSeed());
  let note = $state('');
  let cand = $state<Cand | null>(null);
  let history = $state<Cand[]>([]);
  let previewing = $state(false);
  let withDrums = $state(true);
  let locked = $state<Record<PartKind, boolean>>({ chords: false, bass: false, melody: false, drums: false });
  let counter = 0;
  let machine = $state(false);
  // bars of the take on screen that rolling leaves alone
  let kept = $state<number[]>([]);

  const style = $derived(styleOf[kind]);
  const writes = $derived(cand ? cand.parts.map((p) => ({ track: p.track, hits: p.hits })) : []);
  const KIND_OF: Record<Role, PartKind> = { beat: 'drums', bass: 'bass', chords: 'chords', lead: 'melody', bells: 'melody' };
  const KINDS: { id: PartKind; label: string }[] = [
    { id: 'drums', label: 'Drums' },
    { id: 'chords', label: 'Chords' },
    { id: 'bass', label: 'Bass' },
    { id: 'melody', label: 'Melody' },
  ];


  function keyText() {
    const k = project.key.scale === 'chromatic' ? { root: project.key.root, scale: 'minor' } : project.key;
    return `${pitchClassName(k.root)} ${tl(SCALES[k.scale as keyof typeof SCALES].label)}`;
  }

  /** A drum set over the channels of the kit; a drum it leaves out gets no clip. */
  const drumParts = (d: DrumHits): Part[] => spreadBeat(project, d).map((w) => ({ kind: 'drums', ...w }));

  /** Builds a candidate from the clip's kick and chords and starts hearing it; nothing is written yet. */
  function make(scene: boolean, roll: boolean) {
    const nowRole: Role = kind === 'drums' ? 'beat' : kind === 'bass' ? 'bass' : kind === 'chords' ? 'chords' : track.kind === 'bell' ? 'bells' : 'lead';
    // the take whose kept bars go on into the next one
    const from = roll && !scene && kept.length && cand && !cand.scene && cand.bars === bars && cand.critics[0]?.role === nowRole
      && cand.parts.every((p) => (nowRole === 'beat' ? p.kind === 'drums' : p.track === selected)) ? cand : null;
    if (from && kept.length >= bars) { note = tl('Every bar is kept: free one to roll it.'); return; }
    if (!from) kept = [];
    // rolling past a take the critic picked tells it a little; a locked line is not rolled past, nor one with kept bars
    if (roll && !from) for (const x of cand?.critics ?? []) {
      if (x.taught || (cand!.scene && scene && locked[KIND_OF[x.role]])) continue;
      passedOver(x.role, x.features);
      x.taught = true;
    }
    if (roll) seed = newSeed();
    const pt = project.patterns[project.current];
    const kickTrack = firstOf(['kick']);
    const kickSteps = kickTrack >= 0 && pt.has[kickTrack] ? stepsOn(pt.steps[kickTrack]) : undefined;
    const key = $state.snapshot(project.key);
    let c: Cand;
    if (scene) {
      // a locked kind keeps the lines of the candidate on screen
      const keep: Partial<Record<Role, CPart>> = {};
      const kept: Pick[] = [];
      if (cand?.scene) {
        for (const [k, r] of [['chords', 'chords'], ['bass', 'bass'], ['melody', 'lead']] as const) {
          const part = cand.parts.find((p) => p.kind === k);
          if (locked[k] && part) keep[r] = part.hits;
        }
        const dr = cand.parts.filter((p) => p.kind === 'drums');
        if (locked.drums && dr.length) {
          keep.beat = gatherBeat(project, dr.map((p) => p.track), (t) => dr.find((p) => p.track === t)?.hits ?? []);
        }
        kept.push(...cand.critics.filter((x) => keep[x.role]));
      }
      const useDrums = withDrums && firstOf(['kick', 'snare', 'hat']) >= 0;
      const lines = [['chords', 'chords', 'chord'], ['bass', 'bass', 'bass'], ['lead', 'melody', 'lead']] as const;
      const roles: Role[] = [...(useDrums ? (['beat'] as const) : []), ...lines.filter(([, , t]) => firstOf([t]) >= 0).map(([r]) => r)];
      // each part is picked by the critic for the ones before it, the locked lines first
      const r = pickScene({ key, mood, bars, density, seed, kickSteps, styles: $state.snapshot(gen.shape) }, roles, keep, tasteOf);
      for (const x of r.picks) shown(x.role, x.part);
      const parts: Part[] = [];
      if (r.parts.beat) parts.push(...drumParts(r.parts.beat as DrumHits));
      for (const [role, k, t] of lines) {
        const track = firstOf([t]);
        if (track >= 0 && r.parts[role]) parts.push({ kind: k, track, hits: r.parts[role] as GenHit[] });
      }
      if (!parts.length) { note = tl('This project has no bass, lead or chord track.'); return; }
      const tracksOf = (role: Role) => parts.filter((p) => p.kind === KIND_OF[role]).map((p) => p.track);
      const critics = [...kept, ...r.picks.map((x) => ({ ...x, tracks: tracksOf(x.role) }))];
      c = { id: ++counter, scene: true, bars, seed, parts, critics, note: tl('Scene · {mood} · {key} · {bars} · seed {seed}', { mood: moodLabel, key: keyText(), bars: barsText(bars), seed }) };
    } else {
      // the critic hears 120 takes from this seed, as many from the phrase library and, for a line, as many walked from counted habits, and keeps the one that fits the scene, the mood and your taste
      const role = nowRole;
      const tracks = role === 'beat' ? genTracks(project, selected) : [selected];
      const ctx = sceneContext(project, project.current, bars, tracks);
      const take = () => rankPart(role, { key, mood, bars, density, seed, style }, ctx, tasteOf(role), 120, 1)[0];
      // a seed gives the same take whenever it is typed in, so a roll that lands on one shown lately takes another seed
      let fresh = from ? undefined : take();
      if (roll) for (let i = 0; i < 4 && fresh && shownLately(role, fresh.part); i++) { seed = newSeed(); fresh = take(); }
      const o = { key, mood, bars, density, seed, style };
      const best = from
        ? rollKept({ role, source: $state.snapshot(from.critics[0].part) as CPart, o, ctx, taste: tasteOf(role), kept: [...kept], count: 120, keep: 1 })[0]
        : fresh;
      if (!best) { note = tl('Nothing to write for this track.'); return; }
      shown(role, best.part);
      const why = best.scored.good.length ? ` · ${tl('Picked for: {why}', { why: best.scored.good.map((g) => tl(TERM_LABELS[g])).join(', ') })}` : '';
      const critic = { role, tracks, part: best.part, features: best.features };
      if (role === 'beat') {
        const parts = drumParts(best.part as DrumHits);
        critic.tracks = parts.map((p) => p.track);
        c = { id: ++counter, scene: false, bars, seed, parts, critics: [critic], note: tl('Drums · {mood} · {bars} · seed {seed}', { mood: moodLabel, bars: barsText(bars), seed }) + why };
      } else {
        const hits = best.part as GenHit[];
        c = { id: ++counter, scene: false, bars, seed, parts: [{ kind, track: selected, hits }], critics: [critic], note: tl('{mood} · {key} · {bars} · {n} notes · seed {seed}', { mood: moodLabel, key: keyText(), bars: barsText(bars), n: hits.length, seed }) + why };
      }
    }
    show(c);
    history = [c, ...history.filter((h) => h.id !== c.id)].slice(0, 8);
  }

  function show(c: Cand) {
    cand = c;
    note = c.note;
    void play();
  }

  /** where Use puts the take: this scene when its slots are empty, else the next with room */
  const target = $derived(cand ? newClipScene(project, cand.parts.map((p) => p.track), project.current) : -1);
  /** a single part is heard over the parts its scene has already; off: alone */
  let together = $state(true);
  const under = $derived(!cand || cand.scene || target !== project.current ? []
    : project.tracks.flatMap((_, t) => (holdsNotes(project.patterns[project.current], t) && !cand!.parts.some((x) => x.track === t) ? [t] : [])));

  async function play() {
    if (!cand) return;
    const over = together && under.length > 0;
    previewing = true;
    engine.onPreviewEnd = () => (previewing = false);
    if (!over) { await engine.previewPhrase(writes, cand.bars, true); return; }
    const c = cand;
    const base = loopOf(project, project.current, under, c.bars);
    await engine.previewPhrase([...base.parts, ...writes.map((w) => ({ track: w.track, hits: repeatHits(w.hits, c.bars, base.bars) }))], base.bars, true, true);
  }

  function stop() {
    engine.stopPreview();
    previewing = false;
  }

  // Generate makes new clips. A slot that holds notes is for Develop, unless a take is already on screen.
  const mine = $derived(genTracks(project, selected));
  const taken = $derived(mine.some((t) => holdsNotes(project.patterns[project.current], t)));
  const freeScene = $derived(newClipScene(project, mine, project.current));

  /** Writes the candidate into new clips, never over notes: one undo step. */
  function use() {
    if (!cand) return;
    const scene = target;
    if (scene < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    stop();
    const tracks = writes.map((w) => w.track);
    store.setPhrase(scene, cand.bars, writes);
    for (const x of cand.critics) wrote(x.role, scene, x.tracks, $state.snapshot(x.part) as CPart, $state.snapshot(x.features));
    if (scene !== project.current) store.selectPattern(scene);
    engine.joinScene(tracks, scene);
    note = tl('Written to a new clip in scene {n}. Undo removes it.', { n: scene + 1 });
    cand = null;
    kept = [];
  }

  // one part after another: the next one this scene lacks and the project has an instrument for
  const filled = $derived(filledRoles(project, project.current));
  const next = $derived.by(() => {
    if (!role) return null;
    const missing = Object.fromEntries(Object.entries(filled).map(([r, on]) => [r, on || !roleTracks(project, r as Role).length])) as Record<Role, boolean>;
    return nextRole(missing, role);
  });
  async function goNext() {
    if (!next || !onTrack) return;
    onTrack(roleTracks(project, next)[0]);
    await tick();
    bars = sceneBars(project, project.current);
    make(false, true);
  }

  onDestroy(() => engine.stopPreview());

  const cells = $derived(cand ? cand.bars * 16 : 0);
  const rowOf = (hits: GenHit[]) => Array.from({ length: cells }, (_, i) => hits.some((h) => h.step === i));
  const hasKind = (k: PartKind) => !!cand?.parts.some((p) => p.kind === k);
  import Hint from './Hint.svelte';
</script>

<div class="gen" style:--c={trackColor(track)}>
  {#if taken && !cand}
    <p class="taken">{tl('This clip already has notes. Develop it, or generate into a new clip.')}</p>
    {#if next && onTrack}<button class="go" onclick={() => void goNext()}>{tl('Next: {part}', { part: tl(ROLE_LABEL[next]) })} ›</button>{/if}
    <div class="seg">
      {#if onDevelop}<button class:go={!(next && onTrack)} onclick={() => onDevelop(selected)}>{tl('Develop')}</button>{/if}
      <button disabled={freeScene < 0} onclick={() => { note = ''; store.selectPattern(freeScene); }}>{freeScene < 0 ? tl('No empty slots') : tl('New clip in scene {n}', { n: freeScene + 1 })}</button>
    </div>
    {#if note}<p class="note" role="status">{note}</p>{/if}
  {:else}
  {#if onGuide}<button class="guide-link" onclick={onGuide}><Icon name="spark" /> {tl('Continue step by step')}</button>{/if}
  <Hint id="generate" text="Roll a line, press ▶ to hear it in your sound, and Use to put it in a new clip. Undo takes it back." />
  <Help article="generate" text={tl('Try a line first: it plays over the parts this scene has already. Use puts it in a new clip, never over your notes.')} />

  <div class="seg moods" role="group" aria-label={tl('Mood')}>
    {#each MOODS as md (md.id)}
      <button class:sel={mood === md.id} aria-pressed={mood === md.id} onclick={() => (gen.mood = md.id as MoodId)}>{tl(md.label)}</button>
    {/each}
  </div>
  <Help article="moods" text={tl(MOOD_DEFS[mood].hint)} />
  <div class="seg rhythms" role="group" aria-label={isDrum ? tl('Rhythm') : tl('Shape')}>
    {#each styles as s (s.id)}
      <button class:sel={style === s.id} aria-pressed={style === s.id} onclick={() => setStyle(kind, s.id)}>{tl(s.label)}</button>
    {/each}
  </div>
  {#if styleHint}<Help article="shapes" text={tl(styleHint)} />{/if}
  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each BARS as n}
      <button class:sel={bars === n} aria-pressed={bars === n} onclick={() => (bars = n)}>{barsText(n)}</button>
    {/each}
  </div>
  <Slider label={tl('Density')} value={density} reset={0.6} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => (gen.density = v)} />

  <div class="seg">
    <button class="go" onclick={() => make(false, false)}>{tl('Generate')}</button>
    <button onclick={() => make(false, true)}><Icon name="dice" /> {tl('Roll again')}</button>
  </div>
  <div class="seg">
    <button class="go" onclick={() => make(true, false)}>{tl('Generate all: bass + melody + chords')}</button>
    <button onclick={() => make(true, true)}><Icon name="dice" /> {tl('Roll all')}</button>
  </div>
  <label class="inc"><input type="checkbox" bind:checked={withDrums} /> {tl('Include drums in Generate all')}</label>
  {#if withDrums && !isDrum}
    <label class="inc">{tl('Rhythm')}
      <select value={styleOf.drums} onchange={(e) => setStyle('drums', e.currentTarget.value)}>
        {#each STYLES.drums as s (s.id)}<option value={s.id}>{tl(s.label)}</option>{/each}
      </select>
    </label>
  {/if}
  <Help article="generate-all" text={tl('Everything fits together in one mood: one progression, the bass plays its roots or holds a pedal, the melody leans on its notes. Shapes set to Auto are picked by the mood and the seed.')} />

  {#if cand}
    <div class="cand" role="group" aria-label={tl('Candidate')}>
      {#each cand.parts as w (w.track)}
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
            {#if hasKind(k.id)}
              <button class:sel={locked[k.id]} aria-pressed={locked[k.id]} onclick={() => (locked[k.id] = !locked[k.id])}><Icon name={locked[k.id] ? 'lock' : 'unlock'} /> {tl(k.label)}</button>
            {/if}
          {/each}
        </div>
      {/if}
      {#if !cand.scene && cand.bars > 1}
        <div class="seg bars" role="group" aria-label={tl('Keep bars')}>
          <span class="who">{tl('Keep bars')}</span>
          {#each Array.from({ length: cand.bars }, (_, b) => b) as b}
            <button class:sel={kept.includes(b)} aria-pressed={kept.includes(b)} onclick={() => (kept = kept.includes(b) ? kept.filter((x) => x !== b) : [...kept, b])}>{b + 1}</button>
          {/each}
        </div>
        {#if kept.length}<button onclick={() => make(false, true)}><Icon name="dice" /> {tl('Roll the other bars')}</button>{/if}
      {/if}
      <div class="seg">
        <button onclick={() => (previewing ? stop() : void play())}>{#if previewing}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="play" /> {tl('Preview')}{/if}</button>
        <button class="go" onclick={use}>{target >= 0 && target !== project.current ? tl('Use in scene {n}', { n: target + 1 }) : tl('Use')}</button>
      </div>
    </div>
  {/if}

  {#if history.length > 1}
    <div class="hist" role="group" aria-label={tl('Earlier tries')}>
      {#each history as h (h.id)}
        <button class:sel={cand?.id === h.id} aria-pressed={cand?.id === h.id} onclick={() => { kept = []; show(h); }}><Icon name={h.scene ? 'diamond' : 'diamond-open'} size={12} /> {h.seed}</button>
      {/each}
    </div>
  {/if}

  {#if cand && under.length}
    <label class="inc"><input type="checkbox" checked={together} onchange={(e) => { together = e.currentTarget.checked; if (previewing) void play(); }} /> {tl('Hear it with the other parts')}</label>
  {/if}

  <label class="seed">{tl('Seed')}
    <input type="number" min="0" max="999999" value={seed} aria-label={tl('Seed')} onchange={(e) => (seed = Math.max(0, Math.floor(+e.currentTarget.value || 0)))} />
  </label>
  {#if note}<p class="note" role="status">{note}</p>{/if}

  {#if acid && (track.kind === 'bass' || track.kind === 'lead')}
    <details class="acid-box">
      <summary>{tl('Acid line: the critic picks 3 of 500')}</summary>
      <AcidPanel {project} {store} {engine} {selected} />
    </details>
  {/if}
  {/if}
  <!-- it writes new clips only, so a slot with notes does not hide it -->
  {#if isDrum}
    <details class="acid-box" bind:open={machine} ontoggle={() => stop()}>
      <summary>{tl('Drum machine: a groove with variations')}</summary>
      {#if machine}<DrumPanel {project} {store} {engine} />{/if}
    </details>
  {/if}
</div>

<style>
  .acid-box { border-top: 1px solid var(--border); padding-top: 6px; }
  .gen { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
  .taken { margin: 0; font-size: var(--fs-body); }
  .note { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .note { color: var(--on); }
  .seg { flex-wrap: wrap; }
  .rhythms button { flex: 1 1 auto; }
  .bars .who { align-self: center; width: auto; padding: 0 6px; }
  .bars button { flex: 1; min-width: 0; padding: 0; }
  .inc select { flex: 1; min-width: 0; }
  .moods button { flex: 1 1 30%; }
  .go { background: var(--on); color: var(--on-text); }
  .seed { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); }
  .seed input { width: 110px; padding: 0 10px; }
  .cand { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: var(--r-ctl); background: var(--surface-2); --key: var(--surface-3); }
  .lane { display: flex; align-items: center; gap: 8px; }
  .who { width: 56px; flex: none; font-size: var(--fs-label); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .strip { flex: 1; display: grid; gap: 1px; height: 18px; }
  .strip span { background: var(--well); border-radius: 1px; }
  .strip span.beat { background: var(--surface-3); }
  .strip span.on { background: var(--c, var(--text-1)); }
  .inc { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  .hist { display: flex; gap: 4px; flex-wrap: wrap; }
  .hist button { padding: 0 10px; font-size: var(--fs-label); }
</style>
