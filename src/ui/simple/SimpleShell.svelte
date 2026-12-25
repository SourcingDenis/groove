<script lang="ts" module>
  export type MorePage = 'tempo' | 'share' | 'song' | 'mixer' | 'mixer-full' | 'live' | 'ideas' | 'tracks' | 'sound';
</script>

<script lang="ts">
  import { openHelp } from '../help/state.svelte';
  import { onMount, type Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import Icon from '../Icon.svelte';
  import Sheet from '../Sheet.svelte';
  import { notify, notifyUndo } from '../toast.svelte';
  import { closeTopSheet } from '../sheets';
  import { longhold } from '../longhold';
  import { holdsNotes } from '../../engine/sequencer';
  import { newSeed } from '../../lab/generate';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import type { Performer } from '../../live/perform';
  import { CLIP_COLORS, type Key, type Project, type ScaleId, type TrackKind } from '../../model';
  import { pitchClassName, SCALES } from '../../notes';
  import { tapTempo } from '../../tempo';
  import type { UserPreset } from '../../presets';
  import { canFold, columnOf, columns, drumTracks, hasClip, isDrum, usedScenes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import { MAX_TRACKS, type NewTrack } from '../../tracks';
  import { kitView, setFolded } from '../kitView.svelte';
  import Hint from '../Hint.svelte';
  import { dismissHint, hintSeen } from '../../tour';
  import { autoGenerateLeft, INSTALL_HINT, installOffer, PHONE_HINTS, usedAutoGenerate, type InstallEnv } from '../../welcome';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';
  import SimpleClip from './SimpleClip.svelte';
  import SimpleGrid from './SimpleGrid.svelte';
  import SimpleSong from './SimpleSong.svelte';
  import SimpleSound from './SimpleSound.svelte';
  import SimpleMixer from './SimpleMixer.svelte';
  import SimpleGen from './SimpleGen.svelte';
  import { gen, type Ghost } from './gen.svelte';
  import { ROLE_KIND, roleOf, type Role } from '../../lab/build';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    performer: Performer;
    pos: PlayPosition;
    playing: boolean;
    projectName: string;
    canUndo: boolean;
    canRedo: boolean;
    userPresets: UserPreset[];
    metro: boolean;
    /** the one-time hints are on: this person came through the start screen */
    hints: boolean;
    /** what the "put it on the home screen" card needs to know about this device and visit */
    install: Omit<InstallEnv, 'playing' | 'dismissed'>;
    onInstall: () => void;
    recNotes: boolean;
    /** the count-in's beat, null when not counting */
    count: number | null;
    recSet: boolean;
    busy: boolean;
    renderHint: string;
    stemsHint: string;
    /** the audio made on the Share page, kept until the project changes */
    rendered: { name: string; size: number } | null;
    onToggle: () => void;
    onProjects: () => void;
    /** back to the projects screen */
    onHome: () => void;
    onSettings: () => void;
    /** Undo is held, and let go */
    onHold: () => void;
    onLetGo: () => void;
    onHistory: () => void;
    onMetro: () => void;
    onRecNotes: () => void;
    canCapture: boolean;
    onCapture: () => void;
    onRecSet: () => void;
    onRender: () => void;
    onStems: () => void;
    onLive: () => void;
    onShareLink: () => void;
    onShareAudio: () => void;
    onSaveAudio: () => void;
    /** play the song, making it from the rows first when there is none */
    onSong: () => void;
    songFrom: number | null;
    onSongFrom: (bar: number | null) => void;
    onPlayFrom: (bar: number) => void;
    /** the full step editor for a step of the current scene */
    onStep: (track: number, step: number) => void;
    /** the track the full sound page shows */
    onSoundTrack: (track: number) => void;
    ideas: Snippet;
    mixer: Snippet;
    arrange: Snippet;
    live: Snippet;
    sound: Snippet;
  }
  let p: Props = $props();

  const cols = $derived(columns(p.project, kitView.folded));
  /** The drums as one column, or each by itself. Screens waiting under this one go on with the column their track is in now. */
  function fold() {
    const now = columns(p.project, !kitView.folded);
    const moved = (id: string) => columnOf(now, cols.find((c) => c.id === id)?.tracks[0] ?? -1)?.id ?? id;
    stack = stack.map((s) => (s.kind === 'clip' || s.kind === 'sound' ? { ...s, col: moved(s.col) } : s));
    menu = null;
    setFolded(!kitView.folded);
  }

  // tap tempo: the page keeps the last taps
  let taps: number[] = [];
  function tap() {
    const r = tapTempo(taps, performance.now());
    taps = r.taps;
    if (r.bpm !== null) p.store.setBpm(r.bpm);
  }

  // --- screens: a stack, mirrored in the browser history so Back (and the iOS swipe) goes back ---
  type Screen = { kind: 'grid' } | { kind: 'clip'; col: string; scene: number } | { kind: 'sound'; col: string; /** the drum of the folded kit to show */ track?: number } | { kind: 'page'; page: MorePage };
  let stack = $state<Screen[]>([{ kind: 'grid' }]);
  const top = $derived(stack[stack.length - 1]);
  const mark = (simple: number) => ({ ...(history.state ?? {}), simple });
  // below the grid lies one more entry (0), so that Back on the grid can be asked about while music plays
  const LEAVE_MS = 3000;
  let leaveAsked = 0;
  onMount(() => {
    if (typeof history.state?.simple === 'number') history.replaceState(mark(1), '');
    else {
      history.replaceState(mark(0), '');
      history.pushState(mark(1), '');
    }
    const pop = (e: PopStateEvent) => {
      const depth = typeof e.state?.simple === 'number' ? e.state.simple : 1;
      if (depth >= stack.length) return;
      // Back closes what lies on top of the screen before it leaves the screen
      if (closeTopSheet()) { history.pushState(mark(stack.length), ''); return; }
      if (depth > 0) { stack = stack.slice(0, depth); return; }
      if (p.playing && Date.now() - leaveAsked > LEAVE_MS) {
        leaveAsked = Date.now();
        history.pushState(mark(1), '');
        notify(tl('Press Back again to leave'), LEAVE_MS);
        return;
      }
      history.back();
      // nothing to go back to (the installed app opens here): this entry is the grid's now, the next Back closes the app
      setTimeout(() => { if (history.state?.simple === 0) history.replaceState(mark(1), ''); }, 400);
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  });
  function push(s: Screen) {
    stack = [...stack, s];
    history.pushState({ ...(history.state ?? {}), simple: stack.length }, '');
    window.scrollTo(0, 0);
  }
  /** swap the top screen (moving between clips of a scene is not a step back) */
  function swap(s: Screen) {
    stack = [...stack.slice(0, -1), s];
  }
  function back() {
    if (stack.length > 1) history.back();
  }
  /** Back to the clip grid from wherever the person is (an idea or a project was just put there). */
  export function home() {
    more = false;
    menu = null;
    if (stack.length < 2) return;
    // one step through the history, so the browser's Back stack stays in step with `stack`
    history.go(1 - stack.length);
    // if no popstate comes (entries lost), do not leave the person on the old screen
    setTimeout(() => { if (stack.length > 1) stack = [{ kind: 'grid' }]; }, 300);
  }
  /** The first screen has two sides: the clips, and the song made of them. */
  let view = $state<'clips' | 'song'>('clips');
  let songMenu = $state(false);
  export function showSong() {
    view = 'song';
    home();
  }
  /** ▶ plays what is on screen: the song on its side, the clips on theirs and in the clip editor. ■ stops either. */
  function toggle() {
    const onSong = top.kind === 'grid' && view === 'song';
    if (!p.playing && onSong) {
      if (!p.project.arr.length) { p.onSong(); return; }
      p.store.setMode('arrangement');
    } else if (!p.playing && (top.kind === 'grid' || top.kind === 'clip')) p.store.setMode('session');
    p.onToggle();
  }
  const colById = (id: string) => cols.find((c) => c.id === id) ?? null;
  // a column that went away (its track was removed) sends the screen back to the grid
  $effect(() => {
    const t = top;
    if ((t.kind === 'clip' || t.kind === 'sound') && !colById(t.col)) stack = [{ kind: 'grid' }];
  });

  const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };
  function openClip(c: Column, scene: number) {
    // an empty slot becomes a clip with its first note
    p.store.selectPattern(scene);
    push({ kind: 'clip', col: c.id, scene });
    if (!p.hints) return;
    dismissHint(PHONE_HINTS.grid.id); // the gesture the card teaches has just been used
    hintTick++;
    // a newcomer's first empty clips open with the generator already holding a take: a line to hear beats a blank roll
    if (c.kind !== 'sampler' && !hasClip(p.project, c, scene) && !(isDrum(c.kind) && drumTracks(p.project).some((t) => p.project.patterns[scene].has[t])) && autoGenerateLeft(storage())) {
      usedAutoGenerate(storage());
      gen.open = true;
    }
  }
  function openSound(c: Column, track?: number) {
    push({ kind: 'sound', col: c.id, track });
  }
  function openPage(page: MorePage) {
    more = false;
    if (top.kind === 'page' && top.page === page) return;
    push({ kind: 'page', page });
  }
  /** Open a page of the ⋯ menu from outside (the start screen sends a newcomer to Ideas). */
  export function goPage(page: MorePage) {
    openPage(page);
  }

  // the shell opens anew with every project: accepted parts belong to the one before
  gen.chain = { scene: -1, parts: [] };

  // --- adding instruments ---
  const canAdd = $derived(p.project.tracks.length < MAX_TRACKS);
  function add(kind: NewTrack | 'beat') {
    const before = p.project.tracks.length;
    if (kind === 'beat') {
      p.store.addBeat();
    } else p.store.addTrack(kind);
    if (p.project.tracks.length === before) return;
    const added = columnOf(columns(p.store.get(), kitView.folded), before);
    if (added) openSound(added, kind === 'beat' ? undefined : before);
  }

  // --- the clip menu (hold a clip) ---
  let menu = $state<{ col: string; scene: number } | null>(null);
  const menuCol = $derived(menu ? colById(menu.col) : null);
  function duplicate() {
    if (!menu || !menuCol) return;
    const to = p.store.duplicateClips(menuCol.tracks, menu.scene);
    menu = null;
    if (to >= 0) notifyUndo(tl('Clip duplicated'), p.store);
  }
  /** Four variations of a clip, as different as possible, into the empty scenes below (variation.ts). */
  function vary() {
    if (!menu || !menuCol || menuCol.tracks.length !== 1) return;
    const to = p.store.variationsBelow(menuCol.tracks[0], menu.scene, 'clones', 4, newSeed());
    menu = null;
    if (to.length) notifyUndo(tl('Variations in scenes {a}–{b}', { a: to[0] + 1, b: to[to.length - 1] + 1 }), p.store);
  }
  function remove() {
    if (!menu || !menuCol) return;
    p.store.deleteClips(menuCol.tracks, menu.scene);
    menu = null;
    notifyUndo(tl('Clip deleted'), p.store);
  }
  /** the track plays this clip: it can be stopped alone, at the end of the bar */
  const menuLive = $derived(!!menu && !!menuCol && p.playing && menuCol.tracks.some((t) => p.pos.tracks[t]?.clip === menu!.scene));
  function stopTrack() {
    if (!menuCol) return;
    for (const t of menuCol.tracks) p.engine.stopTrack(t);
    menu = null;
  }
  function recolor(color: number) {
    if (!menuCol) return;
    p.store.setTrackColors(menuCol.tracks, color);
  }
  // --- generating: a bar under the roll, the take drawn on it; the parts go beat, bass, chords, lead, bells ---
  let ghost = $state<Ghost | null>(null);
  function generate(c: Column, scene: number) {
    gen.open = true;
    const t = top;
    if (t.kind === 'clip' && t.col === c.id && t.scene === scene) return;
    openClip(c, scene);
  }
  /** Develop a track's clip of the current scene (asked for from the full Sound page). */
  export function develop(track: number) {
    const c = cols.find((x) => x.tracks.includes(track));
    if (c) generate(c, p.project.current);
  }
  /** the slot already has notes: its bar develops them instead of generating */
  const written = (c: Column, scene: number) => c.tracks.some((t) => holdsNotes(p.project.patterns[scene], t));
  /** the same instrument in another scene, where a take was put or a new clip is to be made */
  function gotoScene(scene: number) {
    const t = top;
    if (t.kind !== 'clip') return;
    p.store.selectPattern(scene);
    swap({ ...t, scene });
  }
  // the bar belongs to the clip screen
  $effect(() => {
    if (top.kind !== 'clip' && gen.open) gen.open = false;
  });
  /** the clip of a role in the scene on screen, adding its instrument when the project has none */
  function gotoRole(role: Role) {
    const t = top;
    if (t.kind !== 'clip') return;
    // the beat opens on its kick
    let c = cols.find((x) => x.kind === (role === 'beat' ? 'kick' : ROLE_KIND[role])) ?? cols.find((x) => roleOf(x.kind) === role);
    if (!c) {
      const kind = ROLE_KIND[role];
      const before = p.project.tracks.length;
      if (kind === 'beat') {
        p.store.addBeat();
      } else p.store.addTrack(kind);
      if (p.project.tracks.length === before) return;
      c = columnOf(columns(p.store.get(), kitView.folded), before) ?? undefined;
      if (!c) return;
    }
    p.store.selectPattern(t.scene);
    swap({ kind: 'clip', col: c.id, scene: t.scene });
  }

  // the kit alone fills the tabs: the open one is kept in sight
  let tabsEl: HTMLDivElement | undefined = $state();
  $effect(() => {
    if (top.kind === 'clip' && top.col) tabsEl?.querySelector('.sel')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  });

  let more = $state(false);
  const PAGES: { id: MorePage; label: string; hint: string }[] = [
    { id: 'ideas', label: 'Ideas', hint: 'Record a hum, catch a spark' },
    { id: 'share', label: 'Share and export', hint: 'Link, audio, stems, recording' },
    { id: 'live', label: 'Play live', hint: 'Record notes, pads, effects, motion' },
    { id: 'tempo', label: 'Tempo and key', hint: 'BPM, swing, key, metronome' },
    { id: 'mixer', label: 'Mixer', hint: 'Levels, pan, sends' },
    { id: 'tracks', label: 'Tracks', hint: 'Rename, reorder, remove' },
  ];
  const pageTitle = (id: MorePage) => (id === 'song' ? tl('Detailed timeline') : id === 'sound' ? tl('Sound') : id === 'mixer-full' ? tl('Mixer') : tl(PAGES.find((x) => x.id === id)?.label ?? ''));
  const onMixer = $derived(top.kind === 'page' && top.page === 'mixer');

  // the rows of the grid are the parts of a song: one tap lines them up on the timeline (one undo step)
  const rowsFilled = $derived(usedScenes(p.project));
  function makeSong() {
    if (!p.store.arrFromScenes(rowsFilled)) return;
    p.onSongFrom(null);
    notifyUndo(tl('Song made from the rows'), p.store);
  }
  // hints close for good, but `hintSeen` reads storage: this counter makes what depends on it look again
  let hintTick = $state(0);
  const seen = (id: string) => { void hintTick; return hintSeen(id); };
  const installKind = $derived(installOffer({ ...p.install, playing: p.playing, dismissed: seen(INSTALL_HINT.id) }));
  const songHintOn = $derived(p.hints && rowsFilled.length >= 2 && !p.project.arr.length && seen(PHONE_HINTS.grid.id) && !seen(PHONE_HINTS.song.id));

  const colName = colLabel;
  const color = (c: Column) => `var(--clip-${c.color % 14})`;
  const recording = $derived(p.recNotes || p.recSet);
</script>

{#snippet foldKit()}
  {#if canFold(p.project)}
    <button class="fold" onclick={fold} aria-label={kitView.folded ? tl('Unfold drums') : tl('Fold drums')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={kitView.folded ? 'M9 7l-5 5 5 5M15 7l5 5-5 5' : 'M4 7l5 5-5 5M20 7l-5 5 5 5'} /></svg>
      <span>{kitView.folded ? tl('Unfold') : tl('Fold')}</span>
    </button>
  {/if}
{/snippet}

<div class="simple">
  <!-- header: changes with the screen -->
  <header class:home={top.kind === 'grid'}>
    {#if top.kind === 'grid'}
      <button class="ic" onclick={p.onHome} aria-label={tl('All projects')}><Icon name="left" size={20} /></button>
      <button class="title" onclick={p.onProjects} aria-haspopup="dialog">{p.projectName}</button>
      <button class="ic" data-tour="simple-more" onclick={() => (more = true)} aria-haspopup="dialog" aria-label={tl('More')}>⋯</button>
      <div class="sides" data-tour="simple-sides">
        <div class="seg" role="group" aria-label={tl('Clips or song')}>
          <button class:sel={view === 'clips'} aria-pressed={view === 'clips'} onclick={() => (view = 'clips')}>{tl('Clips')}</button>
          <button class:sel={view === 'song'} aria-pressed={view === 'song'} onclick={() => (view = 'song')}>{tl('Song')}</button>
        </div>
        {@render foldKit()}
        {#if view === 'song'}<button class="songm" onclick={() => (songMenu = true)} aria-haspopup="dialog">{tl('Song tools')}</button>{/if}
      </div>
    {:else if top.kind === 'clip'}
      {@const cur = colById(top.col)}
      {@const scene = top.scene}
      <button class="ic" onclick={back} aria-label={tl('Back')}><Icon name="left" size={20} /></button>
      <div class="tabs" role="tablist" aria-label={tl('Clips of this scene')} bind:this={tabsEl}>
        {#each cols as c (c.id)}
          <button role="tab" aria-selected={c.id === top.col} class:sel={c.id === top.col} style:color={color(c)}
            onclick={() => swap({ kind: 'clip', col: c.id, scene })}>{colName(c)}</button>
        {/each}
      </div>
      {#if cur}<button class="ic" style:color={color(cur)} onclick={() => openSound(cur)} aria-label={tl('Sound of {name}', { name: colName(cur) })}><KindIcon kind={cur.kind} preset={p.project.tracks[cur.tracks[0]].preset} /></button>{/if}
    {:else if top.kind === 'sound'}
      {@const cur = colById(top.col)}
      <button class="ic" onclick={back} aria-label={tl('Back')}><Icon name="left" size={20} /></button>
      <span class="title">{cur ? colName(cur) : ''}</span>
      <button class="done" onclick={back}>{tl('Done')}</button>
    {:else}
      <button class="ic" onclick={back} aria-label={tl('Back')}><Icon name="left" size={20} /></button>
      <span class="title">{pageTitle(top.page)}</span>
      {#if onMixer && canFold(p.project)}{@render foldKit()}{:else}<span class="ic" aria-hidden="true"></span>{/if}
    {/if}
  </header>

  <main>
    {#if top.kind === 'grid' && view === 'song'}
      <SimpleSong project={p.project} store={p.store} pos={p.pos} playing={p.playing} {cols} bind:menu={songMenu} songFrom={p.songFrom} onSongFrom={p.onSongFrom}
        onPlayFrom={p.onPlayFrom} onFromRows={makeSong} onClips={() => (view = 'clips')} onTimeline={() => openPage('song')} />
    {:else if top.kind === 'grid'}
      {#if p.hints}
        <div class="hintbar">
          {#if songHintOn}
            <Hint id={PHONE_HINTS.song.id} text={PHONE_HINTS.song.text} onclose={() => hintTick++}
              action={{ label: PHONE_HINTS.song.action, run: () => { makeSong(); view = 'song'; } }} />
          {:else if !seen(PHONE_HINTS.grid.id)}
            <Hint id={PHONE_HINTS.grid.id} text={PHONE_HINTS.grid.text} onclose={() => hintTick++} />
          {:else if installKind === 'prompt'}
            <Hint id={INSTALL_HINT.id} text={INSTALL_HINT.prompt.text} onclose={() => hintTick++}
              action={{ label: INSTALL_HINT.prompt.action, run: p.onInstall }} />
          {:else if installKind === 'ios'}
            <Hint id={INSTALL_HINT.id} text={INSTALL_HINT.ios.text} onclose={() => hintTick++} />
          {/if}
        </div>
      {/if}
      <SimpleGrid project={p.project} engine={p.engine} pos={p.pos} playing={p.playing} {cols} {canAdd}
        onOpen={openClip} onMenu={(c, s) => { menu = { col: c.id, scene: s }; if (p.hints) { dismissHint(PHONE_HINTS.grid.id); hintTick++; } }} onSound={(c) => openSound(c)} onAdd={add} />
    {:else if top.kind === 'clip'}
      {@const cur = colById(top.col)}
      {#if cur}
        {#key `${top.col}:${top.scene}`}
          <!-- the roll, and under it the generator; sideways, side by side -->
          <div class="edit">
            <SimpleClip project={p.project} store={p.store} engine={p.engine} pos={p.pos} playing={p.playing} col={cur} scene={top.scene} onStep={p.onStep} {ghost}
              onDrum={(t) => { const c = cols.find((x) => x.tracks.includes(t)); if (c) swap({ kind: 'clip', col: c.id, scene: top.kind === 'clip' ? top.scene : 0 }); }} />
            {#if gen.open}
              <SimpleGen project={p.project} store={p.store} engine={p.engine} {cols} col={cur} scene={top.scene} {canAdd} bind:ghost onGoto={gotoRole} onScene={gotoScene} />
            {/if}
          </div>
        {/key}
      {/if}
    {:else if top.kind === 'sound'}
      {@const cur = colById(top.col)}
      {#if cur}
        <SimpleSound project={p.project} store={p.store} engine={p.engine} performer={p.performer} col={cur} track={top.track} userPresets={p.userPresets}
          onMore={(t) => { p.onSoundTrack(t); openPage('sound'); }} />
      {/if}
    {:else if top.page === 'mixer'}
      <SimpleMixer project={p.project} store={p.store} engine={p.engine} {cols} onMore={() => openPage('mixer-full')} />
    {:else}
      <div class="page">
        {#if top.page === 'tempo'}
          <div class="card">
            <span class="lbl">{tl('Tempo')}</span>
            <div class="bpm">
              <button onclick={() => p.store.setBpm(p.project.bpm - 1)} aria-label={tl('Slower')}>−</button>
              <input class="big-in" type="number" inputmode="decimal" min="30" max="300" value={p.project.bpm} aria-label="BPM"
                onchange={(e) => { const n = parseFloat(e.currentTarget.value); if (Number.isFinite(n)) p.store.setBpm(n); }} />
              <button onclick={() => p.store.setBpm(p.project.bpm + 1)} aria-label={tl('Faster')}>+</button>
            </div>
            <button class="tap" onpointerdown={tap} onclick={(e) => { if (e.detail === 0) tap(); }}>{tl('Tap')}</button>
          </div>
          <label class="card">
            <span class="lbl">{tl('Swing')} · {Math.round(p.project.swing * 100)}%</span>
            <input type="range" min="0" max="0.6" step="0.01" value={p.project.swing} data-reset="0" oninput={(e) => p.store.setSwing(+e.currentTarget.value)} />
          </label>
          <button class="card toggle" class:on={p.metro} aria-pressed={p.metro} onclick={p.onMetro}><Icon name="metronome" /> {tl('Metronome')}</button>
          <div class="card">
            <span class="lbl">{tl('Key')}</span>
            <div class="roots" role="group" aria-label={tl('Root')}>
              {#each Array.from({ length: 12 }, (_, i) => i) as pc}
                <button class:sel={p.project.key.root === pc} aria-pressed={p.project.key.root === pc}
                  onclick={() => p.store.setKey({ ...p.project.key, root: pc } as Key)}>{pitchClassName(pc)}</button>
              {/each}
            </div>
            <div class="scales" role="group" aria-label={tl('Scale')}>
              {#each Object.entries(SCALES) as [id, sc]}
                <button class:sel={p.project.key.scale === id} aria-pressed={p.project.key.scale === id}
                  onclick={() => p.store.setKey({ ...p.project.key, scale: id as ScaleId })}>{tl(sc.label)}</button>
              {/each}
            </div>
          </div>
        {:else if top.page === 'share'}
          <button class="card item primary" disabled={p.busy} onclick={p.onShareLink}>
            <b>{tl('Share a link to this beat')}</b><small>{tl('Whoever opens it can play it and make their own version.')}</small>
          </button>
          <!-- two steps on purpose: the system share sheet only opens from a tap, and a render is too long to wait out inside one -->
          {#if p.rendered}
            <button class="card item primary" onclick={p.onShareAudio}>
              <b>{tl('Share the audio')} ↗</b><small>{p.rendered.name} · {(p.rendered.size / 1048576).toFixed(1)} MB</small>
            </button>
            <button class="card item" onclick={p.onSaveAudio}><b>{tl('Save the audio to this device')}</b><small>{p.rendered.name}</small></button>
          {:else}
            <button class="card item" disabled={p.busy || p.recSet} onclick={p.onRender}>
              <b>{p.busy ? tl('Making the audio…') : tl('Make audio to share')}</b><small>{p.renderHint}</small>
            </button>
          {/if}
          <button class="card item" disabled={p.busy || p.recSet} onclick={p.onStems}><b>{tl('Export stems (ZIP)')}</b><small>{p.stemsHint}</small></button>
          <button class="card item" disabled={p.busy || p.recSet} onclick={p.onLive}><b>{tl('Export to Ableton Live')}</b><small>{tl('Clips, scenes and the arrangement as notes and as sound, in a ZIP. For Live 11.3 and later.')}</small></button>
          <span class="lbl sect">{tl('Record')}</span>
          <button class="card item" class:on={p.recSet} aria-pressed={p.recSet} disabled={p.busy && !p.recSet} onclick={p.onRecSet}>
            <b>{p.recSet ? tl('Stop and save') : tl('Record set')}</b><small>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</small>
          </button>
        {:else if top.page === 'song'}
          {@render p.arrange()}
        {:else if top.page === 'mixer-full'}
          {@render p.mixer()}
        {:else if top.page === 'live'}
          {@render p.live()}
        {:else if top.page === 'ideas'}
          {@render p.ideas()}
        {:else if top.page === 'sound'}
          {@render p.sound()}
        {:else if top.page === 'tracks'}
          <ul class="tracks">
            {#each p.project.tracks as t, i}
              <li style:--c={`var(--clip-${t.color % 14})`}>
                <i class="dot" aria-hidden="true"></i>
                <input value={t.name} aria-label={tl('Track name')} onchange={(e) => p.store.renameTrack(i, e.currentTarget.value)} />
                {#if isDrum(t.kind)}<small>{tl('Drum')}</small>{/if}
                <button onclick={() => p.store.moveTrack(i, i - 1)} disabled={i === 0} aria-label={tl('Move up')}><Icon name="arrow-up" size={16} /></button>
                <button onclick={() => p.store.moveTrack(i, i + 1)} disabled={i === p.project.tracks.length - 1} aria-label={tl('Move down')}><Icon name="arrow-down" size={16} /></button>
                <button class="danger" onclick={() => { p.store.removeTrack(i); notifyUndo(tl('Track removed'), p.store); }} disabled={p.project.tracks.length <= 1} aria-label={tl('Remove {name}', { name: t.name })}><Icon name="close" size={16} /></button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </main>

  <!-- bottom: undo, redo, play. In the clip editor also the generator. -->
  <footer>
    <button class="ic" onclick={() => p.store.undo()} use:longhold={{ start: p.onHold, end: p.onLetGo }} disabled={!p.canUndo} aria-label={tl('Undo')}><Icon name="undo" size={22} /></button>
    <button class="ic" onclick={() => p.store.redo()} disabled={!p.canRedo} aria-label={tl('Redo')}><Icon name="redo" size={22} /></button>
    <span class="mid">
      {#if top.kind === 'clip'}
        {@const cur = colById(top.col)}
        {#if cur}<button class="gen" class:on={gen.open} aria-pressed={gen.open} onclick={() => (gen.open ? (gen.open = false) : generate(cur, top.scene))}><Icon name="spark" size={18} /> {written(cur, top.scene) ? tl('Develop') : tl('Generate')}</button>{/if}
      {:else if recording}
        <button class="rec" onclick={() => openPage(p.recNotes ? 'live' : 'share')}><i aria-hidden="true"></i>{p.count === null ? tl('Recording') : tl('Count-in {n}', { n: p.count })}</button>
      {:else}
        {#if p.canCapture && (top.kind === 'sound' || (top.kind === 'page' && top.page === 'live'))}
          <button class="gen" onclick={p.onCapture}>{tl('Capture')}</button>
        {:else}
          <button class="bpm-ro" onclick={() => openPage('tempo')} aria-label={tl('Tempo and key')}>{p.project.bpm} BPM</button>
        {/if}
        <button class="ic" class:cur={onMixer} aria-pressed={onMixer} onclick={() => (onMixer ? back() : openPage('mixer'))} aria-label={tl('Mixer')}>
          <svg class="mx" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 20V9M9.5 20V4M14 20v-8M18.5 20V7" /></svg>
        </button>
      {/if}
    </span>
    <button class="play" data-tour="simple-play" class:on={p.playing} onclick={toggle} aria-label={p.playing ? tl('Stop') : tl('Play')}>
      <Icon name={p.playing ? 'stop' : 'play'} size={28} />
    </button>
  </footer>
</div>

{#if menu && menuCol}
  {@const m = menu}
  {@const c = menuCol}
  <Sheet title={`${colName(c)} · ${p.project.patterns[m.scene].name}`} onClose={() => (menu = null)}>
    {#if menuLive}<button class="mi" onclick={stopTrack}><Icon name="stop" /> {tl('Stop this track')}</button>{/if}
    <button class="mi" onclick={() => { menu = null; openClip(c, m.scene); }}><Icon name="pencil" /> {tl('Edit notes')}</button>
    <button class="mi" onclick={() => { menu = null; generate(c, m.scene); }}><Icon name="spark" /> {written(c, m.scene) ? tl('Develop') : tl('Generate')}</button>
    <button class="mi" onclick={duplicate} disabled={!p.project.patterns.some((pt, i) => i > m.scene && c.tracks.every((t) => !pt.has[t]))}><Icon name="arrow-down" /> {tl('Duplicate below')}</button>
    {#if c.tracks.length === 1}
      <button class="mi" onclick={vary} disabled={!p.project.patterns.some((pt, i) => i > m.scene && !pt.has[c.tracks[0]])}><Icon name="spark" /> {tl('4 variations below')}</button>
    {/if}
    <div class="colors" role="group" aria-label={tl('Colour')}>
      {#each Array.from({ length: 8 }, (_, i) => i) as ci}
        <button style:background={`var(--clip-${ci})`} class:sel={c.color % 8 === ci && c.color < CLIP_COLORS} aria-label={tl('Colour {n}', { n: ci + 1 })} onclick={() => recolor(ci)}></button>
      {/each}
    </div>
    <button class="mi danger" onclick={remove}><Icon name="close" /> {tl('Delete clip')}</button>
  </Sheet>
{/if}

{#if more}
  <Sheet title={tl('More')} onClose={() => (more = false)}>
    {#each PAGES as pg}
      <button class="mi big" onclick={() => openPage(pg.id)}><b>{tl(pg.label)}</b><small>{tl(pg.hint)}</small></button>
    {/each}
    <button class="mi big" onclick={() => { more = false; p.onHistory(); }}><b>{tl('History')}</b><small>{tl('Hear how the beat was, go back')}</small></button>
    <button class="mi big" onclick={() => { more = false; p.onSettings(); }}><b>{tl('Settings')}</b><small>{tl('Language, theme, MIDI, help')}</small></button>
    <button class="mi big" onclick={() => { more = false; openHelp(); }}><b>{tl('Knowledge base')}</b><small>{tl('Every feature, step by step')}</small></button>
  </Sheet>
{/if}

<style>
  /* The page body already pads for the notch and the home bar. Take that padding back and hand it to the header and the footer, so their
     backgrounds reach the screen edges and nothing is padded twice (that cost 47 px at the top and pushed the footer off the bottom). */
  .simple {
    height: 100dvh; display: flex; flex-direction: column; background: var(--surface-0);
    margin: calc(-1 * env(safe-area-inset-top)) calc(-1 * env(safe-area-inset-right)) calc(-1 * env(safe-area-inset-bottom)) calc(-1 * env(safe-area-inset-left));
  }
  header {
    flex: 0 0 auto; display: flex; align-items: center; gap: 4px; min-height: calc(56px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) calc(6px + env(safe-area-inset-right)) 0 calc(6px + env(safe-area-inset-left));
    background: var(--surface-1); border-bottom: 1px solid var(--surface-0);
  }
  header.home { flex-wrap: wrap; }
  .sides { flex: 1 0 100%; display: flex; gap: 8px; padding: 0 6px 8px; }
  .seg { flex: 1 1 auto; display: flex; padding: 2px; border-radius: var(--r-ctl); background: var(--surface-0); }
  .seg button { flex: 1 1 0; min-height: 40px; border: 0; background: transparent; color: var(--text-2); font-size: var(--fs-title); }
  .seg button.sel { background: var(--surface-3); color: var(--text-1); font-weight: 600; }
  .songm { flex: 0 0 auto; min-height: 44px; }
  .fold { flex: 0 0 auto; min-height: 44px; display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; }
  .fold svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* three buttons in a row on the narrowest phones: the arrows alone */
  @media (max-width: 350px) { .fold:has(+ .songm) span { display: none; } .fold:has(+ .songm) { min-width: 44px; justify-content: center; } }
  .ic { min-width: 48px; min-height: 48px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent; border-color: transparent; font-size: 22px; color: var(--text-2); }
  .title { flex: 1 1 auto; min-width: 0; text-align: center; font-size: var(--fs-title); font-weight: 600; color: var(--text-1); background: transparent; border-color: transparent; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .done { background: transparent; border-color: transparent; color: var(--text-1); font-size: var(--fs-title); padding: 0 10px; }
  .tabs { flex: 1 1 auto; min-width: 0; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs button { flex: 0 0 auto; background: transparent; border: 0; border-radius: 0; font-size: var(--fs-title); padding: 0 10px; min-height: 48px; opacity: .55; scroll-snap-align: center; }
  .tabs button.sel { opacity: 1; font-weight: 600; box-shadow: inset 0 -2px 0 currentColor; }
  main { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); }
  .hintbar { flex: 0 0 auto; padding: 0 8px; background: var(--surface-0); }
  .edit { display: contents; }
  .page { flex: 1 1 auto; overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
  footer {
    flex: 0 0 auto; display: flex; align-items: center; gap: 4px; background: var(--surface-1); border-top: 1px solid var(--surface-0);
    padding: 6px calc(8px + env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) calc(8px + env(safe-area-inset-left));
  }
  .mid { flex: 1 1 auto; display: flex; justify-content: center; min-width: 0; }
  .mid { gap: 8px; align-items: center; }
  .bpm-ro { color: var(--text-2); font-size: var(--fs-label); font-variant-numeric: tabular-nums; background: transparent; border-color: transparent; }
  .ic.cur { color: var(--text-1); }
  .mx { fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; }
  .gen { display: inline-flex; align-items: center; gap: 6px; color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-1)); border-radius: 999px; padding: 0 16px; }
  .gen.on { background: var(--accent); color: var(--on-accent); }
  .rec { display: inline-flex; align-items: center; gap: 8px; color: var(--record); background: transparent; border-color: var(--record); border-radius: 999px; }
  .rec i { width: 10px; height: 10px; border-radius: 50%; background: var(--record); }
  .play { width: 60px; height: 60px; border-radius: 50%; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--surface-2); border-color: transparent; color: var(--text-1); }
  .play.on { background: var(--on); color: var(--on-text); }

  /* never squeezed by a tall panel below: the page scrolls instead (a button would otherwise clip its own text) */
  .card { flex: 0 0 auto; background: var(--surface-1); border: 1px solid var(--divider); border-radius: var(--r-panel); padding: 12px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; color: var(--text-1); text-align: left; }
  .card.toggle { flex-direction: row; align-items: center; justify-content: center; font-size: var(--fs-title); min-height: 56px; }
  .card.on { background: var(--on); color: var(--on-text); }
  .card.item small { color: var(--text-2); font-size: var(--fs-label); }
  .card.item.on small { color: inherit; }
  .card.primary { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-1)); }
  .sect { margin-top: 8px; }
  .lbl { font-size: var(--fs-label); color: var(--text-2); }
  .bpm { display: flex; gap: 6px; }
  .bpm button { min-width: 72px; min-height: 64px; font-size: var(--fs-value); }
  .bpm input { flex: 1; min-width: 0; text-align: center; font: inherit; font-size: 36px; font-weight: 600; color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); user-select: text; -webkit-user-select: text; }
  .tap { min-height: 56px; font-size: var(--fs-title); touch-action: manipulation; }
  .roots { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .roots button { min-width: 0; min-height: 48px; padding: 0; font-size: var(--fs-title); }
  .scales { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -4px; padding: 0 4px; }
  .scales::-webkit-scrollbar { display: none; }
  .scales button { flex: 0 0 auto; }
  .roots .sel, .scales .sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  input[type='range'] { width: 100%; accent-color: var(--accent); min-height: var(--ctl); margin: 0; }
  .tracks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .tracks li { display: flex; align-items: center; gap: 6px; background: var(--surface-1); border-radius: var(--r-ctl); padding: 4px 4px 4px 12px; }
  .tracks .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--c); flex: 0 0 auto; }
  .tracks input { flex: 1; min-width: 0; min-height: var(--ctl); font: inherit; color: var(--text-1); background: transparent; border: 0; user-select: text; -webkit-user-select: text; }
  .tracks small { color: var(--text-2); font-size: var(--fs-caption); }
  .tracks button { min-width: var(--ctl); padding: 0; }
  .danger { color: var(--danger); }

  .mi { display: flex; align-items: center; gap: 10px; justify-content: flex-start; min-height: 52px; font-size: var(--fs-title); text-align: left; }
  .mi.big { flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 14px; }
  .mi.big small { color: var(--text-2); font-size: var(--fs-label); }
  .colors { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; padding: 4px 0; }
  .colors button { aspect-ratio: 1; min-height: 0; padding: 0; border-radius: 50%; border: 2px solid transparent; }
  .colors button.sel { border-color: var(--text-1); }

  /* A phone turned sideways is wide and about 400 px tall: the footer becomes a column at the right, the header is slimmer,
     and the screen's height goes to the grid and the piano roll. */
  @media (orientation: landscape) and (max-height: 500px) {
    .simple { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr); }
    header { grid-column: 1 / -1; min-height: calc(44px + env(safe-area-inset-top)); }
    header .ic { min-height: 44px; min-width: 44px; }
    header .tabs button { min-height: 44px; }
    header.home { flex-wrap: nowrap; }
    .sides { flex: 0 0 auto; padding: 0; }
    .seg button { min-width: 88px; min-height: 36px; }
    .songm, .fold { min-height: 40px; }
    main { grid-column: 1; grid-row: 2; padding-right: 0; }
    .edit { display: flex; flex: 1 1 auto; min-height: 0; }
    .edit > :global(.clip) { flex: 1 1 0; min-width: 0; }
    .edit > :global(.gen) { flex: 0 0 min(380px, 54%); overflow-y: auto; border-top: 0; border-left: 1px solid var(--surface-0); }
    footer {
      grid-column: 2; grid-row: 2; flex-direction: column; justify-content: flex-end; gap: 4px; width: calc(96px + env(safe-area-inset-right));
      padding: 6px calc(8px + env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) 8px; border-top: 0; border-left: 1px solid var(--surface-0);
    }
    footer .ic { min-height: 44px; }
    .mid { flex: 1 1 auto; flex-direction: column; justify-content: center; gap: 4px; }
    .gen { flex-direction: column; gap: 2px; padding: 6px 4px; border-radius: 16px; min-height: 52px; font-size: var(--fs-label); max-width: 100%; }
    .rec { padding: 0 8px; font-size: var(--fs-label); }
    .play { width: 56px; height: 56px; }
  }
</style>
