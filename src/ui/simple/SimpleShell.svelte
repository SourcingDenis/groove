<script lang="ts" module>
  import { seenOpen } from '../../place';
  import { writeVariations } from '../variations';
  import DawPicker from '../DawPicker.svelte';
  export type MorePage = 'tempo' | 'share' | 'song' | 'mixer-full' | 'ideas' | 'muse' | 'tracks' | 'sound' | 'visuals';
</script>

<script lang="ts">
  import { MAKE_HASH } from '../site/route';
  import { openHelp } from '../help/state.svelte';
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import Icon, { type IconName } from '../Icon.svelte';
  import Sign from '../Sign.svelte';
  import Sheet from '../Sheet.svelte';
  import Slider from '../Slider.svelte';
  import { notify, notifyUndo } from '../toast.svelte';
  import { closeTopSheet } from '../sheets';
  import { longhold } from '../longhold';
  import { clipsOf, holdsNotes, trackLength } from '../../engine/sequencer';
  import { newSeed } from '../../lab/generate';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import type { Performer } from '../../live/perform';
  import { CLIP_COLORS, type Key, type Project, type ScaleId } from '../../model';
  import { pitchClassName, SCALES } from '../../notes';
  import { strengthOf } from '../../quantize';
  import { tapTempo } from '../../tempo';
  import type { UserPreset } from '../../presets';
  import { canCopyBelow, canFold, canVaryBelow, clipLen, columnOf, columns, drumTracks, hasClip, isDrum, songScenes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import { MAX_TRACKS, NEW_DRUMS, type NewTrack } from '../../tracks';
  import { kitView, setFolded } from '../kitView.svelte';
  import type { MapDoors } from '../map/MapPage.svelte';
  import Hint from '../Hint.svelte';
  import { dismissHint, hintSeen, type TourPlace } from '../../tour';
  import { used } from '../../analytics';
  import { autoGenerateLeft, INSTALL_HINT, installOffer, PHONE_HINTS, usedAutoGenerate, type InstallEnv } from '../../welcome';
  import { setTouch, touch } from '../touch.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';
  import SimpleClip from './SimpleClip.svelte';
  import SimpleGrid from './SimpleGrid.svelte';
  import SimpleSong from './SimpleSong.svelte';
  import SimpleSound from './SimpleSound.svelte';
  import SimpleMixer from './SimpleMixer.svelte';
  import SimpleGen from './SimpleGen.svelte';
  import SimplePlay from './SimplePlay.svelte';
  import { gen, type Ghost } from './gen.svelte';
  import { ROLE_KIND, roleOf, type Role } from '../../lab/build';
  import { trackColor } from '../color';
  import { transition } from './transition';

  interface Props {
    /** two panes: the grid stays on the screen and what a phone would lay over it stands beside it (a tablet) */
    split?: boolean;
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
    onRelease: () => void;
    onLive: () => void;
    onDaw: (daw: import('../../export/daw').AnyDaw) => void;
    onShareLink: () => void;
    /** given when the beat has recordings, which a plain link leaves behind */
    onSendFile?: () => void;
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
    /** the instrument under the fingers on the pads; -1 = the kit */
    playTarget: number;
    onPlayTarget: (t: number) => void;
    playOctave: number;
    onPlayOctave: (o: number) => void;
    /** how strongly playing is pulled to the grid, 0..1 */
    quant: number;
    onQuant: (v: number) => void;
    ideas: Snippet;
    muse: Snippet;
    map: Snippet<[MapDoors]>;
    mixer: Snippet;
    arrange: Snippet;
    sound: Snippet;
    visuals: Snippet;
    /** one suggestion for this project, when there is one and its bar is open */
    next?: Snippet;
    /** opens that bar */
    onNext: () => void;
  }
  let p: Props = $props();

  const cols = $derived(columns(p.project, kitView.folded));
  const colById = (id: string) => cols.find((c) => c.id === id) ?? null;
  const colName = colLabel;
  const color = trackColor;

  // --- screens ---
  // The map is the ground, the other places lie on it: the clips, the pads, the song, the mix. Whatever opens from a place lies on
  // that. The stack is mirrored in the browser history, so Back (and the iOS swipe) unwinds it and ends at the map.
  type Place = TourPlace;
  type Screen =
    | { kind: 'grid' }
    | { kind: 'place'; place: Exclude<Place, 'clips'> }
    | { kind: 'clip'; col: string; scene: number }
    | { kind: 'sound'; col: string; /** the drum of the folded kit to show */ track?: number }
    | { kind: 'page'; page: MorePage };
  const GRID: Screen = { kind: 'grid' };
  const GROUND: Screen[] = [{ kind: 'place', place: 'map' }];

  let stack = $state.raw<Screen[]>(GROUND);
  /** what was asked for: the history follows at once, the screen a moment later */
  let target: Screen[] = GROUND;
  const top = $derived(stack[stack.length - 1]);
  const place = $derived.by<Place>(() => {
    const s = stack[1];
    return s?.kind === 'place' ? s.place : s?.kind === 'grid' || s?.kind === 'clip' ? 'clips' : 'map';
  });
  /** the song is opened from the map and has no key of its own in the bar */
  const tabOf = $derived<Place>(place === 'song' ? 'map' : place);
  const isMap = (s: Screen) => s.kind === 'place' && s.place === 'map';

  // --- two panes ---
  // With room for two the grid never leaves the screen, and whatever a phone shows by itself stands beside it: the map first. On
  // the clips that is the editor, which shows the clip tapped last.
  type ClipScreen = Extract<Screen, { kind: 'clip' }>;
  let chosen = $state<{ col: string; scene: number } | null>(null);
  const followed = $derived.by<ClipScreen | null>(() => {
    if (!p.split) return null;
    const col = (chosen && colById(chosen.col)) ?? cols[0];
    return col ? { kind: 'clip', col: col.id, scene: chosen?.scene ?? p.project.current } : null;
  });
  /** what the screen shows: with two panes, the one beside the grid */
  const view = $derived<Screen>(top.kind === 'grid' && followed ? followed : top);
  /** the clip in the editor: on top of the stack, or, with two panes, the one the grid is followed by */
  function editing(): ClipScreen | null {
    const t = target[target.length - 1];
    const s = t.kind === 'grid' ? followed : t;
    return s?.kind === 'clip' ? s : null;
  }
  /** Another clip in the editor. Moving between clips is not a step back. */
  function edit(col: string, scene: number) {
    clipMenu = null;
    if (p.split) chosen = { col, scene };
    if (target[target.length - 1].kind === 'clip') swap({ kind: 'clip', col, scene });
  }
  /** A clip was tapped in the grid. With two panes the editor goes with the finger, and the generator does not start on every clip it passes. */
  function choose(c: Column, scene: number) {
    const was = editing();
    chosen = { col: c.id, scene };
    if (p.split && was && (was.col !== c.id || was.scene !== scene)) {
      gen.open = false;
      edit(c.id, scene);
    }
  }
  const mark = (simple: number) => ({ ...(history.state ?? {}), simple });

  function show(next: Screen[], then?: () => void) {
    const was = target.length;
    target = next;
    if (next.length > was) for (let i = was + 1; i <= next.length; i++) history.pushState(mark(i), '');
    else if (next.length < was) history.go(next.length - was);
    clipMenu = null;
    transition(() => { stack = target; then?.(); window.scrollTo(0, 0); });
  }
  const push = (s: Screen, then?: () => void) => show([...target, s], then);
  /** Swaps the top screen: moving between the clips of a scene is not a step back. At once, so the generator's loop goes on. */
  function swap(s: Screen) {
    target = [...target.slice(0, -1), s];
    clipMenu = null;
    stack = target;
  }
  const back = () => { if (target.length > 1) history.back(); };
  /** A place of the bar. The one that is open already goes back to where it begins. */
  function goPlace(to: Place) {
    menu = null;
    const next: Screen[] = to === 'map' ? GROUND : [...GROUND, to === 'clips' ? GRID : { kind: 'place', place: to }];
    if (JSON.stringify(target) === JSON.stringify(next)) return;
    used('screen', to);
    show(next);
  }

  // below the map lies one more entry (0), so that Back on the map can be asked about while music plays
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
      if (depth >= target.length) return;
      // Back closes what lies on top of the screen before it leaves the screen
      if (closeTopSheet()) { history.pushState(mark(target.length), ''); return; }
      if (depth > 0) {
        target = target.slice(0, depth);
        clipMenu = null;
        // a swipe has moved the screen already: do not fade it a second time
        transition(() => (stack = target), e.hasUAVisualTransition);
        return;
      }
      if (p.playing && Date.now() - leaveAsked > LEAVE_MS) {
        leaveAsked = Date.now();
        history.pushState(mark(1), '');
        notify(tl('Press Back again to leave'), LEAVE_MS);
        return;
      }
      history.back();
      // nothing to go back to (the installed app opens here): this entry is the map's now, the next Back closes the app
      setTimeout(() => { if (history.state?.simple === 0) history.replaceState(mark(1), ''); }, 400);
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  });

  /** Back to the map from wherever the person is. */
  export function home() {
    more = false;
    goPlace('map');
  }
  /** a place asked for from outside: the tour walks through all of them, an idea was put into the clips */
  export function showPlace(to: Place) {
    more = false;
    goPlace(to);
  }
  export function showSong() {
    goPlace('song');
  }

  /** The clips of a place of the map: its row of the grid, in sight and open. */
  function openRow(scene: number) {
    if (scene >= 0) {
      p.store.selectPattern(scene);
      row = scene;
      if (grid) showRow();
    }
    goPlace('clips');
  }
  /** the row to bring into sight, as soon as the grid is there */
  let row = -1;
  function showRow() {
    if (row >= 0 && cols.length) grid?.show(cols[0], row);
    row = -1;
  }
  $effect(() => { if (grid) untrack(showRow); });
  // the first walk has taught what the hint says
  function walked() {
    if (seen(PHONE_HINTS.map.id)) return;
    dismissHint(PHONE_HINTS.map.id);
    hintTick++;
  }

  /** ▶ plays what is on screen: the song on its place, the clips on theirs and in the editor. ■ stops either. */
  function toggle() {
    // on the map ▶ goes on with what was heard there, the walk or the song
    const onMap = isMap(top);
    if (!p.playing && !onMap && place === 'song') {
      if (!p.project.arr.length) { p.onSong(); return; }
      p.store.setMode('arrangement');
    } else if (!p.playing && !onMap && (p.split || top.kind === 'grid' || top.kind === 'clip')) p.store.setMode('session');
    p.onToggle();
  }

  // a column that went away (its track was removed) sends the screen back to the place it was opened from
  $effect(() => {
    const t = top;
    if ((t.kind === 'clip' || t.kind === 'sound') && !colById(t.col)) untrack(() => show(target.slice(0, target.findIndex((s) => s.kind === 'clip' || s.kind === 'sound'))));
  });

  /** The drums as one column, or each by itself. What is open goes on with the column its track is in now. */
  function fold() {
    const now = columns(p.project, !kitView.folded);
    const moved = (id: string) => columnOf(now, colById(id)?.tracks[0] ?? -1)?.id ?? id;
    target = target.map((s) => (s.kind === 'clip' || s.kind === 'sound' ? { ...s, col: moved(s.col) } : s));
    stack = target;
    if (chosen) chosen = { ...chosen, col: moved(chosen.col) };
    menu = null;
    addOpen = false;
    setFolded(!kitView.folded);
  }

  const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };
  function openClip(c: Column, scene: number, generating = false) {
    // an empty slot becomes a clip with its first note
    p.store.selectPattern(scene);
    let take = generating;
    if (p.hints) {
      dismissHint(PHONE_HINTS.grid.id);
      hintTick++;
      // a newcomer's first empty clips open with the generator already holding a take: a line to hear beats a blank roll
      if (!take && c.kind !== 'sampler' && !hasClip(p.project, c, scene) && !(isDrum(c.kind) && drumTracks(p.project).some((t) => p.project.patterns[scene].has[t])) && autoGenerateLeft(storage())) {
        usedAutoGenerate(storage());
        take = true;
      }
    }
    const open = () => { if (take) gen.open = true; };
    // with two panes, an editor that is there already goes to the clip: nothing is laid on top of it
    if (p.split && editing()) { gen.open = false; edit(c.id, scene); open(); return; }
    if (p.split) chosen = { col: c.id, scene };
    push({ kind: 'clip', col: c.id, scene }, open);
  }
  function openSound(c: Column, track?: number) {
    push({ kind: 'sound', col: c.id, track });
  }
  function openPage(page: MorePage) {
    used('screen', page);
    more = false;
    const t = target[target.length - 1];
    if (t.kind === 'page' && t.page === page) return;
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
  const hasDrums = $derived(drumTracks(p.project).length > 0);
  let addOpen = $state(false);
  const SYNTHS: { kind: NewTrack; label: string }[] = [
    { kind: 'bass', label: 'Bass' }, { kind: 'lead', label: 'Lead' }, { kind: 'chord', label: 'Chords' }, { kind: 'bell', label: 'Bell' },
  ];
  function add(kind: NewTrack | 'beat') {
    addOpen = false;
    const before = p.project.tracks.length;
    if (kind === 'beat') p.store.addBeat();
    else p.store.addTrack(kind);
    if (p.project.tracks.length === before) return;
    const added = columnOf(columns(p.store.get(), kitView.folded), before);
    if (added) openSound(added, kind === 'beat' ? undefined : before);
  }

  // --- the clip tapped last, with its actions above the bar, and the full menu (hold a clip) ---
  const strip = $derived.by(() => {
    if (!chosen || (top.kind !== 'grid' && !p.split)) return null;
    const col = colById(chosen.col);
    return col && hasClip(p.project, col, chosen.scene) ? { col, scene: chosen.scene } : null;
  });
  const stripLive = $derived(!!strip && p.playing && strip.col.tracks.some((t) => p.pos.tracks[t]?.clip != null));
  /** px the strip covers: the grid keeps clear of it */
  const STRIP = 60;
  const gridAt = { x: 0, y: 0 };
  let grid: ReturnType<typeof SimpleGrid> | undefined = $state();

  let menu = $state<{ col: string; scene: number } | null>(null);
  const menuCol = $derived(menu ? colById(menu.col) : null);
  function duplicate(c: Column, scene: number) {
    const to = p.store.duplicateClips(c.tracks, scene);
    menu = null;
    if (to < 0) return;
    chosen = { col: c.id, scene: to };
    notifyUndo(tl('Clip duplicated'), p.store);
    void tick().then(() => grid?.show(c, to));
  }
  /** Four ways to take a clip further, into the empty scenes below (lab/develop.ts). */
  function vary() {
    if (!menu || !menuCol || menuCol.tracks.length !== 1) return;
    const [track, from] = [menuCol.tracks[0], menu.scene];
    menu = null;
    writeVariations(p.store, track, from, 4);
  }
  function remove() {
    if (!menu || !menuCol) return;
    p.store.deleteClips(menuCol.tracks, menu.scene);
    menu = null;
    notifyUndo(tl('Clip deleted'), p.store);
  }
  /** the track plays this clip: it can be stopped alone, at the end of the bar */
  const menuLive = $derived(!!menu && !!menuCol && p.playing && menuCol.tracks.some((t) => p.pos.tracks[t]?.clip === menu!.scene));
  function stopClip() {
    if (!menuCol) return;
    p.engine.stopTracks(menuCol.tracks);
    menu = null;
  }
  function recolor(c: number) {
    if (!menuCol) return;
    p.store.setTrackColors(menuCol.tracks, c);
  }

  // --- the editor: what its bar shows, and the generator under the roll (beat, bass, chords, lead, bells) ---
  let clipMenu = $state<'quant' | 'length' | 'more' | null>(null);
  let ghost = $state<Ghost | null>(null);
  const editCol = $derived(view.kind === 'clip' ? colById(view.col) : null);
  const editScene = $derived(view.kind === 'clip' ? view.scene : 0);
  /** how far the clip's notes are pulled to the grid; null when none was ever off it */
  const quantNow = $derived.by(() => {
    if (!editCol) return null;
    const pt = p.project.patterns[editScene];
    const has = clipsOf(pt);
    return strengthOf(editCol.tracks.flatMap((t) => (has[t] && pt.steps[t] ? pt.steps[t].slice(0, trackLength(pt, t)) : [])));
  });
  const barsNow = $derived.by(() => {
    if (!editCol) return 1;
    const own = clipLen(p.project, editCol, editScene);
    return Math.round(((ghost ? Math.max(own, ghost.bars * 16) : own) / 16) * 100) / 100;
  });
  function generate(c: Column, scene: number) {
    const t = editing();
    if (t && t.col === c.id && t.scene === scene) { gen.open = true; return; }
    openClip(c, scene, true);
  }
  /** Develop a track's clip of the current scene (asked for from the full Sound page). */
  export function develop(track: number) {
    const c = cols.find((x) => x.tracks.includes(track));
    if (c) generate(c, p.project.current);
  }
  /** The generator on an empty clip of a track (asked for from a suggestion). */
  export function write(track: number, scene: number, generating = true) {
    const c = cols.find((x) => x.tracks.includes(track));
    if (!c) return;
    if (generating) generate(c, scene);
    else openClip(c, scene);
  }
  /** The sound of a track (asked for from the knowledge base). */
  export function sound(track: number) {
    const c = cols.find((x) => x.tracks.includes(track));
    if (c) openSound(c);
  }
  /** the slot already has notes: its bar develops them instead of generating */
  const written = (c: Column, scene: number) => c.tracks.some((t) => holdsNotes(p.project.patterns[scene], t));
  /** the same instrument in another scene, where a take was put or a new clip is to be made */
  function gotoScene(scene: number) {
    const t = editing();
    if (!t) return;
    p.store.selectPattern(scene);
    edit(t.col, scene);
  }
  // the generator belongs to the editor
  $effect(() => {
    if (view.kind !== 'clip' && gen.open) gen.open = false;
  });
  /** the clip of a role in the scene on screen, adding its instrument when the project has none */
  function gotoRole(role: Role) {
    const t = editing();
    if (!t) return;
    // the beat opens on its kick
    let c = cols.find((x) => x.kind === (role === 'beat' ? 'kick' : ROLE_KIND[role])) ?? cols.find((x) => roleOf(x.kind) === role);
    if (!c) {
      const kind = ROLE_KIND[role];
      const before = p.project.tracks.length;
      if (kind === 'beat') p.store.addBeat();
      else p.store.addTrack(kind);
      if (p.project.tracks.length === before) return;
      c = columnOf(columns(p.store.get(), kitView.folded), before) ?? undefined;
      if (!c) return;
    }
    p.store.selectPattern(t.scene);
    edit(c.id, t.scene);
  }
  // the kit alone fills the tabs: the open one is kept in sight
  let tabsEl: HTMLDivElement | undefined = $state();
  $effect(() => {
    if (view.kind === 'clip' && view.col) tabsEl?.querySelector('.cur')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  });

  // --- the pads ---
  const playCols = $derived(columns(p.project, true));
  const playCol = $derived((p.playTarget < 0 ? playCols.find((c) => c.kind === 'beat') : columnOf(playCols, p.playTarget)) ?? playCols[0]);
  let picking = $state(false);

  // tap tempo: the page keeps the last taps
  let taps: number[] = [];
  function tap() {
    const r = tapTempo(taps, performance.now());
    taps = r.taps;
    if (r.bpm !== null) p.store.setBpm(r.bpm);
  }

  let more = $state(false);
  const PAGES: { id: MorePage; label: string; hint: string }[] = [
    { id: 'ideas', label: 'Ideas', hint: 'Record a hum, catch a spark' },
    { id: 'muse', label: 'Muse', hint: 'Grow one phrase into many' },
    { id: 'share', label: 'Share and export', hint: 'Link, audio, stems, recording' },
    { id: 'tempo', label: 'Tempo and key', hint: 'BPM, swing, key, metronome' },
    { id: 'tracks', label: 'Tracks', hint: 'Rename, reorder, remove' },
  ];
  const pageTitle = (id: MorePage) =>
    id === 'song' ? tl('Detailed timeline') : id === 'sound' ? tl('Sound') : id === 'mixer-full' ? tl('Mixer') : id === 'visuals' ? tl('Visuals') : tl(PAGES.find((x) => x.id === id)?.label ?? '');

  let songMenu = $state(false);
  // the rows of the grid are the parts of a song: one tap lines them up on the timeline (one undo step)
  const rowsFilled = $derived(songScenes(p.project));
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
  /** someone who used Groove when a second tap opened a clip is told once; newcomers never see it */
  const tapHintOn = $derived(p.install.launches > 1 && !seen(PHONE_HINTS.tap.id));

  /** what the map is, once there is somewhere to walk; gone with the first walk */
  const mapHintOn = $derived(rowsFilled.length > 1 && !seen(PHONE_HINTS.map.id));

  /** one card at a time: a suggestion waits until the hints are read */
  const hintOn = $derived(tapHintOn || (p.hints && (songHintOn || !seen(PHONE_HINTS.grid.id))));

  const recording = $derived(p.recNotes || p.recSet);
</script>

{#snippet undo()}
  <button class="ic" onclick={() => p.store.undo()} use:longhold={{ start: p.onHold, end: p.onLetGo }} disabled={!p.canUndo} aria-label={tl('Undo')}><Icon name="undo" size={20} /></button>
{/snippet}

{#snippet undoRedo()}
  {@render undo()}
  <!-- Redo is there only when there is something to redo -->
  {#if p.canRedo}<button class="ic" onclick={() => p.store.redo()} aria-label={tl('Redo')}><Icon name="redo" size={20} /></button>{/if}
{/snippet}

{#snippet leftKey()}
  <button class="ic" onclick={back} aria-label={tl('Back')}><Icon name="left" size={20} /></button>
{/snippet}

{#snippet recMark()}
  <button class="recmark" onclick={() => (p.recNotes ? goPlace('pads') : openPage('share'))}>{#if p.count === null}<i aria-hidden="true"></i>{:else}<Sign name="metronome" at={p.count} beat={60 / p.project.bpm} size={20} />{/if}<span>{p.count === null ? tl('Recording') : tl('Count-in {n}', { n: p.count })}</span></button>
{/snippet}

{#snippet foldKit()}
  {#if canFold(p.project)}
    <button class="word fold" onclick={fold} aria-label={kitView.folded ? tl('Unfold drums') : tl('Fold drums')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={kitView.folded ? 'M9 7l-5 5 5 5M15 7l5 5-5 5' : 'M4 7l5 5-5 5M20 7l-5 5 5 5'} /></svg>
      <span>{kitView.folded ? tl('Unfold') : tl('Fold')}</span>
    </button>
  {/if}
{/snippet}

{#snippet tab(id: Place, icon: IconName, label: string)}
  <button class="tool" class:cur={tabOf === id} aria-current={tabOf === id ? 'page' : undefined} onclick={() => goPlace(id)}><Icon name={icon} size={22} /><span>{label}</span></button>
{/snippet}

{#snippet playKey()}
  <span class="playslot">
    <button class="play" data-tour="simple-play" class:on={p.playing} onclick={toggle} aria-label={p.playing ? tl('Stop') : tl('Play')}><Icon name={p.playing ? 'stop' : 'play'} size={28} /></button>
  </span>
{/snippet}

{#snippet headerRow(s: Screen, beside: boolean)}
    {#if s.kind === 'grid' || (isMap(s) && !beside)}
      <button class="ic" onclick={p.onHome} aria-label={tl('All projects')}><Icon name="left" size={20} /></button>
      <button class="title" onclick={p.onProjects} aria-haspopup="dialog">{p.projectName}</button>
      {#if recording}{@render recMark()}{:else}<button class="word num" onclick={() => openPage('tempo')} aria-label={tl('Tempo and key')}>{p.project.bpm}</button>{/if}
      {@render undoRedo()}
      <button class="ic" data-tour="simple-more" onclick={() => (more = true)} aria-haspopup="dialog" aria-label={tl('More')}><Icon name="more" size={22} /></button>
    {:else if s.kind === 'place' && s.place === 'pads'}
      {#if !beside}{@render leftKey()}{/if}
      <button class="title inst" onclick={() => (picking = true)} aria-haspopup="dialog" aria-label={tl('Instrument: {name}', { name: colName(playCol) })}>
        <span style:color={color(playCol)}><KindIcon kind={playCol.kind} preset={p.project.tracks[playCol.tracks[0]].preset} size={20} /></span>
        <span class="nm">{colName(playCol)}</span><Icon name="caret-down" size={16} />
      </button>
      {#if p.canCapture}<button class="word" onclick={p.onCapture}>{tl('Capture')}</button>{/if}
      {#if !beside}{@render undo()}{/if}
      <button class="ic recbtn" class:on={p.recNotes} aria-pressed={p.recNotes} onclick={p.onRecNotes} aria-label={p.recNotes ? tl('Stop recording notes') : tl('Record notes')}>
        {#if p.count !== null}<span class="num">{p.count}</span>{:else}<Icon name="record" size={22} />{/if}
      </button>
      <button class="word viz" onclick={() => openPage('visuals')}><Icon name="spark" size={18} /><span>{tl('Visuals')}</span></button>
    {:else if s.kind === 'place'}
      {#if !beside}{@render leftKey()}{/if}
      <span class="title">{s.place === 'map' ? tl('Map') : s.place === 'song' ? tl('Song') : tl('Mix')}</span>
      {#if !beside}
        {#if recording}{@render recMark()}{/if}
        {@render undoRedo()}
      {/if}
      {#if s.place === 'song'}
        <button class="word" onclick={() => (songMenu = true)} aria-haspopup="dialog">{tl('Song tools')}</button>
      {:else if s.place === 'mix'}{@render foldKit()}{/if}
    {:else if s.kind === 'clip'}
      {@const cur = editCol}
      {@const scene = s.scene}
      {#if !beside || top.kind === 'clip'}{@render leftKey()}{/if}
      <div class="tabs" role="tablist" aria-label={tl('Clips of this scene')} bind:this={tabsEl}>
        {#each cols as c (c.id)}
          <button role="tab" aria-selected={c.id === s.col} class:cur={c.id === s.col} style:color={color(c)}
            onclick={() => edit(c.id, scene)}>{colName(c)}</button>
        {/each}
      </div>
      {#if !beside}{@render undoRedo()}{/if}
      {#if cur}<button class="word" style:color={color(cur)} onclick={() => openSound(cur)} aria-label={tl('Sound of {name}', { name: colName(cur) })}>{tl('Sound')}</button>{/if}
    {:else if s.kind === 'sound'}
      {@const cur = colById(s.col)}
      {@render leftKey()}
      <span class="title">{cur ? colName(cur) : ''}</span>
      {#if recording && !beside}{@render recMark()}{:else if p.canCapture}<button class="word" onclick={p.onCapture}>{tl('Capture')}</button>{/if}
      {#if !beside}{@render undoRedo()}{/if}
    {:else}
      {@render leftKey()}
      <span class="title">{pageTitle(s.page)}</span>
      {#if recording && !beside}{@render recMark()}{/if}
    {/if}
{/snippet}

<!-- the map is the screen Groove opens on, so the card that offers to put it on the home screen stands there -->
{#snippet installHint()}
  {#if installKind}
    <div class="hintbar">
      {#if installKind === 'prompt'}
        <Hint id={INSTALL_HINT.id} text={INSTALL_HINT.prompt.text} onclose={() => hintTick++} action={{ label: INSTALL_HINT.prompt.action, run: p.onInstall }} />
      {:else}
        <Hint id={INSTALL_HINT.id} text={INSTALL_HINT.ios.text} onclose={() => hintTick++} />
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet screenBody(s: Screen)}
    {#if s.kind === 'grid'}
      {#if tapHintOn || p.hints}
        <div class="hintbar">
          {#if tapHintOn}
            <Hint id={PHONE_HINTS.tap.id} text={PHONE_HINTS.tap.text} onclose={() => hintTick++} />
          {:else if songHintOn}
            <Hint id={PHONE_HINTS.song.id} text={PHONE_HINTS.song.text} onclose={() => hintTick++}
              action={{ label: PHONE_HINTS.song.action, run: () => { makeSong(); goPlace('song'); } }} />
          {:else if !seen(PHONE_HINTS.grid.id)}
            <Hint id={PHONE_HINTS.grid.id} text={PHONE_HINTS.grid.text} onclose={() => hintTick++} />
          {/if}
        </div>
      {/if}
      {#if p.next && !hintOn}<div class="hintbar">{@render p.next()}</div>{/if}
      <!-- beside the editor the grid rings the clip it shows, also an empty one -->
      <SimpleGrid bind:this={grid} project={p.project} store={p.store} engine={p.engine} pos={p.pos} playing={p.playing} {cols}
        chosen={p.split && view.kind === 'clip' ? { col: view.col, scene: view.scene } : chosen} ringEmpty={p.split && view.kind === 'clip'}
        onChoose={choose} onOpen={openClip}
        onMenu={(c, s) => { menu = { col: c.id, scene: s }; if (p.hints) { dismissHint(PHONE_HINTS.grid.id); hintTick++; } }}
        onSound={(c) => openSound(c)} onAdd={() => (addOpen = true)} at={gridAt} foot={strip ? STRIP : 0} />
      {#if strip}
        {@const sel = strip}
        <div class="strip" data-tour="simple-strip" role="group" aria-label={tl('Clip: {name}, scene {n}', { name: colName(sel.col), n: sel.scene + 1 })} style:--c={color(sel.col)}>
          <button class="end" disabled={!stripLive} onclick={() => p.engine.stopTracks(sel.col.tracks)} aria-label={tl('Stop this track')}><Icon name="stop" size={18} /></button>
          <!-- no way to the notes while they stand beside the grid -->
          {#if !(p.split && view.kind === 'clip')}<button onclick={() => openClip(sel.col, sel.scene)}><Icon name="pencil" size={18} /> {tl('Notes')}</button>{/if}
          <button onclick={() => openSound(sel.col)}><Icon name="wave" size={18} /> {tl('Sound')}</button>
          <button disabled={!canCopyBelow(p.project, sel.col, sel.scene)} onclick={() => duplicate(sel.col, sel.scene)}><Icon name="copy" size={18} /> {tl('Copy')}</button>
          <button class="end" onclick={() => (menu = { col: sel.col.id, scene: sel.scene })} aria-haspopup="dialog" aria-label={tl('Clip menu: {name}, scene {n}', { name: colName(sel.col), n: sel.scene + 1 })}><Icon name="more" size={20} /></button>
        </div>
      {/if}
    {:else if s.kind === 'place' && s.place === 'map'}
      {#if mapHintOn}
        <div class="hintbar"><Hint id={PHONE_HINTS.map.id} text={PHONE_HINTS.map.text} onclose={() => hintTick++} /></div>
      {:else if p.hints}{@render installHint()}{/if}
      {@render p.map({ onClips: openRow, onSong: () => goPlace('song'), onWalk: walked })}
    {:else if s.kind === 'place' && s.place === 'pads'}
      <SimplePlay project={p.project} store={p.store} engine={p.engine} performer={p.performer} pos={p.pos} playing={p.playing}
        col={playCol} cols={playCols} octave={p.playOctave} onOctave={p.onPlayOctave} />
    {:else if s.kind === 'place' && s.place === 'song'}
      {#if p.next && !p.split}<div class="hintbar">{@render p.next()}</div>{/if}
      <SimpleSong project={p.project} store={p.store} pos={p.pos} playing={p.playing} {cols} bind:menu={songMenu} songFrom={p.songFrom} onSongFrom={p.onSongFrom}
        onPlayFrom={p.onPlayFrom} onFromRows={makeSong} onClips={() => goPlace('clips')} onTimeline={() => openPage('song')} />
    {:else if s.kind === 'place'}
      {#if p.next && !p.split}<div class="hintbar">{@render p.next()}</div>{/if}
      <SimpleMixer project={p.project} store={p.store} engine={p.engine} {cols} onMore={() => openPage('mixer-full')} />
    {:else if s.kind === 'clip'}
      {@const cur = editCol}
      {#if cur}
        {#key `${s.col}:${s.scene}`}
          <!-- the roll, and under it the generator; sideways, side by side -->
          <div class="edit">
            <SimpleClip project={p.project} store={p.store} engine={p.engine} pos={p.pos} playing={p.playing} col={cur} scene={s.scene} onStep={p.onStep} {ghost} bind:menu={clipMenu}
              onDrum={(t) => { const c = cols.find((x) => x.tracks.includes(t)); if (c) edit(c.id, editScene); }} onScene={gotoScene} />
            {#if gen.open}
              <SimpleGen project={p.project} store={p.store} engine={p.engine} {cols} col={cur} scene={s.scene} {canAdd} bind:ghost onGoto={gotoRole} onScene={gotoScene} />
            {/if}
          </div>
        {/key}
      {/if}
    {:else if s.kind === 'sound'}
      {@const cur = colById(s.col)}
      {#if cur}
        <SimpleSound project={seenOpen(p.project)} store={p.store} engine={p.engine} performer={p.performer} col={cur} track={s.track} userPresets={p.userPresets}
          onMore={(t) => { p.onSoundTrack(t); openPage('sound'); }} />
      {/if}
    {:else}
      <div class="page">
        {#if s.page === 'tempo'}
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
        {:else if s.page === 'share'}
          <button class="card item primary" disabled={p.busy} onclick={p.onShareLink}>
            <b>{tl('Share a link to this beat')}</b><small>{tl('Whoever opens it can play it and make their own version.')}</small>
          </button>
          {#if p.onSendFile}<button class="card item" disabled={p.busy} onclick={p.onSendFile}><b>{tl('Send the beat with its audio')}</b><small>{tl('A .groove file with your recordings and samples. It opens in Groove as a project.')}</small></button>{/if}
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
          <button class="card item" disabled={p.busy || p.recSet} onclick={p.onRelease}><b>{tl('Release package')}</b><small>{tl('Every version of the finished track at once, checked for errors.')}</small></button>
          <div class="card"><DawPicker disabled={p.busy || p.recSet} onPick={(d) => (d === 'live' ? p.onLive() : p.onDaw(d))} /></div>
          <span class="lbl sect">{tl('Record')}</span>
          <button class="card item" class:on={p.recSet} aria-pressed={p.recSet} disabled={p.busy && !p.recSet} onclick={p.onRecSet}>
            <b>{p.recSet ? tl('Stop and save') : tl('Record set')}</b><small>{tl('Records everything you hear: mutes, XY pad effects, repeats.')}</small>
          </button>
        {:else if s.page === 'song'}
          {@render p.arrange()}
        {:else if s.page === 'mixer-full'}
          {@render p.mixer()}
        {:else if s.page === 'ideas'}
          {@render p.ideas()}
        {:else if s.page === 'muse'}
          {@render p.muse()}
        {:else if s.page === 'sound'}
          {@render p.sound()}
        {:else if s.page === 'visuals'}
          {@render p.visuals()}
        {:else if s.page === 'tracks'}
          <ul class="tracks">
            {#each p.project.tracks as t, i}
              <li style:--c={trackColor(t)}>
                <i class="dot" aria-hidden="true"></i>
                <input value={tl(t.name)} aria-label={tl('Track name')} onchange={(e) => p.store.renameTrack(i, e.currentTarget.value)} />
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
{/snippet}

<!-- the editor's tools: in the bar on a phone, under the editor beside the grid -->
{#snippet lengthTools()}
  <button class="tool" disabled={quantNow === null} onclick={() => (clipMenu = 'quant')} aria-haspopup="dialog">
    <b class="num">{quantNow === null ? '—' : `${Math.round(quantNow * 100)}%`}</b><span>{tl('Quant')}</span>
  </button>
  <button class="tool" onclick={() => (clipMenu = 'length')} aria-haspopup="dialog"><b class="num">{barsNow}</b><span>{tl('Length')}</span></button>
{/snippet}
{#snippet writeTools()}
  {@const cur = editCol}
  <button class="tool" class:cur={gen.open} aria-pressed={gen.open} onclick={() => { if (gen.open) gen.open = false; else if (cur) generate(cur, editScene); }}>
    <Icon name="spark" size={22} /><span>{cur && written(cur, editScene) ? tl('Develop') : tl('Generate')}</span>
  </button>
  <button class="tool" onclick={() => (clipMenu = 'more')} aria-haspopup="dialog" aria-label={tl('Clip tools')}><Icon name="more" size={22} /><span>{tl('More')}</span></button>
{/snippet}

<div class="simple" class:split={p.split}>
  {#if p.split}
    <main class="panes">
      <section class="pane left" aria-label={tl('Clips')}>
        <header>{@render headerRow(GRID, false)}</header>
        <div class="screen">{@render screenBody(GRID)}</div>
      </section>
      <section class="pane side">
        <header>{@render headerRow(view, true)}</header>
        <div class="screen">{@render screenBody(view)}</div>
        {#if view.kind === 'clip'}<div class="tools">{@render lengthTools()}{@render writeTools()}</div>{/if}
      </section>
    </main>
  {:else}
    <!-- one row, changing with the screen -->
    <header>{@render headerRow(top, false)}</header>
    <main class="screen">{@render screenBody(top)}</main>
  {/if}

  <!-- the places with ▶ between them; in a phone's editor its tools, ▶ in the same spot. The song opens from the route on the map -->
  <footer>
    {#if top.kind === 'clip' && !p.split}
      {@render lengthTools()}
      {@render playKey()}
      {@render writeTools()}
    {:else}
      {@render tab('map', 'nav-map', tl('Map'))}
      {@render tab('clips', 'nav-create', tl('Clips'))}
      {@render playKey()}
      {@render tab('pads', 'pads', tl('Pads'))}
      {@render tab('mix', 'nav-mix', tl('Mix'))}
    {/if}
  </footer>
</div>

{#if menu && menuCol}
  {@const m = menu}
  {@const c = menuCol}
  <Sheet title={`${colName(c)} · ${p.project.patterns[m.scene].name}`} onClose={() => (menu = null)}>
    {#if menuLive}<button class="mi" onclick={stopClip}><Icon name="stop" /> {tl('Stop this track')}</button>{/if}
    <button class="mi" onclick={() => { menu = null; openClip(c, m.scene); }}><Icon name="pencil" /> {tl('Edit notes')}</button>
    <button class="mi" onclick={() => { menu = null; generate(c, m.scene); }}><Icon name="spark" /> {written(c, m.scene) ? tl('Develop') : tl('Generate')}</button>
    <button class="mi" onclick={() => duplicate(c, m.scene)} disabled={!canCopyBelow(p.project, c, m.scene)}><Icon name="arrow-down" /> {tl('Duplicate below')}</button>
    {#if c.tracks.length === 1}
      <button class="mi" onclick={vary} disabled={!canVaryBelow(p.project, c, m.scene)}><Icon name="spark" /> {tl('4 variations below')}</button>
    {/if}
    <div class="colors" role="group" aria-label={tl('Colour')}>
      {#each Array.from({ length: CLIP_COLORS }, (_, i) => i) as ci}
        <button style:background={`var(--clip-${ci})`} class:cur={c.color === ci} aria-label={tl('Colour {n}', { n: ci + 1 })} onclick={() => recolor(ci)}></button>
      {/each}
    </div>
    <button class="mi danger" onclick={remove}><Icon name="close" /> {tl('Delete clip')}</button>
  </Sheet>
{/if}

{#if addOpen}
  <Sheet title={tl('Add an instrument')} onClose={() => (addOpen = false)}>
    {#if !hasDrums}
      <button class="mi" disabled={!canAdd} onclick={() => add('beat')}><KindIcon kind="beat" /> {tl('Drum kit')}</button>
    {:else}
      <span class="lbl">{tl('Drum')}</span>
      <div class="adds">
        {#each NEW_DRUMS as d (d.id)}<button disabled={!canAdd} onclick={() => add(d.id)}>{tl(d.label)}</button>{/each}
      </div>
    {/if}
    <span class="lbl">{tl('Synth')}</span>
    <div class="adds">
      {#each SYNTHS as s (s.kind)}<button disabled={!canAdd} onclick={() => add(s.kind)}>{tl(s.label)}</button>{/each}
    </div>
    <button class="mi" disabled={!canAdd} onclick={() => add('sampler')}><KindIcon kind="sampler" /> {tl('Audio')}</button>
    {#if canFold(p.project)}
      <button class="mi" onclick={fold}>{kitView.folded ? tl('Unfold drums') : tl('Fold drums')}</button>
    {/if}
  </Sheet>
{/if}

{#if picking}
  <Sheet title={tl('Instrument')} onClose={() => (picking = false)}>
    <div class="adds picks">
      {#each playCols as c (c.id)}
        <button class:cur={c.id === playCol.id} aria-pressed={c.id === playCol.id} style:--c={color(c)} onclick={() => { p.onPlayTarget(c.kind === 'beat' ? -1 : c.tracks[0]); picking = false; }}>
          <KindIcon kind={c.kind} preset={p.project.tracks[c.tracks[0]].preset} size={22} /><span>{colName(c)}</span>
        </button>
      {/each}
    </div>
    <Slider label={tl('Quantize')} value={Math.round(p.quant * 100)} reset={100} min={0} max={100} step={1} format={(v) => `${v}%`} onChange={(v) => p.onQuant(v / 100)} />
    <button class="mi" class:sel={touch.on} aria-pressed={touch.on} onclick={() => setTouch(!touch.on)}>{tl('Where you touch sets the loudness')}</button>
  </Sheet>
{/if}

{#if more}
  <Sheet title={tl('More')} onClose={() => (more = false)}>
    <button class="mi big" onclick={() => { more = false; goPlace('song'); }}><b>{tl('Song')}</b><small>{tl('The parts of the track, one under another')}</small></button>
    {#each PAGES as pg}
      <button class="mi big" onclick={() => openPage(pg.id)}><b>{tl(pg.label)}</b><small>{tl(pg.hint)}</small></button>
    {/each}
    <button class="mi big" onclick={() => { more = false; goPlace('clips'); p.onNext(); }}><b>{tl('What next?')}</b><small>{tl('One suggestion for this track')}</small></button>
    <button class="mi big" onclick={() => { more = false; p.onHistory(); }}><b>{tl('History')}</b><small>{tl('Hear how the beat was, go back, keep versions')}</small></button>
    <button class="mi big" onclick={() => { more = false; location.hash = MAKE_HASH; }}><b>{tl('A track that writes itself')}</b><small>{tl('A new track in six presses: you listen, it writes')}</small></button>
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
    flex: 0 0 auto; display: flex; align-items: center; gap: 2px; min-height: calc(44px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) calc(2px + env(safe-area-inset-right)) 0 calc(2px + env(safe-area-inset-left));
  }
  header .ic { flex: 0 0 auto; min-width: 44px; min-height: 44px; background: transparent; }
  .title {
    flex: 1 1 auto; min-width: 0; min-height: 44px; display: flex; align-items: center; justify-content: flex-start; gap: 6px; padding: 0 4px;
    background: transparent; font-size: var(--fs-title); font-weight: 600; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .inst .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .word { flex: 0 0 auto; min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0 8px; background: transparent; font-size: var(--fs-body); white-space: nowrap; }
  .fold svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .recbtn { color: var(--danger); }
  .recbtn.on { background: var(--record); color: var(--on-record); }
  .recmark { flex: 0 1 auto; min-width: 44px; min-height: 36px; display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; border-radius: 999px; font-size: var(--fs-label); white-space: nowrap; overflow: hidden; }
  .recmark i { flex: 0 0 10px; height: 10px; border-radius: 50%; background: var(--record); }
  /* on the narrowest phones the word goes: the spark says it */
  @media (max-width: 379px) { .viz span { display: none; } }
  .tabs { flex: 1 1 auto; min-width: 0; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs button { flex: 0 0 auto; background: transparent; border: 0; border-radius: 0; font-size: var(--fs-body); padding: 0 8px; min-height: 44px; opacity: .55; scroll-snap-align: center; }
  .tabs button.cur { opacity: 1; font-weight: 600; box-shadow: inset 0 -2px 0 currentColor; }

  /* only the screen itself cross-fades: the header and the bar stay where they are */
  :global(html) { view-transition-name: none; }
  :global(::view-transition) { pointer-events: none; }
  :global(::view-transition-old(screen)), :global(::view-transition-new(screen)) { animation-duration: .16s; }
  .screen {
    position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
    padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); view-transition-name: screen;
  }

  /* two panes: the grid, and beside it (under it, upright) what a phone would lay over it */
  .panes { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: max(380px, 44%) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
  .pane { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
  .left { --w: max(380px, 44vw); }
  .left header { padding-right: 2px; }
  /* one name, one screen: only what stands beside the grid cross-fades */
  .left .screen { padding-right: 0; view-transition-name: none; }
  .side { border-left: 2px solid var(--surface-1); }
  .side header { padding-left: 2px; }
  .side .screen { padding-left: 0; }
  .tools { flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); background: var(--surface-1); padding-right: env(safe-area-inset-right); }
  @media (orientation: portrait) {
    .panes { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 44%) minmax(0, 1fr); }
    .left { --w: 100vw; }
    .left header { padding-right: calc(2px + env(safe-area-inset-right)); }
    .left .screen { padding-right: env(safe-area-inset-right); }
    .side { border-left: 0; border-top: 2px solid var(--surface-1); }
    .side header { min-height: 44px; padding: 0 calc(2px + env(safe-area-inset-right)) 0 calc(2px + env(safe-area-inset-left)); }
    .side .screen { padding-left: env(safe-area-inset-left); }
  }
  .hintbar { flex: 0 0 auto; padding: 0 8px; }
  .edit { display: contents; }
  .page { flex: 1 1 auto; overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }

  .strip {
    position: absolute; left: 6px; right: 6px; bottom: 6px; z-index: 6; display: flex; gap: 4px; padding: 4px;
    border-radius: var(--r-panel); background: var(--surface-2); --key: var(--surface-3); box-shadow: inset 0 2px 0 var(--c), 0 6px 24px rgba(0, 0, 0, .45);
  }
  .strip button { flex: 1 1 0; min-width: 0; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0 4px; white-space: nowrap; overflow: hidden; }
  .strip .end { flex: 0 0 44px; }
  /* on the narrowest phones the words say it alone */
  @media (max-width: 359px) { .strip button:not(.end) :global(svg) { display: none; } }
  /* what floats at the bottom lifts the messages */
  :global(body:has(.simple .strip)) { --tray: 56px; }

  footer {
    flex: 0 0 auto; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); background: var(--surface-1);
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  .tool {
    position: relative; min-width: 0; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 0 2px;
    border-radius: 0; background: transparent; color: var(--text-2); font-size: var(--fs-caption);
  }
  .tool span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tool b { font-size: var(--fs-value); font-weight: 500; line-height: 22px; color: var(--text-1); }
  .tool.cur { color: var(--text-1); }
  .tool.cur::before { content: ''; position: absolute; top: 0; left: 50%; width: 24px; height: 3px; margin-left: -12px; border-radius: 0 0 3px 3px; background: var(--text-1); }
  .playslot { display: flex; align-items: center; justify-content: center; }
  .play { width: 52px; height: 52px; border-radius: 50%; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
  .play.on { background: var(--on); color: var(--on-text); }

  /* never squeezed by a tall panel below: the page scrolls instead (a button would otherwise clip its own text) */
  .card { flex: 0 0 auto; background: var(--surface-1); border-radius: var(--r-panel); padding: 12px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; color: var(--text-1); text-align: left; }
  .card.toggle { flex-direction: row; align-items: center; justify-content: center; font-size: var(--fs-title); min-height: 56px; }
  .card.on { background: var(--on); color: var(--on-text); }
  .card.item small { color: var(--text-2); font-size: var(--fs-label); }
  .card.item:is(.on, .primary) small { color: inherit; }
  .sect { margin-top: 8px; }
  .lbl { font-size: var(--fs-label); color: var(--text-2); }
  .bpm { display: flex; gap: 6px; }
  .bpm button { min-width: 72px; min-height: 64px; font-size: var(--fs-value); }
  .bpm input { flex: 1; min-width: 0; text-align: center; font-family: var(--mono); font-size: var(--fs-giant); font-weight: 500; user-select: text; -webkit-user-select: text; }
  .tap { min-height: 56px; font-size: var(--fs-title); }
  .roots { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .roots button { min-width: 0; min-height: 48px; padding: 0; font-size: var(--fs-title); }
  .scales { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -4px; padding: 0 4px; }
  .scales::-webkit-scrollbar { display: none; }
  .scales button { flex: 0 0 auto; }
  .tracks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .tracks li { display: flex; align-items: center; gap: 6px; background: var(--surface-1); border-radius: var(--r-ctl); padding: 4px 4px 4px 12px; }
  .tracks .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--c); flex: 0 0 auto; }
  .tracks input { flex: 1; min-width: 0; background: transparent; border: 0; user-select: text; -webkit-user-select: text; }
  .tracks input { text-overflow: ellipsis; }
  @media (max-width: 379px) { .tracks small { display: none; } }
  .tracks small { color: var(--text-2); font-size: var(--fs-caption); }
  .tracks button { padding: 0; }

  .mi { display: flex; align-items: center; gap: 10px; justify-content: flex-start; min-height: 52px; font-size: var(--fs-title); text-align: left; }
  .mi.big { flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 14px; }
  .mi.big small { color: var(--text-2); font-size: var(--fs-label); }
  .adds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .adds button { min-width: 0; min-height: 48px; padding: 0 4px; line-height: 1.15; overflow-wrap: break-word; }
  .picks button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 64px; color: var(--c); }
  .picks span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: var(--fs-label); color: var(--text-1); }
  .picks .cur { box-shadow: inset 0 0 0 2px var(--text-1); }
  .colors { display: grid; grid-template-columns: repeat(7, minmax(0, 44px)); justify-content: space-between; gap: 4px; padding: 4px 0; }
  .colors button { aspect-ratio: 1; min-width: 0; min-height: 0; padding: 0; border-radius: 50%; }
  .colors button.cur { box-shadow: inset 0 0 0 3px var(--surface-1), 0 0 0 2px var(--text-1); }

  /* A phone turned sideways is wide and about 400 px tall: the bar becomes a column at the right and the screen's height
     goes to the grid, the pads and the piano roll. */
  @media (orientation: landscape) and (max-height: 500px) {
    .simple { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr); }
    header { grid-column: 1 / -1; }
    .viz span { display: inline; }
    main.screen { grid-column: 1; grid-row: 2; padding-right: 0; }
    .edit { display: flex; flex: 1 1 auto; min-height: 0; }
    .edit > :global(.clip) { flex: 1 1 0; min-width: 0; }
    .edit > :global(.gen) { flex: 0 0 min(380px, 54%); overflow-y: auto; border-top: 0; border-left: 1px solid var(--surface-0); }
    footer {
      grid-column: 2; grid-row: 2; grid-template-columns: minmax(0, 1fr); grid-template-rows: repeat(5, minmax(0, 1fr));
      width: calc(84px + env(safe-area-inset-right)); padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) 0;
    }
    .tool { min-height: 0; }
    .tool.cur::before { top: 50%; left: 0; width: 3px; height: 24px; margin: -12px 0 0; border-radius: 0 3px 3px 0; }
    .play { width: 56px; height: 56px; }
  }
</style>
