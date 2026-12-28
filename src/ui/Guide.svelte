<script lang="ts">
  /**
   * The step-by-step guide: style → beat → bass → chords → lead → bells → song. Every stage opens with a take that is
   * already playing over the parts accepted before it, and has one main button that goes on. What is accepted is written
   * to the project at once, so leaving half way loses nothing. The rules are in lab/guide.ts.
   */
  import { byKeyboard, keyScope } from './keys';
  import { kitTracks } from '../tracks';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { barsText, tl } from '../i18n.svelte';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { arrBars } from '../arrangement';
  import { BARS, type Bars, loopOf, ORDER, repeatHits, ROLE_KIND, ROLE_LABEL, type Role } from '../lab/build';
  import { TERM_LABELS, type RankedPart } from '../lab/critic';
  import { MOOD_DEFS, MOODS, newSeed, STYLES, type GenHit, type MoodId, type PartKind } from '../lab/generate';
  import {
    completeScene, ensureRole, filledRoles, formFor, isRole, nextStage, planSong, roleTracks, sceneBars, SONG_FORMS, STAGES, takesFor, takeWrites,
    writeTake, type SongForm, type Stage,
  } from '../lab/guide';
  import { GENRES, type Genre } from '../lab/starter';
  import { NEW_BARS, type Project } from '../model';
  import { pitchClassName, SCALES } from '../notes';
  import { KITS, shelvesOf } from '../presets';
  import type { Store } from '../store/store';
  import { passedOver, tasteOf, wrote } from './critic.svelte';
  import Icon from './Icon.svelte';
  import KindIcon from './simple/KindIcon.svelte';
  import { DENSITY, gen, genFromStyle } from './simple/gen.svelte';
  import { notify } from './toast.svelte';
  import { trackColor } from './color';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    /** a new beat, from the choice of style; else the open project goes on from the first part its scene lacks */
    fresh: boolean;
    projectName: string;
    busy: boolean;
    /** make the project in this style (again: the same project starts over). Runs inside the tap, so it can unlock audio. */
    onStart: (g: Genre) => Promise<boolean>;
    onRename: (name: string) => void;
    onToggle: () => void;
    /** play the song from a bar */
    onPlayFrom: (bar: number) => void;
    onWav: () => void;
    onLink: () => void;
    /** `done`: a song was made; `started`: there is a project to show */
    onExit: (r: { started: boolean; done: boolean }) => void;
  }
  let { project, store, engine, pos, playing, fresh, projectName, busy, onStart, onRename, onToggle, onPlayFrom, onWav, onLink, onExit }: Props = $props();

  const LABEL: Record<Stage, string> = { style: 'Style', ...ROLE_LABEL, song: 'Song' };
  const TITLE: Record<Stage, string> = {
    style: 'What are we making?', beat: 'Start with the beat', bass: 'Put a bass under it', chords: 'Add the chords',
    lead: 'Find the melody', bells: 'A little extra on top', song: 'Your beat is a song now',
  };
  const WHY: Record<Stage, string> = {
    style: 'The style sets the tempo, the key, the mood and the sounds. All of it can be changed later.',
    beat: 'The drums set the pulse that everything else locks to.',
    bass: 'The bass follows the kick and gives the chords their roots.',
    chords: 'The chords sit on the bass notes and set the mood.',
    lead: 'The melody leans on the chords. Keep the one you catch yourself humming.',
    bells: 'Short notes that answer the melody in its gaps. If the beat is full already, skip them.',
    song: 'The loop is laid out from start to finish: parts come and go, and the repeats have small changes.',
  };
  const SHAPE_KIND: Record<Role, PartKind> = { beat: 'drums', bass: 'bass', chords: 'chords', lead: 'melody', bells: 'melody' };

  // the guide builds one scene: the first of a new project, or the one that was open
  // svelte-ignore state_referenced_locally
  const scene = fresh ? 0 : project.current;
  // svelte-ignore state_referenced_locally
  const stages = fresh ? STAGES : STAGES.slice(1);
  // svelte-ignore state_referenced_locally
  let started = $state(!fresh);
  let genre = $state<Genre | null>(null);
  let starting = $state<string | null>(null);
  let stage = $state<Stage>('style');
  let skipped = $state<Role[]>([]);
  let wantBars = $state<Bars>(NEW_BARS);

  const role = $derived(isRole(stage) ? stage : null);
  /** until a style is chosen the open project is some other beat: nothing of this one is made */
  const filled = $derived.by(() => { const f = filledRoles(project, scene); if (!started) for (const r of ORDER) f[r] = false; return f; });
  const anyFilled = $derived(ORDER.some((r) => filled[r]));
  const next = $derived(role ? nextStage(filled, skipped, role) : null);
  /** where the main button goes once the part on screen is accepted */
  const after = $derived(role ? nextStage({ ...filled, [role]: true }, skipped, role) : null);
  const canOpen = (s: Stage) => s === 'style' || (started && (s !== 'song' || anyFilled));

  // --- takes ---
  interface Cand { id: number; bars: number; take: RankedPart; from: Role[]; parts: { track: number; hits: GenHit[] }[]; taught: boolean }
  let cand = $state.raw<Cand | null>(null);
  let history = $state.raw<Cand[]>([]);
  let queue: { sig: string; items: RankedPart[]; from: Role[] } | null = null;
  let counter = 0;
  const at = $derived(cand ? history.findIndex((h) => h.id === cand!.id) : -1);
  const settings = (r: Role) => ({ mood: gen.mood, density: gen.density, style: gen.shape[r], bars: sceneBars(store.get(), scene, wantBars) });

  function make(rolled = false) {
    if (!role) return;
    if (!ensureRole(store, role)) { notify(tl('There is no room for another track.')); return; }
    if (rolled && cand && !cand.taught) { passedOver(role, cand.take.features); cand.taught = true; }
    const p = store.get();
    const o = settings(role);
    const sig = JSON.stringify([role, o, p.key, p.patterns[scene]]);
    if (!queue?.items.length || queue.sig !== sig) {
      const r = takesFor(p, role, scene, o, tasteOf(role));
      queue = { sig, items: r.items, from: r.ctx.from };
    }
    const take = queue.items.shift();
    if (!take) return;
    const c: Cand = { id: ++counter, bars: o.bars, take, from: queue.from, parts: takeWrites(p, role, take.part), taught: false };
    history = [c, ...history].slice(0, 12);
    show(c);
  }
  function show(c: Cand) {
    cand = c;
    void listen();
  }
  function browse(d: number) {
    const c = history[at - d];
    if (c) show(c);
  }

  // --- hearing it ---
  let listening = $state(false);
  let alone = $state(false);
  const mine = $derived(role ? roleTracks(project, role) : []);
  /** What is heard: the take over the parts of the scene, or the part alone. */
  function loop() {
    const p = store.get();
    const own = role ? roleTracks(p, role) : [];
    const tracks = p.tracks.map((_, t) => t).filter((t) => (own.includes(t) ? !cand : !alone));
    const base = loopOf(p, scene, tracks, cand?.bars ?? 1);
    return { bars: base.bars, parts: [...base.parts, ...(cand ? cand.parts.map((x) => ({ track: x.track, hits: repeatHits(x.hits, cand!.bars, base.bars) })) : [])].filter((x) => x.hits.length) };
  }
  async function listen(restart = false) {
    if (engine.isPlaying) engine.stop();
    const l = loop();
    if (!l.parts.length) { hush(); return; }
    listening = true;
    engine.onPreviewEnd = () => (listening = false);
    await engine.previewPhrase(l.parts, l.bars, true, !restart);
  }
  function hush() {
    engine.stopPreview();
    listening = false;
  }

  // the playhead over the lanes
  let head = $state(-1);
  $effect(() => {
    if (!listening) { head = -1; return; }
    let id = requestAnimationFrame(function frame() {
      const s = engine.previewStep();
      head = s === null ? -1 : s;
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  });

  // the open stage stays in sight where the row of them scrolls
  $effect(() => {
    void stage;
    void tick().then(() => {
      const cur = document.querySelector<HTMLElement>('.guide nav .cur');
      const row = cur?.closest('ol');
      if (cur && row) row.scrollLeft += cur.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - cur.offsetWidth) / 2;
    });
  });

  // --- moving between stages ---
  let titleEl: HTMLHeadingElement | undefined = $state();
  async function go(s: Stage) {
    stage = s;
    cand = null;
    history = [];
    queue = null;
    alone = false;
    await tick();
    titleEl?.focus({ preventScroll: true });
    titleEl?.closest('.body')?.scrollTo(0, 0);
    if (s === 'style') { stopAll(); return; }
    if (s === 'song') { hush(); layOut(); return; }
    skipped = skipped.filter((r) => r !== s);
    if (filled[s]) void listen();
    else make();
    await tick();
    // the chosen sound can be past the edge of its row on a phone
    document.querySelectorAll<HTMLElement>('.guide .chips .sel').forEach((el) => { const row = el.parentElement!; row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2; });
  }
  function stopAll() {
    hush();
    if (engine.isPlaying) engine.stop();
  }
  /** Writes the take on screen into the scene. */
  function accept() {
    if (!role || !cand) return;
    writeTake(store, role, scene, cand.bars, cand.take.part);
    wrote(role, scene, cand.parts.map((x) => x.track), cand.take.part, cand.take.features);
    cand = null;
  }
  function goOn() {
    const to = after;
    accept();
    if (to) void go(to);
  }
  function skip() {
    if (!role || !next) return;
    skipped = [...skipped, role];
    void go(next);
  }
  function back() {
    const i = stages.indexOf(stage);
    if (i > 0) void go(stages[i - 1]);
  }
  /** The rest by itself: the critic's best take of every part that is missing, then the song. */
  function finish() {
    accept();
    for (const m of completeScene(store, scene, skipped, settings, tasteOf)) wrote(m.role, scene, m.tracks, m.take.part, m.take.features);
    void go('song');
  }

  async function pickStyle(g: Genre) {
    if (starting) return;
    if (started && genre?.id === g.id) { void go(nextStage(filled, skipped) ?? 'beat'); return; }
    starting = g.id;
    genFromStyle(g);
    const ok = await onStart(g);
    starting = null;
    if (!ok) return;
    genre = g;
    started = true;
    skipped = [];
    song = null;
    form = formFor(g.id);
    await tick();
    void go('beat');
  }

  // --- changing how it is made ---
  let tune = $state(false);
  function setMood(m: MoodId) { gen.mood = m; make(); }
  function setDensity(d: number) { gen.density = d; make(); }
  function setShape(s: string) { if (role) { gen.shape[role] = s; make(); } }
  function setBars(n: Bars) { wantBars = n; make(); }
  function setBpm(d: number) {
    store.setBpm(project.bpm + d);
    if (listening) void listen();
  }
  const sounds = $derived(role === 'beat' ? [{ label: '', presets: KITS.map((k) => ({ id: k.id as string, name: k.name as string })) }]
    : role && mine.length ? shelvesOf(project.tracks[mine[0]].kind) : []);
  const sound = $derived(!mine.length ? '' : role === 'beat' && !kitTracks(project.tracks).every((t) => project.tracks[t].preset === project.tracks[mine[0]].preset) ? '' : project.tracks[mine[0]].preset);
  function setSound(id: string) {
    if (role === 'beat') store.applyKit(id);
    else if (mine.length) store.setPreset(mine[0], id);
  }

  // --- the song ---
  // svelte-ignore state_referenced_locally
  let form = $state<SongForm>(formFor(null));
  /** the song made here: which scene holds the varied copy, and the loop it was made from */
  let song = $state.raw<{ alt: number; sig: string } | null>(null);
  const songBars = $derived(arrBars(project.arr));
  const marks = $derived(project.marks ?? []);
  const sections = $derived(marks.map((m, i) => ({ ...m, bars: (marks[i + 1]?.bar ?? songBars) - m.bar })).filter((s) => s.bars > 0));
  const loopSig = () => JSON.stringify(store.get().patterns[scene]);
  /** A timeline made by hand is left alone until a form is picked. */
  function layOut(pick?: SongForm) {
    if (pick) form = pick;
    else if (song ? song.sig === loopSig() : project.arr.length > 0) return;
    const plan = planSong(store.get(), scene, form, newSeed(), song?.alt ?? -1);
    if (!plan) return;
    if (engine.isPlaying) engine.stop();
    // section names are the project's own text from here on, as in the arrangement
    store.arrSong({ ...plan, marks: plan.marks.map((m) => ({ ...m, label: tl(m.label) })) });
    song = { alt: plan.alt, sig: loopSig() };
  }
  function playSong() {
    if (playing) onToggle();
    else { hush(); onPlayFrom(0); }
  }
  const here = $derived(playing && pos.bar >= 0 ? pos.bar : -1);
  const seconds = $derived(Math.round((songBars * 4 * 60) / project.bpm));

  function exit(done: boolean) {
    stopAll();
    // an instrument that was offered and not wanted does not stay as an empty column
    const bells = roleTracks(store.get(), 'bells');
    if (started && fresh && bells.length && store.get().patterns.every((pt) => !pt.has[bells[0]])) store.removeTrack(bells[0]);
    onExit({ started, done });
  }

  onMount(() => {
    if (engine.isPlaying) engine.stop();
    if (!fresh) void go(nextStage(filled, []) ?? 'beat');
    else titleEl?.focus({ preventScroll: true });
  });
  onDestroy(() => untrack(() => engine.stopPreview()));

  // the button that has the focus must not be pressed by the release of the key
  let spaceDown = false;
  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space' && spaceDown) { spaceDown = false; e.preventDefault(); }
  }
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (e.code !== 'Space' || e.repeat || keyScope(el, byKeyboard(), true) === 'none' || el?.closest?.('dialog') || !started || stage === 'style') return;
    if (keyScope(el) === 'space') el?.blur();
    e.preventDefault();
    spaceDown = true;
    if (stage === 'song') playSong();
    else if (listening) hush();
    else void listen();
  }

  // --- the picture: a lane per part, the take on screen lit ---
  interface Lane { role: Role; color: string; now: boolean; notes: { x: number; y: number; w: number }[] }
  const total = $derived.by(() => { void project; void cand; void stage; void alone; return loop().bars * 16; });
  const lanes = $derived.by((): Lane[] => ORDER.flatMap((r) => {
    const tracks = roleTracks(project, r);
    const now = r === role;
    const parts = now && cand ? cand.parts.map((x) => ({ track: x.track, hits: repeatHits(x.hits, cand!.bars, total / 16) })) : loopOf(project, scene, tracks, total / 16).parts;
    if (!parts.some((x) => x.hits.length)) return [];
    const pitches = parts.flatMap((x) => x.hits.flatMap((h) => h.notes));
    const lo = Math.min(...pitches), span = Math.max(1, Math.max(...pitches) - lo);
    const notes = parts.flatMap((x) => x.hits.filter((h) => h.step < total).flatMap((h) => (r === 'beat'
      ? [{ x: h.step, y: 0.82 - (0.64 * tracks.indexOf(x.track)) / Math.max(1, tracks.length - 1), w: 1 }]
      : h.notes.map((n) => ({ x: h.step, y: 0.88 - (0.76 * (n - lo)) / span, w: Math.min(h.len ?? 1, total - h.step) })))));
    return [{ role: r, color: trackColor(project.tracks[tracks[0]] ?? { color: 0 }), now, notes }];
  }));
  const keyText = (k: Project['key']) => `${pitchClassName(k.root)} ${tl(SCALES[k.scale].label)}`;
  const why = $derived(cand ? [
    cand.from.length && role !== 'beat' ? tl('Fits the {parts}', { parts: cand.from.map((r) => tl(ROLE_LABEL[r]).toLowerCase()).join(' · ') }) : '',
    cand.take.scored.good.length ? tl('Picked for: {why}', { why: cand.take.scored.good.map((g) => tl(TERM_LABELS[g])).join(', ') }) : '',
  ].filter(Boolean).join(' · ') : '');
  const nameOf = (s: Stage) => tl(LABEL[s]);
</script>

<svelte:window onkeydowncapture={onKey} onkeyupcapture={onKeyUp} />

{#snippet shapes()}
  {#if role}
    <div class="opt"><span id="g-shape">{role === 'beat' ? tl('Rhythm') : tl('Shape')}</span>
      <div class="chips" role="group" aria-labelledby="g-shape">
        {#each STYLES[SHAPE_KIND[role]] as s (s.id)}
          <button class:sel={gen.shape[role] === s.id} aria-pressed={gen.shape[role] === s.id} title={s.hint ? tl(s.hint) : undefined} onclick={() => setShape(s.id)}>{tl(s.label)}</button>
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

<div class="guide" data-guide={stage}>
  <header>
    <button class="ic" onclick={() => exit(false)} aria-label={tl('Leave the guide')} title={tl('Leave the guide')}><Icon name="close" size={18} /></button>
    <nav aria-label={tl('Stages')}>
      <ol>
        {#each stages as s, i (s)}
          {@const done = isRole(s) ? filled[s] : s === 'style' ? started : !!song}
          <li>
            <button class:cur={s === stage} class:done class:off={isRole(s) && skipped.includes(s)} aria-current={s === stage ? 'step' : undefined}
              disabled={!canOpen(s) || starting !== null} onclick={() => s !== stage && void go(s)}>
              <span class="dot">{done ? '✓' : i + 1}</span><span class="nm">{nameOf(s)}</span>
            </button>
          </li>
        {/each}
      </ol>
    </nav>
  </header>

  <div class="body">
    <div class="col">
      <div class="lead">
        <h1 tabindex="-1" bind:this={titleEl}>{tl(TITLE[stage])}</h1>
        <p>{tl(WHY[stage])}</p>
      </div>

      {#if stage === 'style'}
        <div class="styles" aria-busy={starting !== null}>
          {#each GENRES as g (g.id)}
            <button class:sel={genre?.id === g.id} class:busy={starting === g.id} disabled={starting !== null && starting !== g.id} onclick={() => void pickStyle(g)}>
              <b>{tl(g.label)}</b>
              <small>{g.bpm} BPM · {keyText(g.key)}</small>
              <small>{tl(MOOD_DEFS[g.mood].label)}</small>
            </button>
          {/each}
        </div>
        {#if anyFilled && started}<p class="cap">{tl('Another style starts this beat over.')}</p>{/if}
      {:else if stage === 'song'}
        <div class="chips forms" role="group" aria-label={tl('Form')}>
          {#each SONG_FORMS as f (f.id)}
            <button class:sel={!!song && form === f.id} aria-pressed={!!song && form === f.id} onclick={() => layOut(f.id)}>{tl(f.label)}</button>
          {/each}
        </div>
        <p class="cap">{song ? tl(SONG_FORMS.find((f) => f.id === form)!.hint) : tl('This project has a timeline already. Pick a form to lay it out anew.')}</p>

        <div class="song" role="group" aria-label={tl('Song')} style:--bars={Math.max(1, songBars)}>
          <div class="marks">
            {#each sections as s (s.bar)}
              <button class:sel={here >= s.bar && here < s.bar + s.bars} style:grid-column="{s.bar + 1} / span {s.bars}" onclick={() => { hush(); onPlayFrom(s.bar); }}
                aria-label={tl('Play from {name}, bar {n}', { name: s.label, n: s.bar + 1 })}>{s.label}</button>
            {/each}
          </div>
          {#each project.tracks as t, i}
            {#if project.arr.some((b) => b.track === i)}
              <div class="row" title={t.name} style:--c={trackColor(t)}>
                {#each project.arr.filter((b) => b.track === i) as b (b.start)}<span class:alt={b.scene !== scene} style:grid-column="{b.start + 1} / span {b.bars}"></span>{/each}
              </div>
            {/if}
          {/each}
          {#if here >= 0}<i class="head" style:left="{((here + pos.step / 16) / songBars) * 100}%"></i>{/if}
        </div>
        <p class="cap">{tl('{n} bars · {time}', { n: songBars, time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` })} · {tl('Tap a section to hear it')}</p>

        <div class="act">
          <button class="big" class:on={playing} onclick={playSong}><Icon name={playing ? 'stop' : 'play'} size={18} /> {playing ? tl('Stop') : tl('Play the song')}</button>
        </div>
        <label class="name">{tl('Project name')}
          <input value={projectName} maxlength="60" onchange={(e) => { if (e.currentTarget.value.trim()) onRename(e.currentTarget.value); else e.currentTarget.value = projectName; }} />
        </label>
        <div class="act">
          <button class="wide" disabled={busy} onclick={() => { stopAll(); onWav(); }}>{tl('Save WAV')}</button>
          <button class="wide" disabled={busy} onclick={onLink}>{tl('Share a link to this beat')}</button>
        </div>
      {:else if role}
        <div class="lanes" style:--steps={total}>
          {#each lanes as l (l.role)}
            <div class="lane" class:now={l.now} class:dim={alone && !l.now} style:--c={l.color}>
              <span class="who"><KindIcon kind={ROLE_KIND[l.role]} size={16} /> {tl(ROLE_LABEL[l.role])}</span>
              <div class="notes">
                {#each l.notes as n}<span style:left="{(n.x / total) * 100}%" style:top="{n.y * 100}%" style:width="calc({(n.w / total) * 100}% - 1px)"></span>{/each}
                {#if head >= 0}<i class="head" style:left="{((head % total) / total) * 100}%"></i>{/if}
              </div>
            </div>
          {/each}
        </div>

        <div class="act">
          <button class="ic" class:on={listening} aria-pressed={listening} onclick={() => (listening ? hush() : void listen())} aria-label={listening ? tl('Stop listening') : tl('Listen')}>
            <Icon name={listening ? 'stop' : 'play'} size={18} />
          </button>
          <button class="wide roll" onclick={() => make(true)}><Icon name="dice" size={18} /> {cand || !filled[role] ? tl('Another') : tl('Try another')}</button>
          {#if history.length > 1}
            <button class="ic" onclick={() => browse(-1)} disabled={at >= history.length - 1} aria-label={tl('Previous take')}><Icon name="left" size={18} /></button>
            <button class="ic" onclick={() => browse(1)} disabled={at <= 0} aria-label={tl('Next take')}><Icon name="right" size={18} /></button>
          {/if}
          {#if lanes.length > 1}
            <button class="ic txt" class:sel={alone} aria-pressed={alone} onclick={() => { alone = !alone; void listen(); }}>{tl('Alone')}</button>
          {/if}
        </div>
        <p class="cap" role="status">{why || tl('This part is in the beat. Go on, or try another in its place.')}</p>

        {#if sounds.length}
          <div class="opt"><span>{tl('Sound')}</span>
            {#each sounds as shelf (shelf.label)}
            {#if shelf.label}<span>{tl(shelf.label)}</span>{/if}
            <div class="chips" role="group" aria-label={shelf.label ? tl(shelf.label) : tl('Sound')}>
              {#each shelf.presets as s (s.id)}<button class:sel={sound === s.id} aria-pressed={sound === s.id} onclick={() => setSound(s.id)}>{tl(s.name)}</button>{/each}
            </div>
            {/each}
          </div>
        {/if}
        {#if role === 'beat'}{@render shapes()}{/if}
        <div class="act between">
          <button class="more" aria-expanded={tune} aria-controls="g-tune" onclick={() => (tune = !tune)}>{tl('Mood, shape, density, tempo')} <Icon name={tune ? 'up' : 'caret-down'} size={16} /></button>
          {#if after !== 'song'}<button class="more finish" onclick={finish} title={tl('Fill in the missing parts and lay out the song')}><Icon name="spark" size={16} /> {tl('Finish for me')}</button>{/if}
        </div>
        {#if tune}
          <div id="g-tune" class="tune">
            {#if role !== 'beat'}{@render shapes()}{/if}
            <div class="opt"><span id="g-mood">{tl('Mood')}</span>
              <div class="chips" role="group" aria-labelledby="g-mood">
                {#each MOODS as m (m.id)}<button class:sel={gen.mood === m.id} aria-pressed={gen.mood === m.id} title={tl(MOOD_DEFS[m.id as MoodId].hint)} onclick={() => setMood(m.id as MoodId)}>{tl(m.label)}</button>{/each}
              </div>
            </div>
            <div class="opt"><span id="g-dens">{tl('Density')}</span>
              <div class="chips" role="group" aria-labelledby="g-dens">
                {#each DENSITY as d}<button class:sel={gen.density === d.v} aria-pressed={gen.density === d.v} onclick={() => setDensity(d.v)}>{tl(d.label)}</button>{/each}
              </div>
            </div>
            {#if !anyFilled}
              <div class="opt"><span id="g-len">{tl('Length')}</span>
                <div class="chips" role="group" aria-labelledby="g-len">
                  {#each BARS as n}<button class:sel={wantBars === n} aria-pressed={wantBars === n} onclick={() => setBars(n)}>{barsText(n)}</button>{/each}
                </div>
              </div>
            {/if}
            <div class="opt"><span>{tl('Tempo')}</span>
              <div class="bpm">
                <button onclick={() => setBpm(-1)} aria-label={tl('Slower')}>−</button><output>{project.bpm} BPM</output><button onclick={() => setBpm(1)} aria-label={tl('Faster')}>+</button>
              </div>
            </div>
          </div>
        {/if}
      {/if}
    </div>
  </div>

  {#if stage !== 'style'}
    <footer>
      <div class="col foot">
        <button class="plain" onclick={back} disabled={stages.indexOf(stage) === 0} aria-label={tl('Back')}><Icon name="left" size={18} /><span class="t">{tl('Back')}</span></button>
        {#if role}
          {#if !filled[role]}<button class="plain" onclick={skip} disabled={!next}>{tl('Skip')}</button>{/if}
          <button class="go" onclick={goOn} disabled={!cand && !filled[role]}>
            {cand ? `${tl('Use')} · ` : ''}{after ? tl('Next: {part}', { part: nameOf(after) }) : tl('Next')} ›
          </button>
        {:else}
          <button class="go" onclick={() => exit(true)}>{tl('Open in the editor')} ›</button>
        {/if}
      </div>
    </footer>
  {/if}
</div>

<style>
  .guide { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--surface-0); --ctl: 44px; --r-ctl: 12px;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
  header { flex: 0 0 auto; display: flex; align-items: center; gap: var(--s-1); padding: var(--s-1) var(--s-2); border-bottom: 1px solid var(--divider); }
  nav { flex: 1; min-width: 0; }
  ol { list-style: none; display: flex; justify-content: safe center; gap: 2px; margin: 0; padding: 0; }
  nav button { display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; background: transparent; color: var(--text-2); font-size: var(--fs-label); }
  nav button:disabled { opacity: .55; }
  .dot { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; border: 1px solid currentColor; font-size: var(--fs-caption); }
  nav .done .dot { background: var(--on); color: var(--on-text); }
  nav .cur { color: var(--text-1); font-weight: 600; background: var(--key); }
  nav .off .nm { text-decoration: line-through; }

  .body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .col { max-width: 760px; margin: 0 auto; padding: var(--s-4); display: flex; flex-direction: column; gap: var(--s-3); }
  h1 { margin: 0; font-size: var(--fs-big); line-height: 1.2; letter-spacing: -0.01em; outline: none; }
  .lead p { margin: var(--s-1) 0 0; font-size: var(--fs-title); line-height: 1.4; color: var(--text-2); }
  .cap { margin: 0; font-size: var(--fs-label); color: var(--text-2); min-height: 1.3em; }

  .styles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--s-2); }
  .styles button { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; min-height: 76px; padding: var(--s-2) var(--s-3); text-align: left; background: var(--surface-1); }
  .styles b { font-size: var(--fs-title); }
  .styles small { font-size: var(--fs-caption); color: var(--text-2); }
  .styles .busy { background: var(--on); color: var(--on-text); opacity: 1; }
  .styles .busy small { color: inherit; }

  .lanes { display: flex; flex-direction: column; gap: 4px; }
  .lane { display: flex; align-items: stretch; gap: var(--s-2); height: 40px; }
  .lane.now { height: 84px; }
  .lane.dim { opacity: .35; }
  .who { flex: 0 0 92px; display: flex; align-items: center; gap: 6px; font-size: var(--fs-label); color: var(--text-2); }
  .who :global(svg) { color: var(--c); }
  .now .who { color: var(--text-1); font-weight: 600; }
  .notes { position: relative; flex: 1; overflow: hidden; border-radius: var(--r-cell); background:
    repeating-linear-gradient(90deg, var(--divider) 0 1px, transparent 1px calc(100% * 4 / var(--steps))) var(--surface-1); }
  .now .notes { box-shadow: inset 0 0 0 1px var(--c); }
  .notes span { position: absolute; height: 5px; min-width: 2px; margin-top: -2px; border-radius: 2px; background: var(--c); opacity: .7; }
  .now .notes span { height: 8px; margin-top: -4px; opacity: 1; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--text-1); pointer-events: none; }

  .act { display: flex; gap: var(--s-2); align-items: center; }
  .ic { flex: 0 0 auto; }
  .ic.txt { padding: 0 var(--s-3); }
  header .ic { background: transparent; }
  .on { background: var(--on); color: var(--on-text); }
  .wide { flex: 1; min-width: 0; }
  .roll { display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); font-weight: 600; }
  .big { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: 52px; font-size: var(--fs-title); font-weight: 600; }
  .opt { display: flex; align-items: center; gap: var(--s-2); }
  .opt > span { flex: 0 0 92px; font-size: var(--fs-label); color: var(--text-2); }
  .chips { flex-wrap: wrap; gap: 6px; }
  .chips button { padding: 0 14px; font-size: var(--fs-label); }
  .forms button { flex: 1; }
  .between { justify-content: space-between; }
  .more { white-space: nowrap; font-size: var(--fs-label); display: inline-flex; align-items: center; gap: 6px; padding: 0; background: transparent; color: var(--text-2); }
  .finish { font-weight: 600; }
  .tune { display: flex; flex-direction: column; gap: var(--s-3); }
  .bpm { display: flex; align-items: center; gap: var(--s-2); }
  .bpm output { min-width: 5em; text-align: center; }

  .song { position: relative; display: flex; flex-direction: column; gap: 3px; }
  .marks, .row { display: grid; grid-template-columns: repeat(var(--bars), minmax(0, 1fr)); }
  .marks button { min-width: 0; padding: 0 2px; font-size: var(--fs-caption); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: var(--r-cell); }
  .row { height: 16px; background: var(--surface-1); border-radius: 3px; }
  .row span { background: var(--c); border-radius: 3px; margin-right: 1px; }
  .row .alt { background: repeating-linear-gradient(135deg, var(--c) 0 5px, color-mix(in srgb, var(--c) 65%, var(--surface-0)) 5px 10px); }
  .name { display: flex; align-items: center; gap: var(--s-2); font-size: var(--fs-label); color: var(--text-2); }
  .name input { flex: 1; min-width: 0; padding: 0 var(--s-3); font-size: var(--fs-title); background: var(--surface-1); user-select: text; -webkit-user-select: text; }

  footer { flex: 0 0 auto; border-top: 1px solid var(--divider); background: var(--surface-1); }
  .foot { flex-direction: row; align-items: center; gap: var(--s-1); padding-block: var(--s-2); }
  .plain { display: inline-flex; align-items: center; gap: 4px; padding: 0 var(--s-2); background: transparent; color: var(--text-2); white-space: nowrap; }
  .go { margin-left: auto; min-width: 0; min-height: 48px; padding: 0 var(--s-4); font-weight: 700; white-space: nowrap; color: var(--on-text); background: var(--on); }

  @media (max-width: 599px) {
    .col { padding: var(--s-3); }
    nav button { padding: 0 4px; min-width: 38px; justify-content: center; }
    nav button:not(.cur) .nm, .plain .t { display: none; }
    /* a long word at the open stage: the row scrolls */
    ol { overflow-x: auto; scrollbar-width: none; }
    h1 { font-size: var(--fs-display); }
    .lead p { font-size: var(--fs-body); }
    .styles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .styles button { min-height: 68px; }
    .lane { height: 28px; }
    .lane.now { height: 64px; }
    .who { flex-basis: 76px; }
    .opt { flex-direction: column; align-items: stretch; gap: 4px; }
    .opt > span { flex-basis: auto; }
    .chips:not(.forms) { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .chips.forms button { flex: 1; }
    .foot { padding: var(--s-2); }
    .go { padding: 0 var(--s-3); }
    .name { flex-direction: column; align-items: stretch; }
    .name input { flex: 0 0 auto; }
  }
  @media (max-width: 380px) {
    header { padding: var(--s-1); gap: 0; }
    ol { gap: 0; }
    nav button { padding: 0 2px; min-width: 34px; }
    /* «Take · Next: Chords» is longer than the row in some languages: it takes a second line */
    .plain { flex: 0 0 auto; padding: 0 var(--s-1); font-size: var(--fs-label); }
    .go { white-space: normal; line-height: 1.2; font-size: var(--fs-label); }
  }
  /* a phone on its side: the parts get thinner, so the buttons under them are in sight */
  @media (orientation: landscape) and (max-height: 500px) {
    .col { padding-block: var(--s-2); gap: var(--s-2); }
    h1 { font-size: var(--fs-title); }
    .lead p { display: none; }
    .lane { height: 18px; }
    .lane.now { height: 48px; }
  }
  @media (prefers-reduced-motion: no-preference) { .lane { transition: height .18s ease-out; } }
</style>
