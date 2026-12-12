<script lang="ts">
  import { tl } from '../i18n.svelte';
  import { onMount } from 'svelte';
  import { Engine, NO_POSITION, type PlayPosition } from '../engine/engine';
  import { Store } from '../store/store';
  import { newId } from '../engine/samples';
  import { deleteUserPreset, listUserPresets, saveUserPreset } from '../store/persist';
  import { Library } from '../store/library';
  import { decodeShare, SHARE_PREFIX } from '../projects';
  import type { Project } from '../model';
  import type { UserPreset } from '../presets';
  import LivePage from './LivePage.svelte';
  import MixerPage from './MixerPage.svelte';
  import MorePage from './MorePage.svelte';
  import PatternPads from './PatternPads.svelte';
  import AutomationLane from './AutomationLane.svelte';
  import PianoRoll from './PianoRoll.svelte';
  import SessionView from './SessionView.svelte';
  import ArrangementView from './ArrangementView.svelte';
  import SoundPage from './SoundPage.svelte';
  import StepEditor from './StepEditor.svelte';
  import StepGrid from './StepGrid.svelte';
  import Tabs, { type TabId } from './Tabs.svelte';
  import Transport from './Transport.svelte';
  import Visualizer from './Visualizer.svelte';
  import type { VoiceConfig } from '../presets';
  import { applyUpdate, keepAwake, onPwa } from '../pwa/pwa';
  import Tour from './Tour.svelte';
  import Visuals from './Visuals.svelte';
  import { SignalTracker } from '../visual/signal';
  import DesktopShell from './desktop/DesktopShell.svelte';
  import { isDesktop } from './layout.svelte';
  import { markTourSeen, shouldAutoStart, type TourStep } from '../tour';
  import { Performer } from '../live/perform';
  import { keyAction, noteTarget, notesFor, parseMidi, routeMidi } from '../live/input';

  const store = new Store();
  const engine = new Engine(store);
  const performer = new Performer(engine, store);
  const tracker = new SignalTracker();
  engine.onHit = (t, v) => tracker.hit(t, v, store.get().tracks[t]?.kind === 'kick');
  store.paramHook = (t, p, v) => performer.move(t, p, v);
  const library = new Library(store);
  let libVersion = $state(0);
  library.onChange = () => libVersion++;
  library.beforeSwitch = () => { if (engine.isPlaying) engine.stop(); playing = false; editing = null; };
  library.onSamples = () => sampleVersion++;
  // a beat link (#beat=…) offers to open the beat as a new project
  let shared = $state<Project | null>(null);
  let sharedError = $state(false);
  async function readSharedLink() {
    if (!location.hash.startsWith(SHARE_PREFIX)) return;
    const p = await decodeShare(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (p) shared = p;
    else sharedError = true;
  }
  async function openShared() {
    const p = shared;
    shared = null;
    if (p) await library.create(tl('Shared beat'), p);
  }

  let project = $state(store.get());
  let playing = $state(false);
  let pos = $state<PlayPosition>(NO_POSITION);
  let queued = $state<number | null>(null);
  let canUndo = $state(false);
  let canRedo = $state(false);
  let tab = $state<TabId>('session');
  let sessionView = $state<'clips' | 'arr'>('clips');
  let gridTrack = $state(0);
  let view = $state<'grid' | 'roll'>('grid');
  const melodic = (t: number) => ['bass', 'lead', 'chord', 'bell'].includes(project.tracks[t]?.kind);
  const rollOn = $derived(view === 'roll' && melodic(gridTrack));
  let soundTrack = $state(0);
  let activeSlice = $state(0);
  let sampleVersion = $state(0);
  let userPresets = $state<UserPreset[]>([]);
  let editing = $state<{ track: number; step: number } | null>(null);
  let updateReady = $state(false);
  // welcome tour: offered once, replayable from More; it opens tabs as it goes and puts the view back
  let touring = $state(false);
  let tourFrom = { tab: 'session' as TabId, view: 'clips' as 'clips' | 'arr' };
  function startTour() {
    tourFrom = { tab, view: sessionView };
    touring = true;
  }
  function showTourStep(s: TourStep) {
    tab = s.tab;
    if (s.view) sessionView = s.view;
  }
  function endTour() {
    touring = false;
    try { markTourSeen(localStorage); } catch { /* storage blocked */ }
    tab = tourFrom.tab;
    sessionView = tourFrom.view;
    window.scrollTo(0, 0);
  }
  onMount(() => {
    let storage: Storage | null = null;
    try { storage = localStorage; } catch { /* storage blocked */ }
    if (!shouldAutoStart({ storage, webdriver: navigator.webdriver })) return;
    const t = setTimeout(() => { if (!updateReady) startTour(); }, 800);
    return () => clearTimeout(t);
  });
  let rec = $state(false);
  let keepTiming = $state(false);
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
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))) return;
    if (editing || touring) return; // the step editor and the tour have their own keys
    const a = keyAction(e);
    if (!a) return;
    if (e.repeat && a.type !== 'undo' && a.type !== 'redo') { e.preventDefault(); return; }
    e.preventDefault();
    switch (a.type) {
      case 'play': void toggle(); break;
      case 'undo': store.undo(); break;
      case 'redo': store.redo(); break;
      case 'rec': setRec(!rec); break;
      case 'octave': playOctave = Math.min(7, Math.max(0, playOctave + a.delta)); break;
      case 'pad': if (project.tracks[a.track]) performer.hit(a.track); break;
      case 'note': {
        const track = noteTarget(project, playTarget);
        const t = project.tracks[track];
        const notes = t.kind === 'sampler' ? [a.semitone % Math.max(1, t.slices)] : notesFor(project, track, (playOctave + 1) * 12 + a.semitone);
        performer.hit(track, notes);
        break;
      }
    }
  }

  // --- Web MIDI (Chrome, Edge, Android; not iOS) ---
  const midiSupported = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  let midiState = $state<'off' | 'on' | 'denied'>('off');
  let midiInputs = $state<string[]>([]);
  async function connectMidi() {
    try {
      const access = await (navigator as Navigator & { requestMIDIAccess(): Promise<MIDIAccess> }).requestMIDIAccess();
      const attach = () => {
        const list = [...access.inputs.values()];
        midiInputs = list.map((i) => i.name ?? 'MIDI');
        for (const input of list) {
          input.onmidimessage = (ev) => {
            if (!ev.data) return;
            const msg = parseMidi(ev.data);
            if (!msg) return;
            const r = routeMidi(store.get(), playTarget, msg);
            if (r) performer.hit(r.track, r.notes, Math.max(0.05, msg.vel));
          };
        }
      };
      attach();
      access.onstatechange = attach;
      midiState = 'on';
    } catch {
      midiState = 'denied';
    }
  }

  function setRec(on: boolean) {
    rec = on;
    performer.setRec(on);
  }
  onPwa((s) => (updateReady = s.update));

  store.subscribe((p) => {
    project = p;
    canUndo = store.canUndo;
    canRedo = store.canRedo;
  });
  engine.onPosition = (p) => {
    pos = p;
    queued = engine.queuedPattern;
    // a clip launched while stopped starts the transport from inside the engine
    playing = engine.isPlaying;
  };
  $effect(() => keepAwake(playing));

  onMount(() => {
    void listUserPresets().then((l) => (userPresets = l));
    void library.start().then(readSharedLink);
    return () => library.stop();
  });

  async function toggle() {
    if (engine.isPlaying) {
      engine.stop();
      playing = false;
    } else {
      await engine.play();
      playing = true;
    }
  }

  function editClip(track: number, scene: number) {
    store.selectPattern(scene);
    gridTrack = track;
    soundTrack = track;
    view = melodic(track) ? 'roll' : 'grid';
    if (!desktop) tab = 'steps';
  }

  async function saveUser(name: string, config?: VoiceConfig) {
    const t = project.tracks[soundTrack];
    const cfg = config ?? t.patch;
    await saveUserPreset({ id: newId(), kind: t.kind, name, preset: t.preset, params: { ...t.params }, arp: t.arp, ...(cfg ? { config: $state.snapshot(cfg) } : {}) });
    userPresets = await listUserPresets();
  }

  async function deleteUser(id: string) {
    await deleteUserPreset(id);
    userPresets = await listUserPresets();
  }

  function pickPattern(i: number) {
    engine.launchScene(i);
    queued = engine.queuedPattern;
  }

  const desktop = $derived(isDesktop());
  const playingPattern = $derived(playing ? pos.pattern : -1);
</script>

<svelte:window onkeydown={onKey} />

{#snippet sessionPane()}
    <div class="seg2" role="group" aria-label={tl('Session or Arrangement')} data-tour="arr-switch">
      <button class:sel={sessionView === 'clips'} aria-pressed={sessionView === 'clips'} onclick={() => (sessionView = 'clips')}>{tl('Clips')}</button>
      <button class:sel={sessionView === 'arr'} aria-pressed={sessionView === 'arr'} onclick={() => (sessionView = 'arr')}>{tl('Arrangement')}</button>
    </div>
    {#if sessionView === 'arr'}
      <ArrangementView {project} {store} {engine} {pos} {playing} />
    {:else}
      <SessionView {project} {store} {engine} {pos} {playing} onEdit={editClip} onSelect={desktop ? editClip : undefined} selTrack={gridTrack} />
    {/if}
{/snippet}

{#snippet stepsPane()}
    {#if !rollOn && !desktop}
    <Visualizer bins={() => engine.bins()} height={56} />
    <PatternPads
      patterns={project.patterns}
      current={project.current}
      {playingPattern}
      {queued}
      onPick={pickPattern}
      onCopy={() => store.copyPattern()}
      onPaste={() => store.pastePattern()}
      onClear={() => store.clearPattern()}
    />
    {/if}
    {#if rollOn}
      <PianoRoll
        {project}
        {store}
        {engine}
        track={gridTrack}
        pos={playing && pos.tracks[gridTrack]?.clip === project.current ? pos.tracks[gridTrack].pos : -1}
        onSel={(t) => { gridTrack = t; if (!melodic(t)) view = 'grid'; }}
        onGrid={() => (view = 'grid')}
      />
    {:else}
    <StepGrid
      tracks={project.tracks}
      steps={project.patterns[project.current].steps}
      length={project.patterns[project.current].length}
      trackLen={project.patterns[project.current].trackLen}
      pos={project.tracks.map((_, t) => (playing && pos.tracks[t]?.clip === project.current ? pos.tracks[t].pos : -1))}
      sel={gridTrack}
      onSel={(t) => (gridTrack = t)}
      onLength={(n) => store.setLength(n)}
      onTrackLen={(t, n) => store.setTrackLen(t, n)}
      onToggle={(t, s) => store.toggleStep(t, s, activeSlice)}
      onEdit={(t, s) => (editing = { track: t, step: s })}
      onMute={(t) => store.toggleMute(t)}
      onSolo={(t) => store.toggleSolo(t)}
      onRoll={(t) => { if (melodic(t)) { gridTrack = t; view = 'roll'; } }}
    />
    {/if}
    <AutomationLane
      {project}
      {store}
      track={gridTrack}
      pos={playing && pos.tracks[gridTrack]?.clip === project.current ? pos.tracks[gridTrack].pos : -1}
    />
{/snippet}

{#snippet soundPane()}
    <SoundPage
      {project}
      {store}
      {engine}
      selected={soundTrack}
      onSelect={(i) => (soundTrack = i)}
      {activeSlice}
      {sampleVersion}
      onSlice={(n) => (activeSlice = n)}
      onLoaded={() => sampleVersion++}
      {userPresets}
      {playing}
      onSaveUser={saveUser}
      onDeleteUser={deleteUser}
    />
{/snippet}

{#snippet mixerPane()}
    <MixerPage {project} {store} {engine} />
{/snippet}

{#snippet livePane()}
    <LivePage {project} {store} {engine} {playingPattern} {queued} onPick={pickPattern} pos={pos.pos}
      {performer} {rec} {playTarget} onPlayTarget={pickPlayTarget} {playOctave} onPlayOctave={(o) => (playOctave = o)}
      {keepTiming} onKeepTiming={(on) => { keepTiming = on; performer.keepTiming = on; }} />
{/snippet}

{#snippet visualsPane()}
    <Visuals {engine} {tracker} bpm={project.bpm} {playing} />
{/snippet}

{#snippet morePane()}
    <MorePage {project} {engine} {library} {libVersion} {midiSupported} {midiState} {midiInputs} onConnectMidi={connectMidi} onTour={startTour} onVisuals={() => (tab = 'visuals')} />
{/snippet}

{#if desktop}
  <DesktopShell
    {tab}
    {playing}
    bpm={project.bpm}
    {canUndo}
    {canRedo}
    onToggle={toggle}
    onBpm={(b) => store.setBpm(b)}
    onUndo={() => store.undo()}
    onRedo={() => store.redo()}
    {rec}
    onRec={() => setRec(!rec)}
    onTab={(t) => (tab = t)}
    {sessionPane}
    {stepsPane}
    {soundPane}
    {mixerPane}
    {livePane}
    {visualsPane}
    {morePane}
  />
{:else}
<main>
  <Transport
    {playing}
    bpm={project.bpm}
    {canUndo}
    {canRedo}
    onToggle={toggle}
    onBpm={(b) => store.setBpm(b)}
    onUndo={() => store.undo()}
    onRedo={() => store.redo()}
    {rec}
    onRec={() => setRec(!rec)}
  />

  {#if tab === 'session'}
    {@render sessionPane()}
  {:else if tab === 'steps'}
    {@render stepsPane()}
  {:else if tab === 'sound'}
    {@render soundPane()}
  {:else if tab === 'mixer'}
    {@render mixerPane()}
  {:else if tab === 'live'}
    {@render livePane()}
  {:else if tab === 'visuals'}
    {@render visualsPane()}
  {:else}
    {@render morePane()}
  {/if}
</main>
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
    onClear={() => store.resetStep(ed.track, ed.step)}
    onPreview={(notes) => void engine.audition(ed.track, notes)}
    onClose={() => (editing = null)}
  />
{/if}

{#if shared}
  <div class="update" role="dialog" aria-label={tl('Shared beat')}>
    <span>{tl('Someone shared a beat with you. Open it as a new project?')}</span>
    <button onclick={openShared}>{tl('Open')}</button>
    <button onclick={() => (shared = null)}>{tl('Cancel')}</button>
  </div>
{:else if sharedError}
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

{#if !desktop}<Tabs {tab} onTab={(t) => (tab = t)} />{/if}

{#if touring}
  <Tour onShow={showTourStep} onClose={endTour} />
{/if}

<style>
  .update {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(68px + env(safe-area-inset-bottom));
    max-width: 480px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 6px 6px 14px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--r-panel);
    font-size: 14px;
    z-index: 20;
  }
  .seg2 { display: flex; gap: 2px; }
  .seg2 button { flex: 1; min-height: 44px; font-size: 14px; }
  .seg2 .sel { background: var(--hit); color: var(--on-hit); border-color: var(--hit); }
  main {
    max-width: 960px;
    margin: 0 auto;
    padding: 4px 4px calc(64px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
