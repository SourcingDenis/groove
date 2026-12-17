<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tl } from '../i18n.svelte';
  import { chordsFromSteps, DEFAULT_MOOD, generate, generateDialogue, generateDrums, generateScene, MOOD_DEFS, MOODS, newSeed, STYLES, stepsOn, type DrumHits, type GenHit, type GenKind, type MoodId, type PartKind } from '../lab/generate';
  import { RANGE } from '../lab/phrase';
  import { varyPart, type VaryKind } from '../lab/vary';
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

  interface Part { kind: PartKind; track: number; hits: GenHit[] }
  interface Cand {
    id: number;
    scene: boolean;
    bars: number;
    seed: number;
    /** what each line would write, and on which track */
    parts: Part[];
    note: string;
    /** set on a variation of another candidate: ≈ similar, + more complex, − simpler */
    tag?: string;
  }

  const track = $derived(project.tracks[selected]);
  const isDrum = $derived(['kick', 'snare', 'hat'].includes(track.kind));
  const kind = $derived<PartKind>(isDrum ? 'drums' : track.kind === 'bass' ? 'bass' : track.kind === 'chord' ? 'chords' : 'melody');
  const styles = $derived(STYLES[kind]);
  const firstOf = (kinds: string[]) => project.tracks.findIndex((t) => kinds.includes(t.kind));

  let styleOf = $state<Record<PartKind, string>>({ bass: 'auto', melody: 'auto', chords: 'auto', drums: 'auto' });
  let mood = $state<MoodId>(DEFAULT_MOOD);
  const moodLabel = $derived(tl(MOOD_DEFS[mood].label));
  const styleHint = $derived(styles.find((s) => s.id === styleOf[kind])?.hint);
  let bars = $state(2);
  let density = $state(0.6);
  let seed = $state(newSeed());
  let note = $state('');
  let cand = $state<Cand | null>(null);
  let history = $state<Cand[]>([]);
  let previewing = $state(false);
  let withDrums = $state(true);
  let locked = $state<Record<PartKind, boolean>>({ chords: false, bass: false, melody: false, drums: false });
  let counter = 0;

  const style = $derived(styleOf[kind]);
  const writes = $derived(cand ? cand.parts.map((p) => ({ track: p.track, hits: p.hits })) : []);
  const KINDS: { id: PartKind; label: string }[] = [
    { id: 'drums', label: 'Drums' },
    { id: 'chords', label: 'Chords' },
    { id: 'bass', label: 'Bass' },
    { id: 'melody', label: 'Melody' },
  ];

  const barsText = (n: number) => (n === 1 ? tl('1 bar') : tl('{n} bars', { n }));

  function keyText() {
    const k = project.key.scale === 'chromatic' ? { root: project.key.root, scale: 'minor' } : project.key;
    return `${pitchClassName(k.root)} ${tl(SCALES[k.scale as keyof typeof SCALES].label)}`;
  }

  /** The kick, snare and hat tracks of the project that a drum set can be written to. */
  function drumParts(d: DrumHits): Part[] {
    return (['kick', 'snare', 'hat'] as const).flatMap((k) => {
      const t = firstOf([k]);
      return t >= 0 ? [{ kind: 'drums' as const, track: t, hits: d[k] }] : [];
    });
  }

  /** Builds a candidate from the clip's kick and chords and starts hearing it; nothing is written yet. */
  function make(scene: boolean, roll: boolean) {
    if (roll) seed = newSeed();
    const pt = project.patterns[project.current];
    const kickTrack = firstOf(['kick']);
    const kickSteps = kickTrack >= 0 && pt.has[kickTrack] ? stepsOn(pt.steps[kickTrack]) : undefined;
    const key = $state.snapshot(project.key);
    let c: Cand;
    if (scene) {
      // a locked kind keeps the lines of the candidate on screen
      const keep: Partial<Record<GenKind, GenHit[]>> & { drums?: DrumHits } = {};
      if (cand?.scene) {
        for (const k of ['chords', 'bass', 'melody'] as const) {
          const part = cand.parts.find((p) => p.kind === k);
          if (locked[k] && part) keep[k] = part.hits;
        }
        const dr = cand.parts.filter((p) => p.kind === 'drums');
        if (locked.drums && dr.length) {
          const by = (k: string) => dr.find((p) => project.tracks[p.track].kind === k)?.hits ?? [];
          keep.drums = { kick: by('kick'), snare: by('snare'), hat: by('hat') };
        }
      }
      const useDrums = withDrums && firstOf(['kick', 'snare', 'hat']) >= 0;
      const r = generateScene({ key, bars, density, seed, kickSteps, mood }, { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord }, keep, useDrums);
      const parts: Part[] = [];
      if (r.drums) parts.push(...drumParts(r.drums));
      const add = (k: GenKind, kinds: string[], hits: GenHit[]) => { const t = firstOf(kinds); if (t >= 0) parts.push({ kind: k, track: t, hits }); };
      add('chords', ['chord'], r.chords);
      add('bass', ['bass'], r.bass);
      add('melody', ['lead'], r.melody);
      if (!parts.length) { note = tl('This project has no bass, lead or chord track.'); return; }
      c = { id: ++counter, scene: true, bars, seed, parts, note: tl('Scene · {mood} · {key} · {bars} · seed {seed}', { mood: moodLabel, key: keyText(), bars: barsText(bars), seed }) };
    } else if (kind === 'drums') {
      const parts = drumParts(generateDrums({ bars, style, density, seed, mood }));
      c = { id: ++counter, scene: false, bars, seed, parts, note: tl('Drums · {mood} · {bars} · seed {seed}', { mood: moodLabel, bars: barsText(bars), seed }) };
    } else {
      const chordTrack = firstOf(['chord']);
      const chords = kind !== 'chords' && chordTrack >= 0 && pt.has[chordTrack] ? chordsFromSteps(pt.steps[chordTrack], bars) : undefined;
      const hits = generate(kind, {
        key,
        bars,
        style,
        mood,
        density,
        seed,
        range: RANGE[track.kind],
        kickSteps: kind === 'bass' ? kickSteps : undefined,
        chords: chords?.some((x) => x.length) ? chords : undefined,
        expressive: track.kind === 'bass' || track.kind === 'lead',
      });
      c = { id: ++counter, scene: false, bars, seed, parts: [{ kind, track: selected, hits }], note: tl('{mood} · {key} · {bars} · {n} notes · seed {seed}', { mood: moodLabel, key: keyText(), bars: barsText(bars), n: hits.length, seed }) };
    }
    show(c);
    history = [c, ...history.filter((h) => h.id !== c.id)].slice(0, 8);
  }

  /** Two phrases in call-and-response form: the call on one melodic track, the answer on another (or both on one). */
  function dialogue(roll: boolean) {
    if (roll) seed = newSeed();
    const melodic = project.tracks.flatMap((t, i) => (t.kind === 'lead' || t.kind === 'bell' ? [i] : []));
    if (!melodic.length) { note = tl('This project has no lead or bell track.'); return; }
    const callTrack = melodic.includes(selected) ? selected : (melodic.find((i) => project.tracks[i].kind === 'lead') ?? melodic[0]);
    const respTrack = melodic.find((i) => i !== callTrack && project.tracks[i].kind === 'bell') ?? melodic.find((i) => i !== callTrack) ?? callTrack;
    const pt = project.patterns[project.current];
    const chordTrack = firstOf(['chord']);
    const chords = chordTrack >= 0 && pt.has[chordTrack] ? chordsFromSteps(pt.steps[chordTrack], bars) : undefined;
    const key = $state.snapshot(project.key);
    const d = generateDialogue(
      { key, bars, mood, density, seed, style: styleOf.melody, chords: chords?.some((x) => x.length) ? chords : undefined, expressive: true },
      { call: RANGE[project.tracks[callTrack].kind], response: RANGE[project.tracks[respTrack].kind] },
    );
    const parts: Part[] = callTrack === respTrack
      ? [{ kind: 'melody', track: callTrack, hits: [...d.call, ...d.response].sort((a, b) => a.step - b.step) }]
      : [{ kind: 'melody', track: callTrack, hits: d.call }, { kind: 'melody', track: respTrack, hits: d.response }];
    const c: Cand = { id: ++counter, scene: false, bars, seed, parts, note: tl('Dialogue · {mood} · {key} · {bars} · seed {seed}', { mood: moodLabel, key: keyText(), bars: barsText(bars), seed }) };
    show(c);
    history = [c, ...history.filter((h) => h.id !== c.id)].slice(0, 8);
  }

  const TAGS: Record<VaryKind, string> = { similar: '≈', complicate: '+', simplify: '−' };

  /** A variation of the candidate on screen: the same lines nudged, enriched or thinned. Nothing is written until Use. */
  function vary(how: VaryKind) {
    if (!cand) return;
    const key = $state.snapshot(project.key);
    const vseed = (cand.seed * 31 + (counter + 1) * 7919) >>> 0;
    const parts = cand.parts.map((p) => {
      const tk = project.tracks[p.track].kind;
      const role = tk === 'kick' || tk === 'snare' || tk === 'hat' ? tk : undefined;
      return { ...p, hits: varyPart(p.kind, $state.snapshot(p.hits) as GenHit[], how, { key, mood, bars: cand!.bars, seed: vseed + p.track, range: RANGE[tk] ?? RANGE.lead, role }) };
    });
    const n = parts.reduce((s, p) => s + p.hits.length, 0);
    const was = cand.parts.reduce((s, p) => s + p.hits.length, 0);
    const what = how === 'similar' ? tl('Similar') : how === 'complicate' ? tl('More complex') : tl('Simpler');
    const c: Cand = { ...cand, id: ++counter, parts, tag: TAGS[how], note: tl('{what} · {was} → {n} notes · seed {seed}', { what, was, n, seed: cand.seed }) };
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
    await engine.previewPhrase(writes, cand.bars, true);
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
  const hasKind = (k: PartKind) => !!cand?.parts.some((p) => p.kind === k);
  import Hint from './Hint.svelte';
</script>

<div class="gen">
  <Hint id="generate" text="Roll a line, press ▶ to hear it in your sound, and Use to keep it. Undo takes it back." />
  <p class="hint">{tl('Try a line first: it plays through the track without touching the clip. Press Use to write it.')}</p>

  <div class="seg moods" role="group" aria-label={tl('Mood')}>
    {#each MOODS as md (md.id)}
      <button class:sel={mood === md.id} aria-pressed={mood === md.id} onclick={() => (mood = md.id as MoodId)}>{tl(md.label)}</button>
    {/each}
  </div>
  <p class="hint">{tl(MOOD_DEFS[mood].hint)}</p>
  <div class="seg" role="group" aria-label={tl('Shape')}>
    {#each styles as s (s.id)}
      <button class:sel={style === s.id} aria-pressed={style === s.id} onclick={() => (styleOf[kind] = s.id)}>{tl(s.label)}</button>
    {/each}
  </div>
  {#if styleHint}<p class="hint">{tl(styleHint)}</p>{/if}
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
  <div class="seg">
    <button class="go" onclick={() => dialogue(false)}>{tl('Dialogue: call + response')}</button>
    <button onclick={() => dialogue(true)}>{tl('🎲 Roll dialogue')}</button>
  </div>
  <p class="hint">{tl('Two phrases that talk to each other: the call on the lead, the answer on the bell (or both on one track), each silent while the other plays. The Melody shape picks how it answers: Call & response, Question & answer or Register answer; Auto chooses.')}</p>
  <label class="inc"><input type="checkbox" bind:checked={withDrums} /> {tl('Include drums in Generate all')}</label>
  <p class="hint">{tl('Everything fits together in one mood: one progression, the bass plays its roots or holds a pedal, the melody leans on its notes. Shapes set to Auto are picked by the mood and the seed.')}</p>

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
              <button class:sel={locked[k.id]} aria-pressed={locked[k.id]} onclick={() => (locked[k.id] = !locked[k.id])}>{locked[k.id] ? '🔒' : '🔓'} {tl(k.label)}</button>
            {/if}
          {/each}
        </div>
      {/if}
      <div class="seg" role="group" aria-label={tl('Variations')}>
        <button onclick={() => vary('similar')} title={tl('Nudge a few notes: the same idea, a little different')}>≈ {tl('Similar')}</button>
        <button onclick={() => vary('complicate')} title={tl('Add passing notes, splits, ghost notes and re-strikes')}>＋ {tl('More complex')}</button>
        <button onclick={() => vary('simplify')} title={tl('Take out the weakest notes')}>－ {tl('Simpler')}</button>
      </div>
      <div class="seg">
        <button onclick={() => (previewing ? stop() : void play())}>{previewing ? tl('■ Stop') : tl('▶ Preview')}</button>
        <button class="go" onclick={use}>{tl('Use')}</button>
      </div>
    </div>
  {/if}

  {#if history.length > 1}
    <div class="hist" role="group" aria-label={tl('Earlier tries')}>
      {#each history as h (h.id)}
        <button class:sel={cand?.id === h.id} aria-pressed={cand?.id === h.id} onclick={() => show(h)}>{h.scene ? '◆' : '◇'} {h.seed}{h.tag ?? ''}</button>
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
  .moods button { flex: 1 1 30%; }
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
  .inc { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  .hist { display: flex; gap: 4px; flex-wrap: wrap; }
  .hist button { min-height: var(--ctl); padding: 0 10px; font-size: var(--fs-label); }
  .hist .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
</style>
