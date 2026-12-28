<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import MuseRoll from './MuseRoll.svelte';
  import MuseWorlds from './MuseWorlds.svelte';
  import type { Library } from '../store/library';
  import { barsText, tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Engine } from '../engine/engine';
  import type { Store } from '../store/store';
  import { holdsNotes, newClipScene } from '../engine/sequencer';
  import { micSays } from '../engine/mic';
  import { decodeBlob, newId, startMic } from '../engine/samples';
  import { listIdeas, saveIdea } from '../store/persist';
  import { renderProject, renderSeconds } from '../export/render';
  import { ideaName, sparkProject, type Idea, type Spark, type SparkWhat } from '../ideas';
  import { getPreset } from '../presets';
  import { MOODS, newSeed, type MoodId } from '../lab/generate';
  import { BARS, barsFor, buildPart, loopOf, repeatHits, sceneContext, tiled, type Role } from '../lab/build';
  import { humPhrase, RANGE } from '../lab/phrase';
  import { DISTANCES, grow, hitsFromRow, isMuseKind, MUSE_KINDS, traits, type Distance, type MuseKind, type Phrase } from '../lab/muse';
  import { loadMuse, muse, saveMuse, type Node } from './muse.svelte';
  import { addPage, childrenOf, explore, findLeaf, growInto, newLeafId, nodeOf, pageOf, pathTo, type Exploration } from '../lab/explore';
  import { gen } from './simple/gen.svelte';
  import { notify, notifyUndo, showToast } from './toast.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    library: Library;
    playing: boolean;
    onToggle: () => Promise<void>;
    onShowClips: () => void;
  }
  let { project, store, engine, library, playing, onToggle, onShowClips }: Props = $props();

  const KIND_LABEL: Record<MuseKind, string> = { lead: 'Melody', bass: 'Bass', chord: 'Chords', bell: 'Bell' };
  const ROLE: Record<MuseKind, Role> = { lead: 'lead', bass: 'bass', chord: 'chords', bell: 'bells' };

  const open = $derived(muse.explorations.find((x) => x.id === muse.open));
  const current = $derived(open && nodeOf(open, open.current));
  const path = $derived(open ? pathTo(open, open.current) : []);
  /** grown from here before: going back does not lose them */
  const onward = $derived(open ? childrenOf(open, open.current) : []);
  const branches = $derived(current ? (pageOf(current, muse.distance) ?? []) : []);
  const pages = $derived(current?.pages[muse.distance]?.length ?? 0);
  const page = $derived(current?.at[muse.distance] ?? 0);
  const continued = $derived([...muse.explorations].sort((a, b) => b.updated - a.updated));
  const trackFor = (kind: MuseKind) => project.tracks.findIndex((t) => t.kind === kind);
  const kinds = $derived(MUSE_KINDS.filter((k) => trackFor(k) >= 0));
  /** the track a phrase sounds on: its own while it is still of that kind, else the first of the kind */
  const trackOf = (n: Node) => (project.tracks[n.track]?.kind === n.kind ? n.track : trackFor(n.kind));

  // --- hearing: one loop at a time; going from one phrase to another of the same length keeps the groove running ---
  let heard = $state<{ id: string; bars: number } | null>(null);
  let worlds = $state<MuseWorlds>();
  async function play(n: Node) {
    worlds?.stop();
    const track = trackOf(n);
    if (track < 0) { notify(tl('This project has no track for it.')); return; }
    const scene = project.current;
    const under = muse.together ? project.tracks.flatMap((_, t) => (t !== track && holdsNotes(project.patterns[scene], t) ? [t] : [])) : [];
    const base = loopOf($state.snapshot(project) as Project, scene, under, n.bars);
    const parts = [...base.parts, { track, hits: repeatHits($state.snapshot(n.hits), n.bars, base.bars) }];
    const inTime = heard?.bars === base.bars;
    heard = { id: n.id, bars: base.bars };
    engine.onPreviewEnd = () => (heard = null);
    await engine.previewPhrase(parts, base.bars, true, inTime);
  }
  function stop() {
    engine.stopPreview();
    heard = null;
  }
  const toggle = (n: Node) => (heard?.id === n.id ? stop() : void play(n));

  // --- growing ---
  /** A new set of variations of the phrase on screen. */
  function offer() {
    if (!open || !current) return;
    const from = $state.snapshot(current);
    const key = $state.snapshot(project.key);
    const set = grow(from, muse.distance, { key, mood: gen.mood, seed: newSeed() }).map((b) => ({ ...b, id: newLeafId(), track: from.track }));
    addPage(current, muse.distance, set);
    open.updated = Date.now();
  }
  /** what is on screen was offered before, or is offered now */
  function show() {
    if (current && !pageOf(current, muse.distance)) offer();
    saveMuse();
  }
  function reroll() { offer(); saveMuse(); }
  function turn(by: number) {
    if (!current) return;
    current.at[muse.distance] = Math.max(0, Math.min(pages - 1, page + by));
    saveMuse();
  }
  function setDistance(d: Distance) { muse.distance = d; show(); }

  function start(p: Phrase, track: number, move: string) {
    if (!p.hits.length || !muse.ready) return;
    const x = explore(muse, { ...p, move, id: newLeafId(), track }, Date.now());
    show();
    void play(x.nodes[0]);
  }
  /** a branch becomes the phrase the next ones grow from, in the exploration it came from */
  function growFrom(n: Node) {
    const leaf = $state.snapshot(n);
    const found = findLeaf(muse, leaf.id);
    if (!found) { start(leaf, leaf.track, leaf.move); return; }
    muse.open = found.x.id;
    found.x.current = found.node;
    growInto(found.x, leaf, Date.now());
    show();
    void play(leaf);
  }
  function goTo(id: string) {
    if (!open) return;
    open.current = id;
    open.updated = Date.now();
    show();
    if (current) void play(current);
  }
  function resume(x: Exploration) {
    muse.open = x.id;
    x.updated = Date.now();
    show();
    if (current) void play(current);
  }
  function newPhrase() {
    stop();
    muse.open = null;
    saveMuse();
  }
  function forget(x: Exploration) {
    stop();
    const gone = $state.snapshot(x);
    muse.explorations = muse.explorations.filter((e) => e.id !== x.id);
    saveMuse();
    showToast({ message: tl('Exploration deleted'), undo: () => { muse.explorations = [...muse.explorations, gone]; saveMuse(); } });
  }

  const isKept = (n: Node) => muse.kept.some((k) => k.id === n.id);
  function keep(n: Node) {
    const { id, kind, bars: length, hits, move, track } = $state.snapshot(n);
    muse.kept = isKept(n) ? muse.kept.filter((k) => k.id !== id) : [...muse.kept, { id, kind, bars: length, hits, move, track }];
    saveMuse();
  }

  const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  // --- the seed: 1. a clip that is there ---
  const clips = $derived(project.patterns.flatMap((pt, scene) =>
    project.tracks.flatMap((t, track) => (isMuseKind(t.kind) && holdsNotes(pt, track) ? [{ scene, track, kind: t.kind, name: `${t.name} · ${pt.name}` }] : []))));
  function fromClip(c: (typeof clips)[number]) {
    const pt = project.patterns[c.scene];
    const bars = barsFor(pt.trackLen[c.track] ?? pt.length);
    const row = tiled($state.snapshot(project) as Project, c.scene, c.track, bars);
    if (row) start({ kind: c.kind, bars, hits: hitsFromRow(row, bars * 16) }, c.track, 'First phrase');
  }

  // --- 2. a new line, fitted to what the scene plays ---
  let kind = $state<MuseKind>('lead');
  let bars = $state(2);
  const chosen = $derived(kinds.includes(kind) ? kind : kinds[0]);
  function surprise() {
    if (!chosen) return;
    const track = trackFor(chosen);
    const p = $state.snapshot(project) as Project;
    const ctx = sceneContext(p, p.current, bars, [track]);
    const hits = buildPart(ROLE[chosen], { key: p.key, mood: gen.mood, bars, density: gen.density, seed: newSeed(), style: 'auto' }, ctx);
    if (Array.isArray(hits)) start({ kind: chosen, bars, hits }, track, 'First phrase');
  }

  // --- 3. a hum ---
  let mic: { stop: () => Promise<Blob> } | null = null;
  let recording = $state(false);
  let limit: ReturnType<typeof setTimeout> | undefined;
  let error = $state('');
  async function hum() {
    error = '';
    if (recording) { await stopHum(); return; }
    stop();
    try {
      mic = await startMic();
    } catch (e) {
      error = tl(micSays(e));
      return;
    }
    recording = true;
    limit = setTimeout(() => void stopHum(), (60 / project.bpm) * 4 * 8 * 1000);
  }
  async function stopHum(discard = false) {
    if (!mic || !chosen) return;
    clearTimeout(limit);
    const m = mic;
    mic = null;
    recording = false;
    const blob = await m.stop();
    if (discard || !blob.size) return;
    try {
      const buf = await decodeBlob(blob);
      // the shortest length that holds the take
      const long = BARS.find((b) => b * 16 * (60 / project.bpm / 4) >= buf.duration - 0.5) ?? 8;
      const { notes } = humPhrase(buf.getChannelData(0), buf.sampleRate, project.bpm, long, $state.snapshot(project.key), RANGE[chosen]);
      if (!notes.length) { error = tl('No notes heard. Sing closer to the microphone, one note at a time.'); return; }
      start({ kind: chosen, bars: long, hits: notes.map((n) => ({ step: n.step, notes: [n.midi], vel: n.vel, len: n.len })) }, trackFor(chosen), 'First phrase');
    } catch {
      error = tl('Could not read the audio');
    }
  }

  // --- 4. a kept idea ---
  let ideas = $state<Idea[]>([]);
  const WHAT: Record<MuseKind, SparkWhat> = { lead: 'melody', bass: 'bass', chord: 'chords', bell: 'bell' };
  const sparks = $derived(ideas.flatMap((i) => (i.spark?.parts ?? []).flatMap((part, n) =>
    isMuseKind(part.kind) && trackFor(part.kind) >= 0 ? [{ id: `${i.id}:${n}`, name: i.name, kind: part.kind, bars: i.spark!.bars, hits: part.hits }] : [])).slice(0, 12));
  function fromIdea(s: (typeof sparks)[number]) {
    start({ kind: s.kind, bars: s.bars, hits: $state.snapshot(s.hits) }, trackFor(s.kind), 'First phrase');
  }

  // --- taking it out ---
  function intoClip(n: Node) {
    const track = trackOf(n);
    if (track < 0) { notify(tl('This project has no track for it.')); return; }
    const scene = newClipScene(project, [track], project.current);
    if (scene < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    stop();
    store.setPhrase(scene, n.bars, [{ track, hits: $state.snapshot(n.hits) }]);
    if (scene !== project.current) store.selectPattern(scene);
    engine.joinScene([track], scene);
    notifyUndo(tl('Written to a new clip in scene {n}. Undo removes it.', { n: scene + 1 }), store);
  }

  /** every step of the path into its own scene, in order: the story of the phrase, ready to arrange */
  function pathIntoScenes() {
    const track = current ? trackOf(current) : -1;
    if (track < 0) return;
    const steps = $state.snapshot(path);
    const free = project.patterns.flatMap((pt, i) => (holdsNotes(pt, track) ? [] : [i]));
    if (free.length < steps.length) { notify(tl('Not enough empty slots: {n} are needed.', { n: steps.length })); return; }
    stop();
    const list = steps.map((n, i) => ({ scene: free[i], bars: n.bars, writes: [{ track, hits: n.hits }] }));
    store.setPhrases(list);
    store.selectPattern(free[0]);
    notifyUndo(tl('The path is in {n} scenes', { n: list.length }), store);
  }

  let saving = $state(false);
  async function toIdeas(n: Node) {
    const track = trackOf(n);
    if (track < 0 || saving) return;
    saving = true;
    try {
      const t = $state.snapshot(project.tracks[track]) as Project['tracks'][number];
      const spark: Spark = {
        what: WHAT[n.kind], seed: newSeed(), bars: n.bars, key: $state.snapshot(project.key), mood: gen.mood,
        parts: [{ kind: n.kind, patch: t.patch ?? getPreset(t.kind, t.preset).config, hits: $state.snapshot(n.hits) }],
      };
      const p = sparkProject(spark, project.bpm);
      const audio = await renderProject(p, { loops: 2, scene: true });
      const loopSec = renderSeconds(p, 2);
      const now = Date.now();
      const idea: Idea = {
        id: newId(), kind: 'spark', name: ideaName(`${tl('Muse')} · ${tl(KIND_LABEL[n.kind])}`, now), note: '', fav: true, created: now,
        bpm: project.bpm, key: { ...spark.key }, seconds: loopSec + 2.5, loopSec, audio, spark, project: p,
      };
      const stored = await saveIdea(idea);
      ideas = [idea, ...ideas];
      notify(stored ? tl('Kept in Ideas.') : tl('Storage is blocked: the idea stays only until you close the page.'));
    } catch (e) {
      notify(e instanceof Error ? e.message : tl('Could not render'));
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    // back where one stopped, with its variations
    void loadMuse().then(() => { if (current) show(); });
    void listIdeas().then((l) => (ideas = l.sort((a, b) => b.created - a.created)));
    return () => { void stopHum(true); engine.stopPreview(); };
  });
</script>

{#snippet card(n: Node)}
  <li class="card" class:playing={heard?.id === n.id}>
    <button class="face" onclick={() => toggle(n)} aria-label={heard?.id === n.id ? tl('Stop') : tl('Play')} aria-pressed={heard?.id === n.id}>
      <span class="name"><Icon name={heard?.id === n.id ? 'stop' : 'play'} size={14} /> {tl(n.move)}</span>
      <MuseRoll hits={n.hits} bars={n.bars} />
      <span class="sub">{[barsText(n.bars), ...(current ? traits(current, n, project.key).map((t) => tl(t)) : [])].join(' · ')}</span>
    </button>
    <div class="row">
      <button class="grow" onclick={() => growFrom(n)}>{tl('Grow from this')}</button>
      <button class="fav" class:on={isKept(n)} aria-pressed={isKept(n)} aria-label={tl('Favourite')} onclick={() => keep(n)}><Icon name="heart" fill={isKept(n)} size={18} /></button>
    </div>
  </li>
{/snippet}

<section class="muse">
  <header>
    <h2>{tl('Muse')}</h2>
    <p class="sub">{tl('Take one phrase and see where it can go. Listen, keep what moves you, grow it further.')}</p>
  </header>

  {#if !muse.ready}
    <p class="sub" role="status">…</p>
  {:else if !current}
    <div class="block">
      <span class="cap">{tl('A new phrase')}</span>
      <div class="seg wrap" role="group" aria-label={tl('Instrument')}>
        {#each kinds as k (k)}
          <button class:sel={chosen === k} aria-pressed={chosen === k} onclick={() => (kind = k)}>{tl(KIND_LABEL[k])}</button>
        {/each}
      </div>
      <div class="seg wrap" role="group" aria-label={tl('Mood')}>
        {#each MOODS as m (m.id)}
          <button class:sel={gen.mood === m.id} aria-pressed={gen.mood === m.id} onclick={() => (gen.mood = m.id as MoodId)}>{tl(m.label)}</button>
        {/each}
      </div>
      <div class="seg wrap" role="group" aria-label={tl('Length')}>
        {#each [1, 2, 4] as b}
          <button class:sel={bars === b} aria-pressed={bars === b} onclick={() => (bars = b)}>{barsText(b)}</button>
        {/each}
      </div>
      <div class="row wrap">
        <button class="go big" onclick={surprise} disabled={!chosen || recording}><Icon name="dice" /> {tl('Surprise me')}</button>
        <button class="big" class:rec={recording} onclick={hum} disabled={!chosen} aria-pressed={recording}><Icon name={recording ? 'stop' : 'mic'} /> {recording ? tl('Stop') : tl('Hum it')}</button>
      </div>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
    </div>

    {#if continued.length}
      <span class="cap">{tl('Continue')}</span>
      <ul class="grid">
        {#each continued as x (x.id)}
          {@const n = nodeOf(x, x.current)!}
          <li class="card" class:playing={heard?.id === n.id}>
            <button class="face" onclick={() => toggle(n)} aria-label={heard?.id === n.id ? tl('Stop') : tl('Play')} aria-pressed={heard?.id === n.id}>
              <span class="name"><Icon name={heard?.id === n.id ? 'stop' : 'play'} size={14} /> {tl(KIND_LABEL[n.kind])} · {tl(n.move)}</span>
              <MuseRoll hits={n.hits} bars={n.bars} />
              <span class="sub">{tl('Steps: {n}', { n: x.nodes.length })} · {when(x.updated)}</span>
            </button>
            <div class="row">
              <button class="grow" onclick={() => resume(x)}>{tl('Continue')}</button>
              <button class="fav" aria-label={tl('Delete')} onclick={() => forget(x)}><Icon name="close" size={16} /></button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    {#if clips.length}
      <div class="block">
        <span class="cap">{tl('From a clip of this project')}</span>
        <div class="row wrap">
          {#each clips as c (`${c.scene}:${c.track}`)}
            <button onclick={() => fromClip(c)}>{c.name}</button>
          {/each}
        </div>
      </div>
    {/if}

    {#if sparks.length}
      <div class="block">
        <span class="cap">{tl('From your ideas')}</span>
        <div class="row wrap">
          {#each sparks as s (s.id)}
            <button onclick={() => fromIdea(s)}>{s.name} · {tl(KIND_LABEL[s.kind])}</button>
          {/each}
        </div>
      </div>
    {/if}
  {:else}
    <div class="block now" class:playing={heard?.id === current.id}>
      <nav class="trail" aria-label={tl('The path so far')}>
        {#each path as n, i (n.id)}
          {#if i}<span aria-hidden="true">›</span>{/if}
          {@const forks = i < path.length - 1 && open ? childrenOf(open, n.id).length - 1 : 0}
          <button class:sel={n.id === current.id} aria-current={n.id === current.id ? 'step' : undefined} onclick={() => goTo(n.id)}>{tl(n.move)}{#if forks > 0}&nbsp;<small>+{forks}</small>{/if}</button>
        {/each}
      </nav>
      {#if onward.length}
        <nav class="trail" aria-label={tl('Grown from here')}>
          <span class="cap">{tl('Grown from here')}</span>
          {#each onward as n (n.id)}<button onclick={() => goTo(n.id)}>{tl(n.move)} ›</button>{/each}
        </nav>
      {/if}
      <MuseRoll hits={current.hits} bars={current.bars} tall />
      <div class="row wrap">
        <button onclick={() => toggle(current)}><Icon name={heard?.id === current.id ? 'stop' : 'play'} /> {heard?.id === current.id ? tl('Stop') : tl('Play')}</button>
        <button class="go" onclick={() => intoClip(current)}>{tl('Into a new clip')}</button>
        <button onclick={() => void toIdeas(current)} disabled={saving}>{saving ? tl('Rendering…') : tl('To Ideas')}</button>
        {#if path.length > 1}<button onclick={pathIntoScenes}>{tl('Path into scenes')}</button>{/if}
        <button onclick={onShowClips}>{tl('Open the clips')}</button>
        <button onclick={newPhrase}>{tl('New phrase')}</button>
      </div>
      <label class="inc"><input type="checkbox" checked={muse.together} onchange={(e) => { muse.together = e.currentTarget.checked; saveMuse(); if (heard) { const n = [current, ...branches, ...muse.kept].find((x) => x.id === heard!.id); if (n) void play(n); } }} /> {tl('Hear it with the other parts')}</label>
    </div>

    <div class="seg" role="group" aria-label={tl('What to change')}>
      <button class:sel={muse.tab === 'notes'} aria-pressed={muse.tab === 'notes'} onclick={() => { muse.tab = 'notes'; saveMuse(); }}>{tl('The notes')}</button>
      <button class:sel={muse.tab === 'worlds'} aria-pressed={muse.tab === 'worlds'} onclick={() => { stop(); muse.tab = 'worlds'; saveMuse(); }}>{tl('The world around')}</button>
    </div>
    {#if muse.tab === 'worlds'}
      <MuseWorlds bind:this={worlds} phrase={current} {project} {library} {playing} {onToggle} onSound={stop} onOpened={onShowClips} />
    {:else}
    <div class="row wrap">
      <div class="seg wrap" role="group" aria-label={tl('How far')}>
        {#each DISTANCES as d (d.id)}
          <button class:sel={muse.distance === d.id} aria-pressed={muse.distance === d.id} onclick={() => setDistance(d.id)}>{tl(d.label)}</button>
        {/each}
      </div>
      <button onclick={reroll}><Icon name="dice" /> {tl('More like this')}</button>
      {#if pages > 1}
        <div class="row" role="group" aria-label={tl('Earlier variations')}>
          <button onclick={() => turn(-1)} disabled={page === 0} aria-label={tl('Previous')}>‹</button>
          <span class="cap">{page + 1}/{pages}</span>
          <button onclick={() => turn(1)} disabled={page === pages - 1} aria-label={tl('Next')}>›</button>
        </div>
      {/if}
    </div>
    <ul class="grid">
      {#each branches as n (n.id)}{@render card(n)}{/each}
    </ul>
    {/if}
  {/if}

  {#if muse.kept.length}
    <span class="cap">{tl('Kept for now')}</span>
    <ul class="grid">
      {#each muse.kept as n (n.id)}
        <li class="card" class:playing={heard?.id === n.id}>
          <button class="face" onclick={() => toggle(n)} aria-label={heard?.id === n.id ? tl('Stop') : tl('Play')} aria-pressed={heard?.id === n.id}>
            <span class="name"><Icon name={heard?.id === n.id ? 'stop' : 'play'} size={14} /> {tl(n.move)} · {tl(KIND_LABEL[n.kind])}</span>
            <MuseRoll hits={n.hits} bars={n.bars} />
          </button>
          <div class="row wrap">
            <button class="go" onclick={() => intoClip(n)}>{tl('Into a new clip')}</button>
            <button onclick={() => growFrom(n)}>{tl('Grow from this')}</button>
            <button onclick={() => void toIdeas(n)} disabled={saving}>{tl('To Ideas')}</button>
            <button class="fav" aria-label={tl('Discard')} onclick={() => keep(n)}><Icon name="close" size={16} /></button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .muse { display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-1) 0; }
  header h2 { margin: 0; font-size: var(--fs-display); }
  .sub { margin: 0; font-size: var(--fs-label); color: var(--text-2); }
  .cap { font-size: var(--fs-label); color: var(--text-2); }
  .block { display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-3); background: var(--surface-1); border-radius: var(--r-panel); }
  .now.playing, .card.playing { box-shadow: inset 0 0 0 2px var(--on); }
  .row { display: flex; align-items: center; gap: var(--s-2); }
  .wrap { flex-wrap: wrap; }
  .go { background: var(--on); color: var(--on-text); }
  .big { flex: 1 1 140px; min-height: 64px; font-size: var(--fs-title); font-weight: 600; }
  .rec { background: var(--record); color: var(--on-record); }
  .seg button { flex: 1 1 auto; padding: 0 10px; white-space: nowrap; }
  .trail { display: flex; align-items: center; gap: 4px; overflow-x: auto; color: var(--text-2); }
  .trail .cap { flex: none; }
  .trail button { flex: none; padding: 0 10px; font-size: var(--fs-label); }
  .inc { display: flex; gap: 8px; align-items: center; font-size: var(--fs-body); color: var(--text-2); min-height: var(--ctl); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--s-2); margin: 0; padding: 0; }
  .card { display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-2); list-style: none; background: var(--surface-1); border-radius: var(--r-panel); }
  .face { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 0; background: none; text-align: left; }
  .name { font-weight: 600; color: var(--text-1); }
  .grow { flex: 1; }
  .fav { flex: none; width: max(var(--ctl), 32px); padding: 0; display: inline-flex; align-items: center; justify-content: center; }
  .fav.on { color: var(--on); }
</style>
