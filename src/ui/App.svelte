<script lang="ts">
  import { help } from './help/state.svelte';
  import { APP_HASH, BEAT_HASH, GO_HASH, LINK_HASH, MAKE_HASH, REMIX_HASH, SOUND_HASH, START_HASH, TAKE_HASH, TRACK_HASH, WALK_HASH } from './site/route';
  import { isScreen, type ScreenId } from '../help/screens';
  import { clearMade, loadMade } from './site/made';
  import { decodeGrid } from '../lab/firstgrid';
  import { firstBeatProject } from '../lab/firstbeat';
  import { firstMapProject } from '../lab/firstmap';
  import { beatBy } from '../beats/catalogue';
  import { beatProject } from '../beats/project';
  import { decodeSound } from '../lab/firstsound';
  import Toast from './Toast.svelte';
  import { dismissToast, notify, notifyUndo, revalidateToast, showToast } from './toast.svelte';
  import Icon from './Icon.svelte';
  import Sign from './Sign.svelte';
  import { i18n, tl } from '../i18n.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { holdsNotes } from '../engine/sequencer';
  import { genTracks } from '../lab/build';
  import { criticProject, settleCritic } from './critic.svelte';
  import { Engine, NO_POSITION, SLOW_OUTPUT, type PlayPosition } from '../engine/engine';
  import { Store } from '../store/store';
  import { newId } from '../engine/samples';
  import { deleteUserPreset, listUserPresets, saveUserPreset, saveSample } from '../store/persist';
  import { Library } from '../store/library';
  import { decodeShare, tracksWithSamples } from '../projects';
  import { getShared, noteShared, sharedFile } from '../connect/shared.svelte';
  import { readLink, readShared, remix } from '../store/shared';
  import { sharedId } from '../sharedid';
  import type { Project } from '../model';
  import type { Take } from './ownsound';
  import { DEFAULT_PRESET, defaultParams, isSampled } from '../model';
  import type { UserPreset } from '../presets';
  import LivePage from './LivePage.svelte';
  import IdeasPage from './IdeasPage.svelte';
  import MusePage from './MusePage.svelte';
  import MixerPage from './MixerPage.svelte';
  import { endSketch } from './sketch.svelte';
  import { installRanges } from './range';
  import RackPage from './rack/RackPage.svelte';
  import SessionView from './SessionView.svelte';
  import MapPage, { type MapDoors } from './map/MapPage.svelte';
  import PlaceSound from './map/PlaceSound.svelte';
  import { mapView } from './map/map.svelte';
  import { neighbourNames } from './map/names';
  import { traces } from './map/traces.svelte';
  import { seenAt, seenOpen } from '../place';
  import ArrangementView from './ArrangementView.svelte';
  import SoundPage from './SoundPage.svelte';
  import { soundTab, type SoundTab } from './soundtab.svelte';
  import CommandPalette from './desktop/CommandPalette.svelte';
  import { commandsOf, type Doors } from './desktop/commands';
  import ContextMenu from './ContextMenu.svelte';
  import { menu, picked } from './menu.svelte';
  import { trackDoors } from './trackmenu';
  import StepEditor from './StepEditor.svelte';
  import type { ViewId } from './Nav.svelte';
  import TopBar from './TopBar.svelte';
  import HistorySheet from './HistorySheet.svelte';
  import ReleaseSheet from './ReleaseSheet.svelte';
  import { keep } from '../versions';
  import { changeVersions } from '../store/persist';
  import { comparing, hearBefore, hearNow } from './history.svelte';
  import ShrunkNote from './ShrunkNote.svelte';
  import SimpleShell from './simple/SimpleShell.svelte';
  import Welcome from './simple/Welcome.svelte';
  import Guide from './Guide.svelte';
  import { genFromStyle } from './simple/gen.svelte';
  import { guideProject } from '../lab/guide';
  import GenerateSheet, { GEN_KINDS } from './GenerateSheet.svelte';
  import ProjectSheet from './ProjectSheet.svelte';
  import PublishSheet from './PublishSheet.svelte';
  import ProjectsHome from './ProjectsHome.svelte';
  import AccountPanel from './AccountPanel.svelte';
  import Sheet from './Sheet.svelte';
  import { account, ACCOUNTS, resumeAccount } from '../connect/account.svelte';
  import { startCloud } from '../connect/cloud.svelte';
  import SettingsSheet from './SettingsSheet.svelte';
  import type { VoiceConfig } from '../presets';
  import { applyUpdate, install, isIos, keepAwake, onPwa } from '../pwa/pwa';
  import Tour from './Tour.svelte';
  import Visuals from './Visuals.svelte';
  import { publishStage, type GrooveStage } from '../visual/sources';
  import DesktopShell from './desktop/DesktopShell.svelte';
  import ClipEditor from './desktop/ClipEditor.svelte';
  import { isDocked } from './desktop/panels';
  import { applyTheme, theme } from './theme.svelte';
  import { applyUserSound } from './ownsound';
  import { padNotes } from '../simple';
  import type { SoundItem } from '../soundlist';
  import { panels, setPanel } from './desktop/panels.svelte';
  import { isDesktop, layout } from './layout.svelte';
  import { dismissHint, hintSeen, markTourSeen, PHONE_TOUR, tourSeenVersion, tourSteps, tourToOffer, type TourDeed, type TourMode, type TourStep } from '../tour';
  import { countLaunch, markWelcomeSeen, phoneHintsOn, phoneProject, PHONE_HINTS, welcomeLikely, welcomeToOffer, type WelcomeEnv } from '../welcome';
  import { starterProject, type Genre } from '../lab/starter';
  import { Performer } from '../live/perform';
  import { keyAction, noteTarget, notesFor } from '../live/input';
  import { byKeyboard, installFocusWatch, keyScope } from './keys';
  import { feel, setDraw, setFeel, setNotes } from './feel.svelte';
  import KeysSheet from './KeysSheet.svelte';
  import { MAX_TRACKS, type NewTrack } from '../tracks';
  import { Link } from '../live/link';
  import { LiveOut } from '../live/out';
  import { Midi } from '../live/midi';
  import { arrBars, loopBetween, validLoop } from '../arrangement';
  import { blobToWav, renderProject, renderSeconds, renderStems } from '../export/render';
  import { stemTracks } from '../export/stems';
  import { zip } from '../export/zip';
  import { download } from '../export/wav';
  import { shareBeat as makeBeatLink } from '../beatlink';
  import { shareFile } from '../share';
  import { songScenes } from '../simple';
  import { used, track } from '../analytics';
  import { countStore } from '../analytics/features';
  import { ensureRole, roleTracks } from '../lab/guide';
  import { newSeed } from '../lab/generate';
  import { withNeighbours } from '../neighbours';
  import { makeSong, nextStep, type NextStep } from '../next';
  import { answerNext, forgetNext, next, nextProject, showNext } from './next.svelte';
  import { autoMix, mixing } from './mixHelp.svelte';
  import NextBar from './NextBar.svelte';

  const store = new Store();
  countStore(store);
  store.onBlocked = () => notify(tl('Sketching: nothing gets deleted until the timer ends.'), 3000);
  store.onNoSound = () => notify(tl('A track can be heard with four sounds at most. Give one of its places the track’s own first.'), 5000);
  const engine = new Engine(store);
  const performer = new Performer(engine, store);
  // what the visuals draw from: here, and in the window on a second screen (ui/Show.svelte)
  const hitListeners = new Set<(track: number, vel: number, kick: boolean) => void>();
  engine.onHit = (t, v) => {
    const kick = store.get().tracks[t]?.kind === 'kick';
    for (const fn of hitListeners) try { fn(t, v, kick); } catch { /* a window that has gone */ }
  };
  const visualStage: GrooveStage = {
    bins: () => engine.bins(),
    level: () => engine.master().level,
    scope: () => engine.scope(),
    view: () => ({ project: store.get(), pos, playing, ahead: { jump: engine.stage.jump, hold: engine.stage.hold }, queued: playing ? engine.queuedPattern : null }),
    onHit: (fn) => { hitListeners.add(fn); return () => void hitListeners.delete(fn); },
  };
  publishStage(visualStage);
  // the rack lights up on every hit for as long as it is on screen
  let rackStop: (() => void) | null = null;
  const rackHits = (fn: ((track: number, vel: number) => void) | null) => { rackStop?.(); rackStop = fn ? visualStage.onHit(fn) : null; };
  store.paramHook = (t, p, v) => performer.move(t, p, v);
  store.takeKey = () => performer.takeKey();
  const library = new Library(store);
  criticProject(() => library.current?.id ?? null);
  let libVersion = $state(0);
  library.onChange = () => libVersion++;
  library.beforeSwitch = () => { performer.forget(); setSongFrom(null); if (engine.isPlaying) engine.stop(); playing = false; editing = null; };
  library.onSamples = () => { sampleVersion++; engine.samplesReady(); };
  let sharedError = $state(false);

  // the app starts on the projects screen: nothing is on screen until a project is picked or made
  let home = $state(true);
  function showProject() {
    home = false;
    section = 'create';
    visuals = false;
    window.scrollTo(0, 0);
    void engine.warmUp().catch(() => {});
  }
  function showProjects() {
    if (engine.isPlaying) engine.stop();
    playing = false;
    editing = null;
    genFor = null;
    sheet = null;
    home = true;
    window.scrollTo(0, 0);
  }

  // --- the step-by-step guide: from a style to a finished beat (src/lab/guide.ts) ---
  let guide = $state<{ fresh: boolean } | null>(null);
  /** the project this run of the guide made: another style starts it over instead of making a second one */
  let guideId: string | null = null;
  let guideName = '';
  /** the empty default a first run was given: it goes once the guide has made a real project */
  let guideReplaces: string | null = null;
  function openGuide(fresh: boolean) {
    help.open = null;
    sheet = null;
    genFor = null;
    editing = null;
    guideId = null;
    if (engine.isPlaying) engine.stop();
    guide = { fresh };
  }
  async function guideStart(g: Genre): Promise<boolean> {
    // audio unlocks inside the tap itself: start it before anything is awaited
    const ready = engine.ensureBuilt().catch(() => {});
    engine.stopPreview();
    try {
      const label = tl(g.label);
      const taken = (await library.list()).filter((m) => m.id !== guideId).map((m) => m.name);
      let name = label;
      for (let n = 2; taken.includes(name); n++) name = `${label} ${n}`;
      if (guideId && library.current?.id === guideId) {
        store.replace(guideProject(g));
        // a name typed by hand stays
        if (library.current.name === guideName) await library.rename(guideId, name);
      } else {
        await library.create(name, guideProject(g));
        guideId = library.current?.id ?? null;
        if (guideReplaces && guideReplaces !== guideId) await library.remove(guideReplaces);
        guideReplaces = null;
      }
      guideName = name;
    } catch {
      notify(tl('Could not start that style. Try another one.'), 4000);
      return false;
    }
    await ready;
    return true;
  }
  function guideExit(r: { started: boolean; done: boolean }) {
    const wasHome = home;
    guide = null;
    guideReplaces = null;
    setSongFrom(null);
    if (!r.started) return; // nothing was made: back to the projects screen
    if (wasHome || r.done) showProject();
    if (!r.done) return;
    // the song is what was made last: show it
    if (desktop) section = 'arrange';
    else void tick().then(() => shell?.showSong());
  }

  let project = $state(store.get());
  let playing = $state(false);
  let pos = $state<PlayPosition>(NO_POSITION);
  let queued = $state<number | null>(null);
  let canUndo = $state(false);
  let canRedo = $state(false);
  let section = $state<ViewId>('ideas');
  let visuals = $state(false);
  // the top bar's button: the visuals take the place of the pads, and give it back
  function showVisuals() {
    visuals = !(visuals && section === 'perform');
    section = 'perform';
  }
  /** the command palette is open */
  let palette = $state(false);
  let sheet = $state<'project' | 'settings' | 'account' | 'history' | 'release' | 'keys' | 'publish' | null>(null);
  // the generator, opened from Steps or Clips on a track
  let genFor = $state<number | null>(null);
  // Generate makes new clips; a clip that has notes gets Develop, under the steps or the roll
  let devOpen = $state(false);
  const written = (t: number) => genTracks(project, t).some((x) => holdsNotes(project.patterns[project.current], x));
  function develop(t: number) {
    genFor = null;
    if (!desktop) { shell?.develop(t); return; }
    // the drums are generated together: develop one that has notes
    const mine = genTracks(project, t);
    const track = holdsNotes(project.patterns[project.current], t) ? t : (mine.find((x) => holdsNotes(project.patterns[project.current], x)) ?? t);
    openNotes(track, project.current);
    devOpen = true;
    void tick().then(() => document.querySelector('[data-tour="develop"]')?.scrollIntoView({ block: 'nearest' }));
  }
  let gridTrack = $state(0);
  let view = $state<'grid' | 'roll'>('grid');
  const melodic = (t: number) => ['bass', 'lead', 'chord', 'bell'].includes(project.tracks[t]?.kind);
  let soundTrack = $state(0);
  // removing tracks can leave a selection past the end
  $effect(() => {
    const last = project.tracks.length - 1;
    if (gridTrack > last) gridTrack = last;
    if (soundTrack > last) soundTrack = last;
  });
  // the critic looks at written parts again after each change (and once a minute): kept, edited, cleared, replaced
  $effect(() => {
    void project;
    // read when it fires: the beat and the id of the open project change together
    const t = setTimeout(() => settleCritic(store.get()), 1500);
    return () => clearTimeout(t);
  });
  onMount(() => {
    const id = setInterval(() => settleCritic(store.get()), 60_000);
    return () => clearInterval(id);
  });
  let activeSlice = $state(0);
  let sampleVersion = $state(0);
  let userPresets = $state<UserPreset[]>([]);
  let editing = $state<{ track: number; step: number } | null>(null);
  let updateReady = $state(false);
  // welcome tour: offered once, replayable from Settings; it opens views as it goes and puts the view back
  let touring = $state(false);
  let tourFrom: ViewId = 'create';
  let tourList = $state<TourStep[]>([]);
  let hits = $state(0);
  performer.onDown = () => { if (touring) hits++; };
  /** what the steps of the tour wait for */
  const deeds = $derived<Record<TourDeed, unknown>>({
    play: playing, clip: project.patterns.some((pt) => pt.has.some(Boolean)), edit: (void project, store.undoStamp),
    menu: menu.open !== null, many: picked.many, find: palette, hit: hits, walk: mapView.walks,
  });
  function startTour(mode: TourMode = 'full') {
    tourFrom = section;
    let storage: Storage | null = null;
    try { storage = localStorage; } catch { /* storage blocked */ }
    // the phone's and the tablet's simple interface has a short tour of its own
    tourList = desktop ? tourSteps(mode, tourSeenVersion(storage)) : mode === 'full' ? PHONE_TOUR : [];
    touring = tourList.length > 0;
  }
  function showTourStep(s: TourStep) {
    // what it points at has to be on the screen
    if (desktop && isDocked(s.tab)) setPanel(s.tab, { dock: s.tab === 'create' || panels[s.tab].dock, sound: s.tab === 'create' || panels[s.tab].sound }, false);
    if (s.sound) soundTab.at = s.sound;
    dismissToast(); // the message about the step before would lie on the card
    sheet = null;
    visuals = false;
    if (!desktop) shell?.showPlace(s.place ?? 'map');
    section = s.tab;
  }
  function endTour() {
    touring = false;
    try { markTourSeen(localStorage); } catch { /* storage blocked */ }
    section = tourFrom;
    if (!desktop) shell?.home();
    window.scrollTo(0, 0);
  }
  // the tour points into a project, so it waits for one to be on screen
  let tourOffered = false;
  $effect(() => {
    if (home || guide || tourOffered) return;
    tourOffered = true;
    let storage: Storage | null = null;
    try { storage = localStorage; } catch { /* storage blocked */ }
    if (!tourToOffer({ storage, webdriver: navigator.webdriver })) return;
    // the phone's first run opens on the start screen instead; the tour is one of its answers
    setTimeout(() => {
      if (updateReady || welcome || home || guide) return;
      // asked again now: the start screen may have been answered meanwhile, and that settles the tour
      const offer = tourToOffer({ storage, webdriver: navigator.webdriver });
      if (offer) startTour(offer);
    }, 800);
  });
  let rec = $state(false);
  let quant = $state(performer.strength);
  let playTarget = $state(-1);
  let playOctave = $state(3);
  // each instrument opens the keyboard in its own register
  const OCTAVE: Record<string, number> = { bass: 1, lead: 4, chord: 3, bell: 4 };
  function pickPlayTarget(t: number) {
    playTarget = t;
    const kind = project.tracks[t]?.kind;
    if (kind && OCTAVE[kind] !== undefined) playOctave = OCTAVE[kind];
  }
  // --- computer keyboard ---
  onMount(() => installFocusWatch(document));
  /** Space went down as Play: the button that has the focus must not be pressed by its release */
  let spaceDown = false;
  /** Live: a key held down does its thing only until it is let go. What to do then, by key. */
  const LATCH_MS = 500;
  const held = new Map<string, { at: number; back: () => void }>();
  /** Does it now, and again on release if the key was held. */
  function latch(e: KeyboardEvent, fn: () => void) {
    fn();
    if (feel.live) held.set(e.code, { at: e.timeStamp, back: fn });
  }
  function onKeyUp(e: KeyboardEvent) {
    const h = held.get(e.code);
    held.delete(e.code);
    if (h && e.timeStamp - h.at > LATCH_MS) h.back();
    if (e.code === 'Space' && spaceDown) { spaceDown = false; e.preventDefault(); }
    performer.up(`key:${e.code}`);
  }
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (menu.open || palette) return; // both have keys of their own
    if (home || guide || editing || help.open !== null || sheet === 'project' || sheet === 'account' || sheet === 'history' || sheet === 'release' || sheet === 'keys') return; // the step editor, the tour and these sheets have their own keys
    const a = keyAction(e, { notes: feel.notes, live: feel.live && desktop });
    if (!a) return;
    // on the tour the music, undo and the search go on working; on its card Space presses the button
    if (touring && !(a.type === 'undo' || a.type === 'redo' || a.type === 'palette' || (a.type === 'play' && !el?.closest('.tour')))) return;
    // from anywhere, a text field too: the browser would offer to save the page
    if (a.type === 'save') { e.preventDefault(); if (!e.repeat) void saveNow(); return; }
    // from a text field as well
    if (a.type === 'palette') { if (desktop && sheet === null && genFor === null) { e.preventDefault(); palette = true; } return; }
    // the timeline loops the block that is selected there
    if (a.type === 'loop' && section === 'arrange') return;
    // the settings, the generator or a list has the focus: letters are not notes there, but play and undo always work
    const over = sheet !== null || genFor !== null;
    const scope = keyScope(el, byKeyboard(), over);
    if (scope === 'none' || (scope === 'space' && a.type !== 'play')) return;
    // a number just typed counts before the track starts
    if (scope === 'space') el?.blur();
    if ((over || el?.tagName === 'SELECT') && a.type !== 'play' && a.type !== 'undo' && a.type !== 'redo') return;
    if (!over && el?.closest?.('dialog')) return;
    if (a.type === 'view') {
      // once the focus was moved with the keyboard, Tab goes on moving it
      if (byKeyboard()) return;
      e.stopPropagation();
    }
    if (a.type === 'play') spaceDown = true;
    if (e.repeat && a.type !== 'undo' && a.type !== 'redo') { e.preventDefault(); return; }
    e.preventDefault();
    switch (a.type) {
      case 'play': void toggle(); break;
      case 'undo': store.undo(); break;
      case 'redo': store.redo(); break;
      case 'rec': void toggleRec(); break;
      case 'capture': capture(); break;
      case 'continue': void goOn(); break;
      case 'notekeys': toggleNoteKeys(); break;
      case 'metro': latch(e, toggleMetro); break;
      case 'draw': latch(e, () => setDraw(!feel.draw)); break;
      case 'solo': { const t = gridTrack; latch(e, () => store.toggleSolo(t)); break; }
      case 'mute': { const t = a.track ?? gridTrack; if (project.tracks[t]) latch(e, () => store.toggleMute(t)); break; }
      case 'keys': sheet = 'keys'; break;
      case 'settings': sheet = 'settings'; break;
      case 'quantize': store.quantize([{ pattern: project.current, track: gridTrack }], 1); break;
      case 'view': latch(e, switchView); break;
      case 'saveas': void saveCopy(); break;
      case 'open': sheet = 'project'; break;
      case 'new': void newProject(); break;
      case 'export': if (!busy) void renderSong(); break;
      case 'loop': toggleLoop(); break;
      case 'track': addTrack(a.kind); break;
      case 'launchquant': store.setQuant(a.steps); break;
      case 'recsong': void toggleRecArr(true); break;
      case 'tosong': if (project.arr.length) store.setMode('arrangement'); break;
      case 'octave': playOctave = Math.min(7, Math.max(0, playOctave + a.delta)); break;
      case 'pad': if (project.tracks[a.track]) performer.down(`key:${e.code}`, a.track); break;
      case 'note': {
        const track = noteTarget(project, playTarget);
        const t = project.tracks[track];
        const notes = t.kind === 'sampler' ? [a.semitone % Math.max(1, t.slices)] : notesFor(project, track, (playOctave + 1) * 12 + a.semitone);
        performer.down(`key:${e.code}`, track, notes);
        break;
      }
    }
  }

  // --- the command palette, and what the menu of a track opens ---
  function openSound(tab: SoundTab, t = gridTrack) {
    if (!isDocked(section)) section = 'create';
    if (isDocked(section)) setPanel(section, { sound: true });
    visuals = false;
    pickTrack(t);
    soundTab.at = tab;
  }
  const canGenerate = (t: number) => GEN_KINDS.includes(project.tracks[t]?.kind);
  const generateFor = (t: number) => { pickTrack(t); genFor = t; };
  trackDoors.sound = (t) => openSound('sound', t);
  trackDoors.generate = generateFor;
  trackDoors.canGenerate = canGenerate;
  trackDoors.pick = (t) => pickTrack(t);
  async function takeSound(s: SoundItem) {
    const t = soundTrack;
    if (!s.user) store.setPreset(t, s.id);
    else if (!(await applyUserSound(store, engine, t, s.user))) { notify(tl('The audio of this sound is not in this browser any more.')); return; }
    if (!engine.isPlaying) void engine.audition(t, padNotes(store.get(), t, 4));
  }
  const doors: Doors = {
    view: (v) => { section = v; visuals = false; }, notes: () => openNotes(gridTrack, project.current), sound: openSound, visuals: showVisuals,
    toggle: () => void toggle(), goOn: () => void goOn(), fromStart: () => { if (project.arr.length) void playFrom(0); else notify(tl('Add blocks in Song first.')); }, loop: toggleLoop, metro: toggleMetro, rec: () => void toggleRec(), capture, stopClips: () => engine.stopAll(),
    undo: () => store.undo(), redo: () => store.redo(), save: () => void saveNow(), saveCopy: () => void saveCopy(), newProject: () => void newProject(), projects: () => (sheet = 'project'), history: () => (sheet = 'history'), settings: () => (sheet = 'settings'), keys: () => (sheet = 'keys'),
    theme: () => applyTheme(theme.now === 'light' ? 'dark' : 'light'), noteKeys: toggleNoteKeys,
    wav: () => void renderSong(), stems: () => void renderStemsZip(), release: () => (sheet = 'release'), ableton: () => void exportToLive(), share: () => shareTheBeat(),
    pick: (t) => editClip(t, project.current), mute: (t) => store.toggleMute(t), solo: (t) => store.toggleSolo(t), generate: generateFor, canGenerate, develop,
    quantize: () => store.quantize([{ pattern: project.current, track: gridTrack }], 1), addTrack,
    scene: (s) => { store.selectPattern(s); engine.launchScene(s, true); }, take: (s) => void takeSound(s), help: (id) => (help.open = id as typeof help.open),
  };

  // --- what the keys do beyond the transport ---
  async function saveNow() {
    await library.flush();
    notify(tl('Saved. Groove also saves by itself after every change.'), 2500);
  }
  async function saveCopy() {
    used('export', 'file');
    await library.duplicate(tl('{name} copy', { name: library.current?.name ?? '' }));
    notify(tl('Now you are in a copy: {name}', { name: library.current?.name ?? '' }));
  }
  async function newProject() {
    await library.create(tl('Beat {n}', { n: (await library.list()).length + 1 }));
    showProject();
  }
  function addTrack(kind: NewTrack) {
    if (project.tracks.length >= MAX_TRACKS) { notify(tl('Up to {n} tracks.', { n: MAX_TRACKS })); return; }
    store.addTrack(kind);
    pickTrack(project.tracks.length - 1);
    view = melodic(gridTrack) ? 'roll' : 'grid';
  }
  function toggleNoteKeys() {
    performer.upAll();
    setNotes(!feel.notes);
    notify(feel.notes ? tl('Letters play notes. With Shift they are commands.') : tl('Letters are commands: S solo, O metronome.'), 2500);
  }
  function switchView() {
    section = section === 'arrange' ? 'create' : 'arrange';
    visuals = false;
    feel.pane = 'clips';
  }
  let recArr = $state(false);
  /** Launches are written onto the timeline while this is on. `start`: from a stop it also starts playing. */
  async function toggleRecArr(start = false) {
    recArr = !recArr;
    engine.setArrangementRecord(recArr);
    if (recArr && project.mode === 'arrangement') store.setMode('session');
    if (recArr && start && !engine.isPlaying) await toggle();
  }
  /** the bar the song was in last: Shift + Space goes on from it */
  let lastBar = 0;
  async function goOn() {
    if (engine.isPlaying || project.mode !== 'arrangement') { await toggle(); return; }
    engine.songFrom = lastBar;
    await toggle();
    engine.songFrom = songFrom; // the marker on the timeline stays
  }

  // --- Web MIDI (Chrome, Edge, Android; not iOS): notes, mapped knobs, clock ---
  const midi = new Midi({ store, engine, performer, playTarget: () => playTarget, selTrack: () => soundTrack });
  let midiVersion = $state(0);
  // --- Ableton Link through the Groove Link program; following a MIDI clock as well would be two masters ---
  const link = new Link({ store, engine });
  let linkVersion = $state(0);
  midi.onChange = () => { midiVersion++; if (midi.sync === 'follow') link.disable(); };
  const liveOut = new LiveOut({ engine, store, link });
  link.onChange = () => { linkVersion++; liveOut.sync(); if (link.on && midi.sync === 'follow') midi.setSync('internal'); };
  liveOut.onChange = () => linkVersion++;
  liveOut.onSilent = () => notify(tl('Groove’s synths and drums now sound in Live.'), 4000);
  // through the IAC bus what Groove sends comes straight back in
  midi.echo = (name) => name === 'Groove' || (liveOut.active && link.midi === 'iac' && /\bIAC\b/i.test(name));
  liveOut.sync();

  function setRec(on: boolean) {
    rec = on;
    performer.setRec(on);
  }
  // --- Capture: what was just played, though nothing was recording, becomes a clip ---
  let canCapture = $state(false);
  performer.onPlayed = (any) => (canCapture = any);
  function capture() {
    const c = performer.capture();
    if (!c) { notify(tl('Nothing to capture yet: play something first.')); return; }
    const scene = store.addCapture(c, performer.strength);
    if (scene < 0) { notify(tl('No scene has an empty slot for it: delete a clip first.')); return; }
    performer.forget();
    performer.took(c.parts.map((x) => ({ pattern: scene, track: x.track })));
    // the editor shows the new clip
    store.selectPattern(scene);
    const track = c.parts[0].track;
    gridTrack = track;
    soundTrack = track;
    view = melodic(track) ? 'roll' : 'grid';
    // it is heard at once: in phase with what is playing, or from its start
    if (engine.isPlaying) c.parts.forEach((x) => engine.continueClip(x.track, scene, c.start));
    else engine.launchScene(scene, true);
    notifyUndo(tl('Captured: {names} · {bars} bar(s) · scene {scene}', { names: c.parts.map((x) => project.tracks[x.track].name).join(', '), bars: c.bars, scene: scene + 1 }), store);
  }
  // one bar of clicks before a take that starts from a stop
  let count = $state<number | null>(null);
  engine.onCount = (n) => (count = n);
  /** ● REC: joins in when something plays; from a stop it counts in a bar and starts. Pressed during the count-in, it calls it off. */
  async function toggleRec() {
    if (rec) {
      const counting = count !== null;
      setRec(false);
      if (counting) { engine.stop(); playing = false; }
      return;
    }
    setRec(true);
    if (engine.isPlaying) return;
    await engine.play('current', true);
    playing = engine.isPlaying;
  }

  // --- recording a live set, rendering the song, and how long a recording has run ---
  let recSet = $state(false);
  let busy = $state(false);
  /** how much of a render is done, when it can tell: the tape in the message winds over with it */
  let part = $state<number | undefined>();
  $effect(() => { if (busy) return () => (part = undefined); });
  let notice = $state('');
  let failure = $state('');
  let recSince = $state<number | null>(null);
  let clock = $state(0);
  $effect(() => {
    if (!(rec || recSet)) { recSince = null; return; }
    recSince ??= Date.now();
    clock = Date.now();
    const t = setInterval(() => (clock = Date.now()), 500);
    return () => clearInterval(t);
  });
  const recElapsed = $derived(recSince === null ? 0 : Math.max(0, (clock - recSince) / 1000));

  async function toggleSet() {
    failure = '';
    if (!recSet) {
      try {
        // never leave the button dead: if the browser is slow to confirm, carry on after 2 s
        await Promise.race([engine.startRecording(), new Promise((r) => setTimeout(r, 2000))]);
        recSet = true;
        notice = tl('Recording. Play and mix — press “Stop” when you are done.');
      } catch {
        failure = tl('Could not start recording');
      }
      return;
    }
    recSet = false;
    busy = true;
    try {
      download(await blobToWav(await engine.stopRecording()), 'groove-set.wav');
      notice = tl('Done: groove-set.wav');
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not save the recording');
      notice = '';
    } finally {
      busy = false;
    }
  }
  async function renderSong() {
    used('export', 'wav');
    busy = true;
    failure = '';
    notice = tl('Rendering…');
    try {
      download(await renderProject(project), 'groove-song.wav');
      notice = tl('Done: groove-song.wav');
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not render');
      notice = '';
    } finally {
      busy = false;
    }
  }
  async function renderStemsZip() {
    used('export', 'stems');
    busy = true;
    failure = '';
    notice = tl('Rendering…');
    try {
      const files = await renderStems(project, (done, total) => {
        part = done / total;
        notice = tl('Rendering stems: {done} of {total}', { done: Math.min(done + 1, total), total });
      });
      if (!files.length) { notice = tl('No tracks to export: every audible track is empty.'); return; }
      const name = `${projectName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'groove'}-stems.zip`;
      download(new Blob([zip(files) as BlobPart], { type: 'application/zip' }), name);
      notice = tl('Done: {name}', { name });
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not render');
      notice = '';
    } finally {
      busy = false;
    }
  }
  async function exportToLive() {
    used('export', 'ableton');
    busy = true;
    failure = '';
    notice = tl('Rendering…');
    try {
      const { exportLive } = await import('../export/als/export');
      const data = await exportLive(project, fileBase(), (done, total) => {
        part = done / total;
        notice = tl('Making the Live project: {done} of {total}', { done: Math.min(done + 1, total), total });
      });
      const name = `${fileBase()}-ableton.zip`;
      download(new Blob([data as BlobPart], { type: 'application/zip' }), name);
      notice = tl('Done: {name}. Unzip it, then open the .als file in Live.', { name });
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not render');
      notice = '';
    } finally {
      busy = false;
    }
  }
  async function exportToDaw(daw: import('../export/daw').AnyDaw) {
    used('export', daw);
    busy = true;
    failure = '';
    notice = tl('Rendering…');
    try {
      const base = fileBase();
      if (daw === 'dawproject') {
        const { exportDawproject } = await import('../export/dawproject');
        const data = await exportDawproject(project, base, (done, total) => {
          part = done / total;
          notice = tl('Rendering stems: {done} of {total}', { done: Math.min(done + 1, total), total });
        });
        download(new Blob([data as BlobPart], { type: 'application/octet-stream' }), `${base}.dawproject`);
        notice = tl('Done: {name}. Open it in Bitwig Studio, Studio Pro or Cubase 14 and later.', { name: `${base}.dawproject` });
        return;
      }
      const { exportDaw, DAW_NAMES } = await import('../export/daw');
      const data = await exportDaw(project, base, daw, i18n.lang, (done, total) => {
        part = done / total;
        notice = tl('Rendering stems: {done} of {total}', { done: Math.min(done + 1, total), total });
      });
      if (!data) { notice = tl('No tracks to export: every audible track is empty.'); return; }
      const name = `${base}-${daw}.zip`;
      download(new Blob([data as BlobPart], { type: 'application/zip' }), name);
      notice = tl('Done: {name}. Unzip it and follow README.txt to open it in {daw}.', { name, daw: DAW_NAMES[daw] });
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not render');
      notice = '';
    } finally {
      busy = false;
    }
  }
  // --- the phone's Share page: a link, or audio that is made first and sent with a second tap ---
  let rendered = $state<{ blob: Blob; name: string } | null>(null);
  // audio belongs to the project it was made from
  $effect(() => { void project; untrack(() => (rendered = null)); });
  const fileBase = () => projectName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'groove';
  async function makeAudio() {
    busy = true;
    failure = '';
    notice = tl('Rendering…');
    const src = project;
    try {
      const blob = await renderProject(src);
      // edited while it rendered: that audio is not this project's any more, so it is not offered
      if (project === src) { rendered = { blob, name: `${fileBase()}.wav` }; notice = ''; }
      else notice = tl('The project changed while the audio was being made: make it again.');
    } catch (e) {
      failure = e instanceof Error ? e.message : tl('Could not render');
      notice = '';
    } finally {
      busy = false;
    }
  }
  function saveAudio() {
    if (!rendered) return;
    download(rendered.blob, rendered.name);
    notice = tl('Done: {name}', { name: rendered.name });
  }
  async function shareAudio() {
    used('export', 'audio');
    const r = rendered;
    if (!r) return;
    // straight from the tap, the file already made: the share sheet needs a fresh gesture
    const res = await shareFile(navigator, new File([r.blob], r.name, { type: 'audio/wav' }), { title: projectName });
    if (res === 'unsupported' || res === 'failed') saveAudio();
  }
  /** With accounts there is a choice to make: a short link with the audio, or one with the notes in it. */
  function shareTheBeat() {
    if (ACCOUNTS) sheet = 'publish';
    else void shareBeatLink();
  }
  /** What was sent is what an answer will be joined against. */
  async function keepSent() {
    const id = library.current?.id;
    if (!id) return;
    const sent = store.get();
    await changeVersions(id, (l) => keep(l, { id: newId(), name: tl('Sent as a link'), at: Date.now(), project: sent })).catch(() => {});
  }
  /** The whole beat, recordings and all, as a `.groove` file: into a chat where the share sheet takes such files, else saved here. */
  async function sendFile() {
    used('export', 'file');
    notice = failure = '';
    try {
      const f = await library.exportFile();
      const file = new File([f.text], f.name, { type: 'application/json' });
      const r = await shareFile(navigator, file, { title: projectName });
      if (r === 'shared') await keepSent();
      else if (r !== 'cancelled') {
        download(file, f.name);
        notice = tl('Saved {file}. Send it to a friend: Import file on the projects screen opens it.', { file: f.name });
        await keepSent();
      }
    } catch { failure = tl('Could not make the file. Try again.'); }
  }
  async function shareBeatLink() {
    used('export', 'link');
    notice = '';
    failure = '';
    const r = await makeBeatLink(
      $state.snapshot(project) as Project,
      { title: tl('A beat made in Groove'), text: tl('Open it to play and remix: {name}', { name: projectName }) },
      location,
      navigator,
      projectName,
    );
    if (r.status === 'toobig') failure = tl('This beat is too big for a link: use Export file instead.');
    else if (r.status === 'failed') failure = tl('Could not share the link.');
    else if (r.status === 'copied') notice = tl('Link copied');
    if (r.status === 'shared' || r.status === 'copied') await keepSent();
    if (r.samples.length && (r.status === 'shared' || r.status === 'copied')) {
      notice = `${notice && `${notice}.`} ${tl('A link carries no recordings: {names}. Send the beat as a file to keep them.', { names: r.samples.join(', ') })}`.trim();
    }
  }
  const hasAudio = $derived(tracksWithSamples(project).length > 0);
  const stemsHint = $derived(tl('One WAV per track ({n}) in a ZIP, each through the same mix.', { n: stemTracks(project).length }));
  const renderHint = $derived(
    tl('Faster than real time: {what}, ≈ {seconds} s + tail.', {
      what: project.arr.length ? tl('the whole arrangement') : tl('the current pattern ×4'),
      seconds: Math.round(renderSeconds(project)),
    }),
  );

  let metro = $state(false);
  function toggleMetro() {
    metro = !metro;
    engine.metronome = metro;
  }
  // Loop: on while a loop range is set on the timeline; switching it on loops the first four bars of the arrangement
  const loopOn = $derived(!!validLoop(project.arrLoop));
  function toggleLoop() {
    if (loopOn) { store.arrSetLoop(null); return; }
    const bars = arrBars(project.arr);
    if (!bars) { notice = tl('Add blocks in Song first, then loop them.'); return; }
    store.arrSetLoop(loopBetween(0, Math.min(4, bars) - 1));
  }
  const projectName = $derived.by(() => { void libVersion; return library.current?.name ?? 'Groove'; });
  // what the phone's "put it on the home screen" card needs: how many visits this is, and whether the browser can do it
  let installed = $state(false);
  let canInstall = $state(false);
  // the traces are of the beat on screen
  $effect(() => { void libVersion; void project; untrack(() => traces.open(library.current?.id ?? '')); });
  onPwa((s) => { updateReady = s.update; installed = s.installed; canInstall = s.canInstall; });

  store.subscribe((p) => {
    project = p;
    canUndo = store.canUndo;
    canRedo = store.canRedo;
    revalidateToast();
  });
  engine.onPosition = (p) => {
    pos = p;
    if (p.bar >= 0) lastBar = p.bar;
    queued = engine.queuedPattern;
    // a clip launched while stopped starts the transport from inside the engine
    playing = engine.isPlaying;
    // what is left sounding untouched leaves a trace on the map
    if (p.bar < 0 && playing) traces.hear(project, p, () => engine.roam.places(project));
    // stopping ends the take, so the next ● REC starts one
    if (rec && !playing) setRec(false);
  };
  // the screen stays on while music plays, or is being listened to for the visuals
  let listening = $state(false);
  $effect(() => keepAwake(playing || listening));
  onMount(() => installRanges(document));
  // projects follow the account; sync never swaps the open one under someone's hands
  let libraryReady = $state(false);
  library.mayReplace = (gone) => !engine.isPlaying && !rec && !busy && !guide && !editing && !welcome && genFor === null && sheet !== 'history' && sheet !== 'release' && sheet !== 'publish' && (home || !gone);
  library.onReplaced = () => { if (!home) notify(tl('Updated from another device')); };
  $effect(() => {
    if (libraryReady && account.email) return untrack(() => startCloud(library, store));
  });
  onMount(() => void resumeAccount().then((r) => {
    if (r) notify('error' in r ? r.error : tl('Signed in as {email}', { email: r.email }), 6000);
  }));

  onMount(() => {
    void listUserPresets().then((l) => (userPresets = l));
    void library.start().then(() => {
      libraryReady = true;
      const first = welcomeToOffer(welcomeEnv(), library.firstRun);
      if (toStart()) {
        if (first) welcomeGuide();
        else { welcome = null; openGuide(true); }
        return;
      }
      if (madeThere()) return openFirstBeat(library.firstRun);
      if (location.hash.startsWith(GO_HASH)) return arrive();
      // nothing saved here before: ask what to start with (the library knows only now)
      if (welcome === 'wait') welcome = first ? 'show' : null;
    });
    // storage that never answers must not leave the veil up
    const giveUp = setTimeout(() => { if (welcome === 'wait') welcome = null; }, 4000);
    return () => { clearTimeout(giveUp); library.stop(); };
  });

  /** the address carries what was made on the start page */
  const madeThere = () => location.hash.startsWith(TAKE_HASH) || location.hash.startsWith(BEAT_HASH) || location.hash.startsWith(WALK_HASH) || location.hash.startsWith(SOUND_HASH) || location.hash.startsWith(REMIX_HASH) || location.hash.startsWith(LINK_HASH) || location.hash === TRACK_HASH;
  /** `#/app/beat/<beat>`, `#/app/walk/<beat>` (the same on the map, with its neighbours), `#/app/sound/<sound>/<beat>`, `#/app/b/<slug>` (a beat of the library): it becomes a project, once, and is on screen. */
  async function openFirstBeat(firstRun = false) {
    if (location.hash === TRACK_HASH) return openMade(firstRun);
    if (location.hash.startsWith(REMIX_HASH) || location.hash.startsWith(LINK_HASH)) return openRemix(firstRun);
    const ours = location.hash.startsWith(TAKE_HASH) ? beatBy(location.hash.slice(TAKE_HASH.length)) : undefined;
    const withSound = location.hash.startsWith(SOUND_HASH);
    const onMap = location.hash.startsWith(WALK_HASH);
    const parts = location.hash.slice((withSound ? SOUND_HASH : onMap ? WALK_HASH : BEAT_HASH).length).split('/');
    const sound = withSound ? decodeSound(parts.shift()!) : undefined;
    const grid = decodeGrid(parts.join('/'));
    history.replaceState(null, '', location.pathname + location.search + APP_HASH);
    if (!ours && (!grid || sound === null)) { welcome = null; sharedError = true; return; }
    const beat = ours ? beatProject(ours) : onMap ? firstMapProject(grid!, neighbourNames()) : firstBeatProject(grid!, sound ?? undefined);
    const empty = firstRun ? library.current : null;
    try {
      const label = ours?.name ?? tl('First beat');
      const taken = (await library.list()).map((m) => m.name);
      let name = label;
      for (let n = 2; taken.includes(name); n++) name = `${label} ${n}`;
      await library.create(name, phone ? phoneProject(beat) : beat);
      // the empty default just made for this browser is not a project anyone chose to keep
      if (empty && library.current && empty.id !== library.current.id) await library.remove(empty.id);
    } catch {
      welcome = null;
      notify(tl('Could not open the beat. Try again.'), 4000);
      return;
    }
    // on a phone this answers "What shall we start with?"
    if (welcome) answerWelcome();
    else showProject();
    // the map is where the visitor just was; a phone opens on it by itself
    if (onMap) { await tick(); showScreen('map'); }
  }

  /** `#/app/track`: the track of the make page becomes a project. It is forgotten there only once it is one here. */
  async function openMade(firstRun: boolean) {
    const made = loadMade();
    history.replaceState(null, '', location.pathname + location.search + APP_HASH);
    if (!made) { if (welcome === 'wait') welcome = null; return; }
    const project = await decodeShare(made.code);
    if (!project) { welcome = null; sharedError = true; return; }
    const empty = firstRun ? library.current : null;
    try {
      const label = tl('My track');
      const taken = (await library.list()).map((m) => m.name);
      let name = label;
      for (let n = 2; taken.includes(name); n++) name = `${label} ${n}`;
      await library.create(name, phone ? phoneProject(project) : project);
      if (empty && library.current && empty.id !== library.current.id) await library.remove(empty.id);
    } catch {
      welcome = null;
      notify(tl('Could not open the track. Try again.'), 4000);
      return;
    }
    clearMade();
    track('made_opened', { style: (made.chain as { style?: string } | null)?.style ?? '' });
    if (welcome) answerWelcome();
    else showProject();
  }

  /** `#/app/s/<id>`, `#/app/link/<beat>`: a beat someone shared becomes a project here, with the audio it has. The address stays until it has, so a reload tries again. */
  let remixing = $state(false);
  let remixFailed = $state<'' | 'gone' | 'offline'>('');
  async function openRemix(firstRun = false) {
    if (remixing) return;
    const link = location.hash.startsWith(LINK_HASH) ? location.hash.slice(LINK_HASH.length) : null;
    const id = link === null ? sharedId(location.hash.slice(REMIX_HASH.length)) : null;
    const done = () => history.replaceState(null, '', location.pathname + location.search + APP_HASH);
    const empty = firstRun ? library.current : null;
    remixing = true;
    remixFailed = '';
    try {
      const answer = id ? await getShared(id) : null;
      const beat = link !== null ? await readLink(link) : answer && readShared(answer);
      if (!beat) { done(); if (welcome === 'wait') welcome = null; remixFailed = 'gone'; return; }
      const project = await remix(beat, (s) => sharedFile(beat.id, s), { newId, save: saveSample });
      const label = beat.name ? tl('{name} (remix)', { name: beat.name }) : tl('Shared beat');
      const taken = (await library.list()).map((m) => m.name);
      let name = label;
      for (let n = 2; taken.includes(name); n++) name = `${label} ${n}`;
      await library.create(name, phone ? phoneProject(project) : project);
      if (empty && library.current && empty.id !== library.current.id) await library.remove(empty.id);
      done();
      if (beat.id) noteShared(beat.id, 'take');
      track('remix_open', {});
      if (welcome) answerWelcome();
      else showProject();
    } catch {
      if (welcome === 'wait') welcome = null;
      remixFailed = 'offline';
    } finally { remixing = false; }
  }

  /** From an article of the knowledge base to the screen it tells about. */
  async function showScreen(id: ScreenId) {
    sheet = null; genFor = null; palette = false; visuals = false;
    if (id === 'make' || id === 'beats') { location.hash = id === 'make' ? MAKE_HASH : '#/b'; return; }
    if (id === 'settings') { sheet = 'settings'; return; }
    if (id === 'projects') { if (!home) showProjects(); return; }
    // without accounts sharing acts at once: show the menu it is in, and leave the press to the reader
    if (id === 'share' && !ACCOUNTS) id = 'export';
    // everything else is inside a project, and out of the guide
    guide = null;
    if (home) showProject();
    await tick();
    if (id === 'history') sheet = 'history';
    else if (id === 'release') sheet = 'release';
    else if (id === 'share') shareTheBeat();
    else if (id === 'generate') {
      const t = canGenerate(gridTrack) ? gridTrack : project.tracks.findIndex((_, i) => canGenerate(i));
      if (t < 0) return;
      if (desktop) generateFor(t); else shell?.write(t, project.current);
    } else if (id === 'develop') develop(gridTrack);
    else if (!desktop) {
      if (id === 'find' || id === 'rack') notify(tl('Only on a computer'));
      else if (id === 'clips' || id === 'map') shell?.showPlace(id);
      else if (id === 'song') shell?.showSong();
      else if (id === 'mix' || id === 'pads') shell?.showPlace(id);
      else if (id === 'export') shell?.goPage('share');
      else if (id === 'notes') shell?.write(gridTrack, project.current, false);
      else if (id === 'sound') shell?.sound(gridTrack);
      // the devices and the tools are on the full sound page
      else if (id === 'effects' || id === 'create') { pickTrack(gridTrack); soundTab.at = id; shell?.goPage('sound'); }
      else shell?.goPage(id);
    } else if (id === 'find') palette = true;
    else if (id === 'visuals') showVisuals();
    else if (id === 'notes') openNotes(gridTrack, project.current);
    else if (id === 'sound' || id === 'effects' || id === 'create') { openSound(id); }
    // the export menu opens by its own button
    else if (id === 'export') document.querySelector<HTMLButtonElement>(`button[aria-haspopup][aria-label="${tl('Export')}"]`)?.click();
    else { section = id === 'clips' ? 'create' : id === 'song' ? 'arrange' : id === 'pads' ? 'perform' : id; }
    window.scrollTo(0, 0);
  }
  /** `#/app/go/<screen>`: a link from the knowledge base on the site. */
  async function arrive() {
    const id = location.hash.slice(GO_HASH.length);
    history.replaceState(null, '', location.pathname + location.search + APP_HASH);
    welcome = null;
    if (isScreen(id)) await showScreen(id);
  }
  onMount(() => { help.show = (id) => void showScreen(id); return () => { help.show = undefined; }; });

  /** `#/app/new` asks for the guide, once: a reload or Back must not start another beat. */
  function toStart(): boolean {
    if (location.hash !== START_HASH) return false;
    history.replaceState(null, '', location.pathname + location.search + APP_HASH);
    return true;
  }

  let starting = false;
  async function toggle() {
    if (!engine.isPlaying) used('play', 'start');
    if (starting) return; // the sound is still being built: a second press must not start it twice
    if (engine.isPlaying) {
      engine.stop();
      playing = false;
    } else {
      starting = true;
      try { await engine.play(); } finally { starting = false; }
      playing = true;
      tellLatency();
    }
  }
  /** Once: headphones without a wire are late, and nothing here can change that. The browser knows only after a while of playing. */
  function tellLatency() {
    if (hintSeen('bluetooth')) return;
    setTimeout(() => {
      if (!engine.isPlaying || engine.outputLatency() < SLOW_OUTPUT || hintSeen('bluetooth')) return;
      dismissHint('bluetooth');
      notify(tl('Your sound arrives {n} ms late: that is the output, most likely Bluetooth. To play by hand, use a wire or the speakers.', { n: Math.round(engine.outputLatency() * 1000) }), 12000);
    }, 2500);
  }

  // the screens of the app, counted as they come up
  $effect(() => { if (!home) used('screen', visuals ? 'visuals' : section); });
  $effect(() => { if (sheet) used('screen', sheet); });
  $effect(() => { if (genFor !== null) used('generate', 'open'); });
  $effect(() => { if (devOpen) used('develop', 'open'); });
  $effect(() => { if (guide) used('guide', 'open'); });
  $effect(() => { if (help.open !== null) used('help', 'open'); });
  $effect(() => { if (rec) used('play', 'record'); });

  // --- the bar the song starts from, chosen on the timeline ---
  let songFrom = $state<number | null>(null);
  function setSongFrom(bar: number | null) {
    songFrom = engine.songFrom = bar;
    if (bar !== null && project.mode === 'arrangement') engine.jump();
  }
  async function playFrom(bar: number) {
    setSongFrom(bar);
    if (project.mode !== 'arrangement') store.setMode('arrangement');
    if (engine.isPlaying) engine.jump();
    else {
      await engine.play();
      playing = true;
    }
  }
  /** What the counter shows: the place in the song when the song plays, else the time since Play. */
  const counter = $derived(playing ? (pos.bar >= 0 ? pos.bar * 16 + pos.step : pos.g) : project.mode === 'arrangement' && songFrom !== null ? songFrom * 16 : -1);

  /** On a wide screen the clip, its editor and the sound are side by side, so they are always about one track. */
  /** the project as the instrument panels show it: with the sounds of the place you stand at, or of the open scene */
  const heardSounds = () => (mapView.here ? seenAt(project, mapView.here) : seenOpen(project));
  function pickTrack(t: number) {
    gridTrack = t;
    soundTrack = t;
  }

  function editClip(track: number, scene: number) {
    store.selectPattern(scene);
    gridTrack = track;
    soundTrack = track;
    view = melodic(track) ? 'roll' : 'grid';
  }

  /** The clip in the editor, opened if it was closed: under the screen that is on, or in Clips where there is no editor. */
  function openNotes(track: number, scene: number) {
    if (!isDocked(section)) section = 'create';
    if (isDocked(section)) setPanel(section, { dock: true });
    editClip(track, scene);
    feel.pane = 'editor';
  }

  /** what a track lacks in a scene, with the generator open: from the mix it is written there, else among the clips */
  function fillPart(track: number, scene: number) {
    if (section !== 'mix') section = 'create';
    openNotes(track, scene);
    genFor = track;
  }

  // --- "What next?": one suggestion at a time (src/next.ts) ---
  $effect.pre(() => { void libVersion; nextProject(library.current?.id ?? ''); });
  const step = $derived(next.on && !home && !guide ? nextStep(project, next.past) : null);
  // balanced from the mixer: no need to suggest it
  $effect(() => { if (mixing.done && mixing.done.stamp === store.undoStamp) untrack(() => { if (!next.past.includes('mix')) answerNext('mix'); }); });
  /** The button that opens and closes the bar. With nothing left to suggest it starts over. */
  function toggleNext() {
    if (step) { showNext(false); return; }
    showNext(true);
    if (!nextStep(project, next.past)) forgetNext();
  }
  function goSong() {
    if (desktop) { section = 'arrange'; visuals = false; } else shell?.showSong();
  }
  async function doNext(s: NextStep) {
    switch (s.id) {
      case 'beat': case 'bass': case 'chords': case 'melody': {
        if (!ensureRole(store, s.role)) { notify(tl('Up to {n} tracks.', { n: MAX_TRACKS })); return; }
        const t = roleTracks(store.get(), s.role)[0];
        visuals = false;
        if (desktop) fillPart(t, s.scene);
        else shell?.write(t, s.scene);
        return;
      }
      case 'song':
        if (!makeSong(store, newSeed(), tl)) return;
        setSongFrom(null);
        goSong();
        notifyUndo(tl('Song made: {n} bars', { n: arrBars(store.get().arr) }), store);
        return;
      case 'longer': goSong(); return;
      case 'break':
        if (!store.arrOneOff(s.bar, 'drums')) return;
        goSong();
        notifyUndo(tl('The drums are out in bar {n}', { n: s.bar + 1 }), store);
        return;
      case 'mix': {
        const id = library.current?.id;
        await autoMix(store);
        if (library.current?.id === id) answerNext('mix');
        return;
      }
      case 'share':
        answerNext('share');
        if (desktop) shareTheBeat();
        else shell?.goPage('share');
    }
  }

  async function saveUser(name: string, config?: VoiceConfig) {
    const t = heardSounds().tracks[soundTrack];
    const cfg = config ?? t.patch;
    await saveUserPreset({ id: newId(), kind: t.kind, name, preset: t.preset, params: { ...t.params }, arp: t.arp, ...(cfg ? { config: $state.snapshot(cfg) } : {}),
      ...(isSampled(t) && !config ? { sample: t.sample!, root: t.root, loop: t.loop } : {}) });
    userPresets = await listUserPresets();
  }

  async function saveTake(t: Take) {
    const preset = DEFAULT_PRESET[t.kind];
    await saveUserPreset({ id: newId(), kind: t.kind, name: t.name, preset, params: defaultParams(), arp: 'off', sample: t.id, root: t.root, loop: t.loop });
    userPresets = await listUserPresets();
  }

  async function deleteUser(id: string) {
    const gone = userPresets.find((u) => u.id === id);
    await deleteUserPreset(id);
    userPresets = await listUserPresets();
    if (gone) showToast({ message: tl('Preset “{name}” deleted', { name: gone.name }), undo: () => void saveUserPreset(gone).then(async () => (userPresets = await listUserPresets())) });
  }

  function pickPattern(i: number) {
    engine.launchScene(i);
    queued = engine.queuedPattern;
  }

  const desktop = $derived(isDesktop());
  // the rack has no place on a smaller screen: the window was narrowed, or the layout switched
  $effect(() => { if (!desktop && section === 'rack') section = 'create'; });

  // Song: play the arrangement instead of the clips (needs blocks on the timeline)
  function toggleSong() {
    if (project.mode === 'arrangement') { store.setMode('session'); return; }
    if (!project.arr.length) {
      // ▶ on an empty song: the filled rows of the grid become the song
      if (store.arrFromScenes(songScenes(project))) notifyUndo(tl('Song made from the rows'), store);
      else { notice = tl('Fill a row of the grid first, then play the rows as a song.'); return; }
    }
    store.setMode('arrangement');
    if (!engine.isPlaying) void engine.play('current').then(() => (playing = true));
  }
  // a phone, in either orientation (src/ui/layout.ts): turning it must not swap the whole interface
  const phone = $derived(layout.phone);
  // the simple interface's screen stack lives inside the shell: ask it to go home (an idea was just put into the project)
  let shell = $state<ReturnType<typeof SimpleShell> | undefined>();

  // --- the phone's first run: "What shall we start with?" (src/welcome.ts) ---
  const localStore = (): Storage | null => { try { return localStorage; } catch { return null; } };
  const welcomeEnv = (): WelcomeEnv => ({ storage: localStore(), phone, webdriver: navigator.webdriver });
  // 'wait' covers the app while the library looks for saved beats, so a newcomer never sees the default grid flash by
  let welcome = $state<'wait' | 'show' | null>(location.hash === START_HASH || madeThere() || welcomeLikely(welcomeEnv()) ? 'wait' : null);
  // the one-time hints on the grid are for people who came through the start screen
  let hints = $state(phoneHintsOn(localStore()));
  const launches = countLaunch(localStore());
  function answerWelcome() {
    welcome = null;
    // the start screen is the phone's: someone who brought a beat from the site to a computer is still offered the tour
    if (phone) {
      markWelcomeSeen(localStore());
      hints = true;
    }
    showProject(); // the answer is a project: no stop at the projects screen
  }
  /** whatever the answer, the first project is trimmed for the phone: Beat, Bass, Chords, Lead */
  const leanStart = () => store.replace(phoneProject(store.get()));
  /** with its neighbours around the first beat: the map opens with somewhere to walk */
  const walkable = (p: Project) => withNeighbours(p, Date.now() % 1e6, neighbourNames());
  async function welcomeStyle(g: Genre) {
    // audio unlocks inside the tap itself (browsers allow it nowhere else): start it before anything is awaited
    const ready = engine.ensureBuilt().catch(() => {});
    const first = library.current;
    genFromStyle(g);
    try {
      await library.create(tl(g.label), walkable(phoneProject(starterProject(g))));
      // the empty default that was just made for this browser is not a project anyone chose to keep
      if (first && library.current && first.id !== library.current.id) await library.remove(first.id);
    } catch {
      notify(tl('Could not start that style. Try another one.'), 4000);
      return;
    }
    await ready;
    answerWelcome();
    await toggle();
  }
  function welcomeIdeas() {
    leanStart();
    answerWelcome();
    void tick().then(() => shell?.goPage('ideas'));
  }
  function welcomeGuide() {
    leanStart();
    welcome = null;
    markWelcomeSeen(localStore());
    hints = true;
    openGuide(true);
    guideReplaces = library.current?.id ?? null;
  }
  function welcomeSimple() {
    store.replace(walkable(phoneProject(store.get())));
    answerWelcome();
  }
  function welcomeTour() {
    store.replace(walkable(phoneProject(store.get())));
    answerWelcome();
    // the tour says what the hint on the grid says
    dismissHint(PHONE_HINTS.grid.id);
    startTour('full');
  }
  const playingPattern = $derived(playing ? pos.pattern : -1);
</script>

<svelte:window onhashchange={() => { if (!libraryReady) return; if (toStart()) openGuide(true); else if (madeThere()) void openFirstBeat(); else if (location.hash.startsWith(GO_HASH)) void arrive(); }} onkeydowncapture={onKey} onkeyupcapture={onKeyUp} onblur={() => { performer.upAll(); held.clear(); }} />

{#snippet clipsPane()}
    <SessionView {project} {store} {engine} {pos} {playing} onEdit={openNotes} onSelect={editClip} selTrack={gridTrack} />
{/snippet}

{#snippet arrangePane()}
    <div class="arr" data-tour="arr-switch"><ArrangementView {project} {store} {engine} {pos} {playing} {songFrom} onSongFrom={setSongFrom} onPlayFrom={(b) => void playFrom(b)}
      {recArr} onRecArr={() => void toggleRecArr()} onLoop={toggleLoop} selTrack={gridTrack} onTrack={(t) => { if (desktop) pickTrack(t); }}
      editing={desktop && panels.arrange.dock} onBlock={desktop ? editClip : undefined} onOpen={desktop ? openNotes : undefined} /></div>
{/snippet}

{#snippet stepsPane()}
    <ClipEditor {project} {store} {engine} {pos} {playing} bind:track={gridTrack} bind:view {melodic} {activeSlice} bind:developing={devOpen}
      written={written(gridTrack)} onPick={pickTrack} onEditStep={(t, s) => (editing = { track: t, step: s })} onDevelop={develop} onGenerate={(t) => (genFor = t)} />
{/snippet}

{#snippet mapPane(doors: MapDoors = {})}
    <MapPage {...doors} {project} {store} {engine} {pos} {playing} onPlay={() => void toggle()} onStop={() => { if (engine.isPlaying) void toggle(); }} onPlayFrom={(b) => void playFrom(b)} compact={!desktop} />
{/snippet}

<!-- on the map the panel shows the knobs of the place you stand at; between places they rest -->
{#snippet soundPane()}
    {#if desktop && section === 'map'}
      <PlaceSound {project} {store} here={mapView.here} track={soundTrack} onTrack={pickTrack} />
      {@const rests = !mapView.here || mapView.here[soundTrack] === null}
      <div class="of-place" class:rests inert={rests}>{@render soundPage(heardSounds())}</div>
    {:else}
      {@render soundPage(heardSounds())}
    {/if}
{/snippet}

{#snippet soundPage(shown: Project)}
    <SoundPage
      project={shown}
      {store}
      {engine}
      selected={soundTrack}
      onSelect={(i) => (desktop ? pickTrack(i) : (soundTrack = i))}
      {activeSlice}
      {sampleVersion}
      onSlice={(n) => (activeSlice = n)}
      onLoaded={() => sampleVersion++}
      {userPresets}
      {playing}
      sounding={playing && (pos.tracks[soundTrack]?.clip ?? -1) >= 0}
      onSaveUser={saveUser}
      onSaveTake={saveTake}
      onDeleteUser={deleteUser}
      onDevelop={develop}
    />
{/snippet}

{#snippet ideasPane()}
    <IdeasPage {project} {store} {engine} {library} {pos} {playing} onToggle={toggle} onLoaded={() => sampleVersion++}
      onMuse={() => {
        if (desktop) { section = 'muse'; visuals = false; } else shell?.goPage('muse');
        void tick().then(() => window.scrollTo(0, 0));
      }}
      onSong={() => {
        if (desktop) { section = 'arrange'; visuals = false; } else shell?.showSong();
        window.scrollTo(0, 0);
        void playFrom(0);
      }}
      onShowClips={(message) => {
        // the simple interface goes back to its clip grid, and says what happened since the Ideas page is left behind
        if (desktop) { section = 'create'; visuals = false; }
        else { shell?.showPlace('clips'); if (message) notify(message, 6000); }
        window.scrollTo(0, 0);
      }} />
{/snippet}

{#snippet musePane()}
    <MusePage {project} {store} {engine} onShowClips={() => {
      if (!desktop) shell?.showPlace('clips');
      else { section = 'create'; visuals = false; }
      window.scrollTo(0, 0);
    }} />
{/snippet}

{#snippet rackPane()}
    <RackPage project={seenOpen(project)} {store} {engine} {pos} {playing} {queued} onHits={rackHits} onToggle={() => void toggle()} onPlayFrom={(b) => void playFrom(b)} onMix={() => (section = 'mix')}
      onEdit={openNotes}
      onAdd={(t) => {
        pickTrack(t);
        if (GEN_KINDS.includes(project.tracks[t].kind)) { genFor = t; return; }
        store.createClip(t, project.current);
        openNotes(t, project.current);
      }} />
{/snippet}

{#snippet mixerPane()}
    <MixerPage {project} {store} {engine} {playing} selTrack={gridTrack} onTrack={desktop ? pickTrack : undefined} onFill={desktop ? fillPart : undefined} />
{/snippet}

{#snippet performPane()}
    {#if visuals}
      <button class="back" onclick={() => (visuals = false)}><Icon name="arrow-left" /> {tl('Back to Pads')}</button>
      {@render visualsScreen(true)}
    {:else}
      <LivePage {project} {store} {engine} {playingPattern} {queued} onPick={pickPattern} pos={pos.pos}
        {performer} {rec} onRec={() => void toggleRec()} {canCapture} onCapture={capture} {playTarget} onPlayTarget={pickPlayTarget} {playOctave} onPlayOctave={(o) => (playOctave = o)}
        {quant} onQuant={(v) => { quant = v; performer.quantize(v); }} />
    {/if}
{/snippet}

{#snippet visualsScreen(secondScreen: boolean)}
    <Visuals {engine} {store} stage={visualStage} {link} linkState={linkVersion} {project} {pos} {playing} {secondScreen}
      onPlayFrom={(b) => void playFrom(b)} onToggle={() => void toggle()} onListening={(on) => (listening = on)} />
{/snippet}

<!-- the phone opens the visuals as a screen of its own, from the pads -->
{#snippet visualsPane()}
    {@render visualsScreen(false)}
{/snippet}

{#snippet topBar()}
  <TopBar
    {projectName}
    {playing}
    g={counter}
    bpm={project.bpm}
    swing={project.swing}
    musicKey={project.key}
    {loopOn}
    {metro}
    noteKeys={feel.notes}
    onNoteKeys={desktop ? toggleNoteKeys : undefined}
    onKeys={desktop ? () => (sheet = 'keys') : undefined}
    onFind={desktop ? () => (palette = true) : undefined}
    {canUndo}
    {canRedo}
    recNotes={rec}
    {count}
    {recSet}
    {recElapsed}
    {busy}
    {renderHint}
    {stemsHint}
    onProject={() => (sheet = 'project')}
    onToggle={toggle}
    onLoop={toggleLoop}
    onMetro={toggleMetro}
    onBpm={(b) => store.setBpm(b)}
    onSwing={(v) => store.setSwing(v)}
    onKey={(k) => store.setKey(k)}
    onRecNotes={() => void toggleRec()}
    {canCapture}
    onCapture={capture}
    onRecSet={() => void toggleSet()}
    onShareLink={() => shareTheBeat()} onSendFile={hasAudio ? () => void sendFile() : undefined}
    onRender={() => void renderSong()}
    onStems={() => void renderStemsZip()}
    onRelease={() => (sheet = 'release')}
    onLive={() => void exportToLive()}
    onDaw={(d) => void exportToDaw(d)}
    {visuals}
    onVisuals={showVisuals}
    onEndSketch={() => endSketch(store, false)}
    onUndo={() => store.undo()}
    onRedo={() => store.redo()}
    onHold={() => hearBefore(store, engine)}
    onLetGo={() => hearNow(engine)}
    onHistory={() => (sheet = 'history')}
    onSettings={() => (sheet = 'settings')}
    nextOpen={!!step}
    onNext={toggleNext}
  />
  {#if section === 'create' || section === 'arrange' || section === 'mix'}
    <!-- one line at a time: the mouse and keys are asked about once, then the suggestions have the place -->
    {#if desktop && !feel.chosen && !touring}
      <div class="offer" role="region" aria-label={tl('Mouse and keys')}>
        <span>{tl('Used to Ableton Live? Groove can take its mouse and keys.')}</span>
        <button onclick={() => { setFeel('live'); sheet = 'keys'; }}>{tl('As in Ableton Live')}</button>
        <button onclick={() => setFeel('groove')}>{tl('No, thanks')}</button>
      </div>
    {:else}{@render nextBar()}{/if}
  {/if}
{/snippet}

{#snippet nextBar()}
  {#if step}
    <NextBar {step} live={desktop} busy={busy || recSet} onDo={(s) => void doNext(s)} onLive={() => { answerNext('share'); void exportToLive(); }} onSkip={answerNext} onClose={() => showNext(false)} />
  {/if}
{/snippet}

{#snippet createPane()}
  {@render clipsPane()}
{/snippet}

{#if guide}
  <Guide {project} {store} {engine} {pos} {playing} fresh={guide.fresh} {projectName} {busy}
    onStart={guideStart} onRename={(n) => { if (library.current) void library.rename(library.current.id, n); }} onToggle={() => void toggle()}
    onPlayFrom={(b) => void playFrom(b)} onWav={() => void renderSong()} onLink={() => shareTheBeat()} onExit={guideExit} />
{:else if home}
  <ProjectsHome {library} version={libVersion} onOpen={showProject} onGuide={() => openGuide(true)} onSettings={() => (sheet = 'settings')} onAccount={() => (sheet = 'account')} />
{:else if desktop}
  <DesktopShell view={section} {project} track={gridTrack} onView={(v) => { section = v; visuals = false; }} {topBar} {ideasPane} {musePane} {createPane} {mapPane} {stepsPane} {soundPane} {rackPane} {arrangePane} {mixerPane} {performPane} />
{:else}
  <!-- phones and tablets: the same screens, two of them side by side where there is room -->
  <div class="shell">
    <SimpleShell
      bind:this={shell}
      split={layout.split}
      {project}
      {store}
      {engine}
      {performer}
      {pos}
      {playing}
      {projectName}
      {canUndo}
      {canRedo}
      {userPresets}
      {metro}
      {hints}
      install={{ launches, installed, canInstall, ios: isIos() }}
      onInstall={() => void install()}
      recNotes={rec}
    {count}
      {recSet}
      {busy}
      {renderHint}
      {stemsHint}
      rendered={rendered ? { name: rendered.name, size: rendered.blob.size } : null}
      {songFrom}
      onSongFrom={setSongFrom}
      onPlayFrom={(b) => void playFrom(b)}
      onToggle={toggle}
      onProjects={() => (sheet = 'project')}
      onHome={showProjects}
      onSettings={() => (sheet = 'settings')}
      onHold={() => hearBefore(store, engine)}
      onLetGo={() => hearNow(engine)}
      onHistory={() => (sheet = 'history')}
      onMetro={toggleMetro}
      onRecNotes={() => void toggleRec()}
    {canCapture}
    onCapture={capture}
      onRecSet={() => void toggleSet()}
      onRender={() => void makeAudio()}
      onStems={() => void renderStemsZip()}
      onRelease={() => (sheet = 'release')}
      onLive={() => void exportToLive()}
      onDaw={(d) => void exportToDaw(d)}
      onShareLink={() => shareTheBeat()} onSendFile={hasAudio ? () => void sendFile() : undefined}
      onShareAudio={() => void shareAudio()}
      onSaveAudio={saveAudio}
      onSong={toggleSong}
      onStep={(track, step) => (editing = { track, step })}
      onSoundTrack={(t) => (soundTrack = t)}
      {playTarget}
      onPlayTarget={pickPlayTarget}
      {playOctave}
      onPlayOctave={(o) => (playOctave = o)}
      {quant}
      onQuant={(v) => { quant = v; performer.quantize(v); }}
      ideas={ideasPane}
      muse={musePane}
      map={mapPane}
      mixer={mixerPane}
      arrange={arrangePane}
      sound={soundPane}
      visuals={visualsPane}
      next={step ? nextBar : undefined}
      onNext={() => { if (!step) toggleNext(); }}
    />
  </div>
{/if}

{#if editing}
  {@const ed = editing}
  <StepEditor
    track={project.tracks[ed.track]}
    musicKey={project.key}
    stepIndex={ed.step}
    step={project.patterns[project.current].steps[ed.track][ed.step]}
    onPatch={(patch) => store.setStep(ed.track, ed.step, patch)}
    onNotes={(notes) => store.setStepNotes(ed.track, ed.step, notes)}
    onLock={(key, value) => store.setLock(ed.track, ed.step, key, value)}
    onClear={() => { store.resetStep(ed.track, ed.step); notifyUndo(tl('Step cleared'), store); }}
    onPreview={(notes) => void engine.audition(ed.track, notes)}
    onClose={() => (editing = null)}
  />
{/if}

{#if remixing}
  <div class="update" role="status"><Sign name="record" /><span>{tl('Opening the beat…')}</span></div>
{:else if remixFailed}
  <div class="update" role="alert">
    <span>{remixFailed === 'gone' ? tl('This beat is not here') : tl('The beat did not load')}</span>
    {#if remixFailed === 'offline'}<button onclick={() => void openRemix()}>{tl('Try again')}</button>{/if}
    <button onclick={() => { remixFailed = ''; if (madeThere()) history.replaceState(null, '', location.pathname + location.search + APP_HASH); }}>{tl('Cancel')}</button>
  </div>
{/if}
{#if sharedError}
  <div class="update" role="alert">
    <span>{tl('This beat link is broken or incomplete.')}</span>
    <button onclick={() => (sharedError = false)}>{tl('OK')}</button>
  </div>
{/if}

{#if updateReady && !playing}
  <div class="update" role="status">
    <span>{tl('A new version is available')}</span>
    <button onclick={applyUpdate}>{tl('Update')}</button>
  </div>
{/if}

{#if palette}
  <CommandPalette onClose={() => (palette = false)}
    list={(titles) => commandsOf(project, gridTrack, { playing, loop: loopOn, metro, rec, notes: feel.notes, light: theme.now === 'light', canUndo, canRedo, live: feel.live, busy }, userPresets, titles, doors)} />
{/if}
<ContextMenu />

{#if sheet === 'project'}
  <ProjectSheet onShare={() => shareTheBeat()} {library} {libVersion} store={desktop ? store : undefined} onNew={() => openGuide(true)} onGuide={() => openGuide(false)} onAll={showProjects} onClose={() => (sheet = null)} />
{:else if sheet === 'settings'}
  <SettingsSheet {project} {engine} {midi} {midiVersion} {link} {linkVersion} {liveOut} onTour={() => { if (home) showProject(); startTour('full'); }} onKeys={() => (sheet = 'keys')} onClose={() => (sheet = null)} />
{:else if sheet === 'keys'}
  <KeysSheet onClose={() => (sheet = null)} />
{:else if sheet === 'history'}
  <HistorySheet {project} {store} {engine} {library} {playing} onToggle={toggle} onClose={() => (sheet = null)} />
{:else if sheet === 'release'}
  <ReleaseSheet {project} name={fileBase()} onBusy={(b) => (busy = b)} onClose={() => (sheet = null)} />
{:else if sheet === 'publish'}
  <PublishSheet id={library.current?.id ?? null} name={projectName} {project} onSent={() => void keepSent()} onPlainLink={() => { sheet = null; void shareBeatLink(); }} onClose={() => (sheet = null)} />
{:else if sheet === 'account'}
  <Sheet title={tl('Account')} onClose={() => (sheet = null)}><AccountPanel /></Sheet>
{/if}

{#if notice || failure}
  <div class="update" role={failure ? 'alert' : 'status'}>
    {#if busy && !failure && sheet !== 'release'}<Sign name="tape" at={part} />{/if}
    <span class:err={!!failure}>{failure || notice}</span>
    <button onclick={() => { notice = ''; failure = ''; }}>{tl('OK')}</button>
  </div>
{/if}

{#if genFor !== null}
  <GenerateSheet {project} {store} {engine} track={genFor} onTrack={(t) => { gridTrack = t; soundTrack = t; }} onDevelop={develop} onGuide={() => openGuide(false)} onClose={() => (genFor = null)} />
{/if}

<!-- the knowledge base is a file of its own: it loads when it is first opened, and comes up over whatever sheet is open -->
{#if help.open !== null}
  {#await import('./help/HelpSheet.svelte') then m}<m.default />{:catch}<div class="update" role="alert"><span>{tl('The articles did not load. Check the connection.')}</span><button onclick={() => (help.open = null)}>{tl('OK')}</button></div>{/await}
{/if}

<ShrunkNote />
<div class="compare" role="status">{#if comparing.without !== null}<span><Icon name="history" size={18} /> {tl('Without the last change: {what}', { what: comparing.without })}</span>{/if}</div>
<Toast />

{#if welcome === 'wait'}
  <div class="veil" aria-hidden="true"></div>
{:else if welcome === 'show'}
  <Welcome onStyle={welcomeStyle} onIdeas={welcomeIdeas} onGuide={welcomeGuide} onTour={welcomeTour} onSkip={welcomeSimple} />
{/if}

{#if touring}
  <Tour steps={tourList} {deeds} busy={palette || menu.open !== null || editing !== null} onShow={showTourStep} onClose={endTour} />
{/if}

<style>
  .of-place { display: flex; flex-direction: column; gap: 6px; }
  .of-place.rests { opacity: .45; }
  .compare { position: fixed; left: 0; right: 0; top: calc(12px + env(safe-area-inset-top)); z-index: 61; display: flex; justify-content: center; padding: 0 8px; pointer-events: none; }
  .compare span { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 999px; background: var(--on); color: var(--on-text); font-weight: 600; box-shadow: 0 6px 24px #0008; }
  .update { position: fixed; left: 8px; right: 8px; bottom: calc(68px + env(safe-area-inset-bottom)); max-width: 480px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 6px 6px 14px; background: var(--surface-1); border-radius: var(--r-panel); font-size: var(--fs-body); z-index: 20; }
  /* on a narrow phone the message wraps, never the buttons: squeezed, their words ran over the edge */
  .update span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .update button { flex: none; }
  .offer { display: flex; align-items: center; gap: 4px; padding: 4px 4px 4px 12px; border-radius: var(--r-panel); background: var(--surface-2); --key: var(--surface-3); font-size: var(--fs-label); }
  .offer span { flex: 1; min-width: 0; }
  .veil { position: fixed; inset: 0; z-index: 40; background: var(--surface-0); }
  .back { align-self: flex-start; }
  .shell { min-height: 100dvh; }
  /* above the bar of the simple interface, and of the guide */
  @media (min-width: 600px) { .update { bottom: 12px; } }
  .shell ~ .update, :global(.guide) ~ .update { bottom: calc(84px + env(safe-area-inset-bottom)); }
  /* sideways the phone's bar is a column at the side, so nothing sits along the bottom edge */
  @media (orientation: landscape) and (max-height: 500px) {
    .shell ~ .update { bottom: calc(12px + env(safe-area-inset-bottom)); right: calc(92px + env(safe-area-inset-right)); }
  }
</style>
