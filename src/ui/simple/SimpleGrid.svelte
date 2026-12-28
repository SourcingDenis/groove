<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { queuedSceneOf, STOP } from '../../engine/sequencer';
  import type { Project } from '../../model';
  import { clipLen, clipTap, hasClip, isDrum, nextFree, thumb, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import { trackColor } from '../color';
  import ClipGrid from '../surface/ClipGrid.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';

  /** The project's clips on the shared grid: what stands in a cell, and what a tap on it does. */
  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    cols: Column[];
    /** the clip whose actions are on screen */
    chosen: { col: string; scene: number } | null;
    /** ring it even when it is empty: the editor beside the grid shows that slot */
    ringEmpty?: boolean;
    onChoose: (c: Column, scene: number) => void;
    /** open an empty slot in the editor */
    onOpen: (c: Column, scene: number) => void;
    onMenu: (c: Column, scene: number) => void;
    onSound: (c: Column) => void;
    onAdd?: () => void;
    /** where the grid was scrolled to, kept while it is away */
    at: { x: number; y: number };
    /** px that the strip of actions covers at the bottom */
    foot: number;
  }
  let { project, store, engine, pos, playing, cols, chosen, ringEmpty = false, onChoose, onOpen, onMenu, onSound, onAdd, at, foot }: Props = $props();

  // rows grow with the song: at least 8, two past the last used scene
  const lastUsed = $derived(project.patterns.reduce((m, pt, i) => (cols.some((c) => c.tracks.some((t) => pt.has[t])) ? i : m), -1));
  const rows = $derived(Math.min(project.patterns.length, Math.max(8, lastUsed + 2)));
  const free = $derived(cols.map((c) => nextFree(project, c)));

  const plays = (c: Column, s: number) => playing && c.tracks.some((t) => pos.tracks[t]?.clip === s);
  const waits = (c: Column, s: number) => playing && c.tracks.some((t) => pos.tracks[t]?.queued === s && pos.tracks[t]?.clip !== s);
  /** the row that a key of the rail put in the queue */
  const waiting = $derived(playing ? queuedSceneOf(pos.tracks.map((t) => ({ clip: t.clip, started: 0, queued: t.queued }))) : null);
  const stopping = $derived(playing && pos.tracks.some((x) => x.clip !== null && x.queued === STOP));
  function progress(c: Column, s: number) {
    const st = c.tracks.map((t) => pos.tracks[t]).find((x) => x?.clip === s);
    if (!st || st.pos < 0) return 0;
    const len = clipLen(project, c, s);
    return ((st.pos % len) + 1) / len;
  }

  function tap(c: Column, s: number) {
    if (clipTap(hasClip(project, c, s)) === 'open') { onOpen(c, s); return; }
    onChoose(c, s);
    // from a stop ▶ goes on with this row, and the editor opens on it
    if (!playing) store.selectPattern(s);
    engine.launchClips(c.tracks, s);
  }

  let grid: ReturnType<typeof ClipGrid> | undefined = $state();
  /** Bring a clip into sight: a copy was just put there. */
  export function show(c: Column, scene: number) { grid?.show(cols.findIndex((x) => x.id === c.id), scene); }
</script>

<ClipGrid
  bind:this={grid}
  cols={cols.map((c) => ({ id: c.id, name: colLabel(c), color: trackColor(c), slim: isDrum(c.kind) }))}
  {rows} {playing} {stopping} {at} {foot} {onAdd}
  headLabel={(c) => tl('Sound of {name}', { name: colLabel(cols[c]) })}
  cellLabel={(c, s) => (hasClip(project, cols[c], s) ? tl('{name}, scene {n}', { name: colLabel(cols[c]), n: s + 1 }) : tl('New clip: {name}, scene {n}', { name: colLabel(cols[c]), n: s + 1 }))}
  scene={(s) => ({
    label: tl('Play scene {n}', { n: s + 1 }), used: cols.some((c) => hasClip(project, c, s)), live: playing && pos.tracks.some((x) => x.clip === s),
    queued: waiting === s, current: !playing && project.current === s,
  })}
  has={(c, s) => hasClip(project, cols[c], s)}
  live={(c, s) => plays(cols[c], s)}
  queued={(c, s) => waits(cols[c], s)}
  progress={(c, s) => progress(cols[c], s)}
  thumb={(c, s) => thumb(project, cols[c], s)}
  chosen={(c, s) => chosen?.col === cols[c].id && chosen.scene === s && (ringEmpty || hasClip(project, cols[c], s))}
  free={(c) => free[c]}
  onTap={(c, s) => tap(cols[c], s)}
  onHold={(c, s) => { if (hasClip(project, cols[c], s)) { onChoose(cols[c], s); onMenu(cols[c], s); } }}
  onHead={(c) => onSound(cols[c])}
  onScene={(s) => engine.launchScene(s, true)}
  onStopAll={() => engine.stopAll()}
>
  {#snippet head(c)}<KindIcon kind={cols[c].kind} preset={project.tracks[cols[c].tracks[0]].preset} size={20} />{/snippet}
</ClipGrid>
