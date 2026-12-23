<script lang="ts">
  import { newClipScene } from '../engine/sequencer';
  import { notifyUndo } from './toast.svelte';
  import Help from './Help.svelte';
  import Icon from './Icon.svelte';
  import Slider from './Slider.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { loadLedger, record, saveLedger, settle, type LedgerEntry } from '../lab/verdicts';
  import { tl } from '../i18n.svelte';
  import {
    acidFeatures, answerLine, fillLine, learn, learnFromLines, lineFromSteps, loadTaste, notesOfLine, POSITIONS, rankAcid, reduceToOne, saveTaste,
    shiftLine, TERM_LABELS, tileLine, varyLine, emptyTaste, type AcidContext, type AcidLoop, type AcidOptions, type Position, type Ranked, type Taste,
  } from '../lab/acid';
  import { mulberry32, newSeed, stepsOn, type GenHit } from '../lab/generate';
  import { RANGE } from '../lab/phrase';
  import type { Engine } from '../engine/engine';
  import type { Project } from '../model';
  import type { Store } from '../store/store';

  interface Props { project: Project; store: Store; engine: Engine; selected: number }
  let { project, store, engine, selected }: Props = $props();

  const track = $derived(project.tracks[selected]);
  const firstOf = (kinds: string[]) => project.tracks.findIndex((t) => kinds.includes(t.kind));

  let position = $state<Position>('build');
  let loop = $state<AcidLoop | 'auto'>(16);
  let bars = $state(1);
  let density = $state(0.6);
  let vocal = $state(false);
  let setSwing = $state(true);
  let taste = $state<Taste>(loadTaste());
  let ledger = $state<LedgerEntry[]>(loadLedger());
  let seed = $state(newSeed());
  let picks = $state<Ranked[]>([]);
  let active = $state(0);
  /** the hits on screen for each pick: variations replace them without touching the ranking */
  let shown = $state<GenHit[][]>([]);
  let previewing = $state(false);
  let note = $state('');
  let rng = mulberry32(1);

  const LOOPS: { id: AcidLoop | 'auto'; label: string }[] = [
    { id: 16, label: '16' },
    { id: 5, label: '5' },
    { id: 7, label: '7' },
    { id: 3, label: '3' },
    { id: 'auto', label: 'Auto' },
  ];
  const POSITION_LABEL: Record<Position, string> = { intro: 'Intro', build: 'Build', peak: 'Peak', break: 'Break' };

  /** What the line has to live with: tempo, the kick and hats of this scene, the bass when this is a lead. */
  function context(): AcidContext {
    const pt = project.patterns[project.current];
    const kt = firstOf(['kick']);
    const ht = firstOf(['hat']);
    const bt = track.kind === 'bass' ? -1 : firstOf(['bass']);
    const bass: GenHit[] | undefined = bt >= 0 && pt.has[bt]
      ? lineFromSteps(pt.steps[bt], pt.trackLen[bt], project.key.root)?.hits
      : undefined;
    return {
      bpm: project.bpm,
      position,
      vocal,
      kickSteps: kt >= 0 && pt.has[kt] ? stepsOn(pt.steps[kt]) : undefined,
      hatDensity: ht >= 0 && pt.has[ht] ? stepsOn(pt.steps[ht]).length / 16 : undefined,
      bass,
    };
  }
  const options = (ctx: AcidContext): AcidOptions => ({
    key: $state.snapshot(project.key),
    seed,
    bars,
    loop,
    density,
    range: RANGE[track.kind] ?? RANGE.bass,
    kickSteps: ctx.kickSteps,
  });

  function find() {
    stop();
    seed = newSeed();
    const ctx = context();
    picks = rankAcid(options(ctx), ctx, taste, 500, 3);
    shown = picks.map((p) => p.line.hits.map((h) => ({ ...h })));
    active = 0;
    rng = mulberry32(seed);
    note = tl('The best 3 of 500 for {pos}, {bpm} BPM.', { pos: tl(POSITION_LABEL[position]).toLowerCase(), bpm: Math.round(project.bpm) });
    if (picks.length) void play();
  }

  const cur = $derived(picks[active]);
  const hitsNow = $derived(shown[active] ?? []);
  const span = $derived(cur ? Math.max(16, cur.line.loop === 16 ? cur.line.total : 16) : 16);

  async function play() {
    if (!cur) return;
    previewing = true;
    engine.onPreviewEnd = () => (previewing = false);
    const tiled = tileLine(hitsNow, cur.line.loop, span);
    await engine.previewPhrase([{ track: selected, hits: tiled }], span / 16, true);
  }
  function stop() {
    engine.stopPreview();
    previewing = false;
  }
  onDestroy(() => engine.stopPreview());

  function remember(next: Taste) {
    taste = next;
    saveTaste(next);
  }

  /** Looks at the lines written earlier: what stayed, what was edited and what was removed teaches the critic. */
  function judgeLedger() {
    if (!ledger.length) return;
    const r = settle(taste, $state.snapshot(ledger), $state.snapshot(project), Date.now());
    const n = r.counts.kept + r.counts.edited + r.counts.removed + r.counts.replaced;
    if (!n) return;
    ledger = r.ledger;
    saveLedger(r.ledger);
    remember(r.taste);
    note = tl('Learned from what you did with earlier lines: {kept} stayed, {gone} removed.', { kept: r.counts.kept + r.counts.edited, gone: r.counts.removed + r.counts.replaced });
  }
  onMount(() => {
    judgeLedger();
    // every change of the project is a chance for a verdict: undo, a cleared clip, another line written over it
    return store.subscribe(() => judgeLedger());
  });

  /** Writes the chosen line into the clip. The line is not judged now: the ledger watches what happens to it. */
  function use() {
    if (!cur) return;
    const scene = newClipScene(project, [selected], project.current);
    if (scene < 0) { note = tl('No scene has an empty slot for it: delete a clip first.'); return; }
    stop();
    const ctx = context();
    // the two lines passed over teach at once; the written one waits for its verdict
    remember(picks.reduce((t, p, i) => (i === active ? t : learn(t, p.features, false, 0.35)), taste));
    const f = acidFeatures({ ...cur.line, hits: hitsNow }, ctx);
    ledger = record(ledger, scene, selected, { hits: hitsNow }, f, Date.now());
    saveLedger($state.snapshot(ledger));
    store.setPhrase(scene, cur.line.loop === 16 ? cur.line.total / 16 : 1, [{ track: selected, loop: cur.line.loop === 16 ? undefined : cur.line.loop, hits: hitsNow }]);
    if (setSwing) store.setSwing(cur.line.swing);
    if (scene !== project.current) store.selectPattern(scene);
    engine.joinScene([selected], scene);
    notifyUndo(tl('Written to a new clip in scene {n}. Undo removes it.', { n: scene + 1 }), store);
    note = tl('Written to a new clip. The critic watches whether it stays. Undo removes it.');
    picks = [];
    shown = [];
  }

  /** None of the three: they are passed over, the next roll starts from a taste that knows it. */
  function skip() {
    stop();
    remember(picks.reduce((t, p) => learn(t, p.features, false, 0.5), taste));
    find();
  }

  function vary(kind: 'mutate' | 'shift' | 'fill' | 'answer' | 'one' | 'reset') {
    if (!cur) return;
    const l = cur.line;
    const total = l.loop === 16 ? 16 : l.total;
    const first = hitsNow.filter((h) => h.step < total);
    const notes = notesOfLine(l.hits, l.root);
    let next: GenHit[];
    if (kind === 'mutate') next = varyLine(first, { rng, p: 0.2, total, notes, root: l.root });
    else if (kind === 'shift') next = shiftLine(first, total, 1);
    else if (kind === 'fill') next = fillLine(first, total, rng, l.root, notes);
    else if (kind === 'answer') next = answerLine(first, total, rng, l.root);
    else if (kind === 'one') next = reduceToOne(first);
    else next = l.hits.map((h) => ({ ...h }));
    shown[active] = l.loop === 16 && l.total > 16 && kind !== 'reset' ? [...next, ...hitsNow.filter((h) => h.step >= 16)] : next;
    if (previewing) void play();
  }

  function learnClips() {
    const root = project.key.root + 36;
    const lines = project.patterns.flatMap((pt) =>
      project.tracks.flatMap((t, i) => (t.kind === 'bass' || t.kind === 'lead') && pt.has[i] ? [lineFromSteps(pt.steps[i], pt.trackLen[i], root)] : []),
    ).filter((l) => l !== null);
    if (!lines.length) { note = tl('This project has no bass or lead clips to learn from yet.'); return; }
    const ctx = context();
    remember(learnFromLines(taste, lines, options(ctx), ctx));
    note = tl('Learned from {n} clips of this project.', { n: lines.length });
  }

  function forget() {
    remember(emptyTaste());
    note = tl('The critic forgot your taste.');
  }

  /** the strip shows one cycle of the line, whatever its length */
  const cells = $derived(cur ? cur.line.total : 16);
  const rowOf = (hits: GenHit[]) => Array.from({ length: cells }, (_, i) => hits.find((h) => h.step === i));
  const why = (r: Ranked) => [...r.scored.good.map((k) => tl(TERM_LABELS[k])), ...r.scored.bad.map((k) => '− ' + tl(TERM_LABELS[k]))].join(' · ');
  /** how much of the score is the taste's: it grows with the verdicts, up to 70% */
  const learned = $derived(Math.round(Math.min(0.7, taste.n / (taste.n + 25)) * 100));
</script>

<div class="acid">
  <Help article="acid" text={tl('Rolling a line costs nothing, so the critic does the work: it makes 500, measures each against your kick, tempo and place in the set, and shows the three worth hearing. Use what you like and it learns your taste.')} />
  <div class="seg" role="group" aria-label={tl('Place in the set')}>
    {#each POSITIONS as p (p)}
      <button class:sel={position === p} aria-pressed={position === p} onclick={() => (position = p)}>{tl(POSITION_LABEL[p])}</button>
    {/each}
  </div>
  <div class="seg" role="group" aria-label={tl('Loop steps')}>
    {#each LOOPS as l (l.id)}
      <button class:sel={loop === l.id} aria-pressed={loop === l.id} onclick={() => (loop = l.id)}>{l.id === 'auto' ? tl('Auto') : tl('{n} steps', { n: l.label })}</button>
    {/each}
  </div>
  <Help article="polymeter" text={tl('A loop of 3, 5 or 7 steps runs against the 16-step bar: no new notes, but the line keeps shifting against the kick.')} />
  <div class="seg" role="group" aria-label={tl('Length')}>
    {#each [1, 2] as n}
      <button class:sel={bars === n} aria-pressed={bars === n} disabled={loop !== 16 && loop !== 'auto'} onclick={() => (bars = n)}>{n === 1 ? tl('1 bar') : tl('{n} bars', { n })}</button>
    {/each}
  </div>
  <Slider label={tl('Density')} value={density} reset={0.6} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => (density = v)} />
  <label class="inc"><input type="checkbox" bind:checked={vocal} /> {tl('Leave room for a vocal or a stab')}</label>
  <label class="inc"><input type="checkbox" bind:checked={setSwing} /> {tl('Set a swing of 54–58% with it')}</label>

  <div class="seg">
    <button class="go" onclick={find}><Icon name="dice" /> {tl('Find the best 3 of 500')}</button>
  </div>

  {#if picks.length}
    <div class="picks" role="group" aria-label={tl('Candidates')}>
      {#each picks as p, i (p.line.seed)}
        <button class="pick" class:sel={active === i} aria-pressed={active === i} onclick={() => { active = i; if (previewing) void play(); }}>
          <b>{Math.round(p.scored.score * 100)}%</b>
          <span class="why">{why(p)}</span>
          <span class="meta">{p.line.loop === 16 ? (p.line.total === 16 ? tl('1 bar') : tl('{n} bars', { n: p.line.total / 16 })) : tl('{n} steps', { n: p.line.loop })} · {Math.round(p.line.swingPct * 100)}%{#if p.scored.taste !== undefined} · {tl('you')} {Math.round(p.scored.taste * 100)}%{/if}</span>
        </button>
      {/each}
    </div>
    <div class="strip" style:grid-template-columns="repeat({cells}, 1fr)">
      {#each rowOf(hitsNow) as h, i}<span class:on={!!h} class:acc={!!h?.accent} class:sld={!!h?.slide} class:beat={i % 4 === 0}></span>{/each}
    </div>
    <div class="seg small" role="group" aria-label={tl('Variation')}>
      <button onclick={() => vary('mutate')}>{tl('Mutate')}</button>
      <button onclick={() => vary('shift')}>{tl('Shift a step')}</button>
      <button onclick={() => vary('fill')}>{tl('Fill')}</button>
      <button onclick={() => vary('answer')}>{tl('Answer')}</button>
      <button onclick={() => vary('one')}>{tl('One note')}</button>
      <button onclick={() => vary('reset')}>{tl('Original')}</button>
    </div>
    <div class="seg">
      <button onclick={() => (previewing ? stop() : void play())}>{#if previewing}<Icon name="stop" /> {tl('Stop')}{:else}<Icon name="play" /> {tl('Preview')}{/if}</button>
      <button onclick={skip}>{tl('None of these')}</button>
      <button class="go" onclick={use}>{tl('Use')}</button>
    </div>
  {/if}

  <div class="seg small">
    <button onclick={learnClips}>{tl('Learn from this project’s clips')}</button>
    <button onclick={forget} disabled={!taste.n}>{tl('Forget my taste')}</button>
  </div>
  <p class="note">{tl('The critic has seen {n} verdicts.', { n: taste.n })} {#if taste.n}({tl('its say: {pct}%', { pct: learned })}){/if}</p>
  {#if note}<p class="note on" role="status">{note}</p>{/if}
</div>

<style>
  .acid { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
  .seg { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg button { flex: 1; min-width: 0; min-height: var(--ctl); }
  .seg.small button { font-size: var(--fs-label); }
  .seg .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .go { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .inc { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  .note { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .note.on { color: var(--on); }
  .picks { display: flex; flex-direction: column; gap: 4px; }
  .pick { display: grid; grid-template-columns: 48px 1fr; gap: 0 8px; text-align: left; padding: 6px 8px; min-height: var(--ctl); }
  .pick b { grid-row: span 2; align-self: center; font-size: var(--fs-value); }
  .pick .why { font-size: var(--fs-label); }
  .pick .meta { font-size: var(--fs-label); color: var(--text-2); }
  .pick.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .pick.sel .meta { color: inherit; opacity: 0.8; }
  .strip { display: grid; gap: 1px; height: 22px; padding: 4px; border: 1px solid var(--border); border-radius: var(--r-ctl); background: var(--surface-2); }
  .strip span { background: var(--surface-1, var(--border)); border-radius: 1px; }
  .strip span.beat { background: var(--border); }
  .strip span.on { background: var(--accent); }
  .strip span.acc { box-shadow: 0 -3px 0 var(--on, var(--accent)); }
  .strip span.sld { border-left: 2px solid var(--on-accent, #fff); }
</style>
