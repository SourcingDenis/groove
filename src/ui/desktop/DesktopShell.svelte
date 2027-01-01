<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { feel } from '../feel.svelte';
  import type { Project } from '../../model';
  import { trackColor } from '../color';
  import Icon from '../Icon.svelte';
  import { isDocked } from './panels';
  import { panels, setPanel } from './panels.svelte';
  import Nav, { type ViewId } from '../Nav.svelte';

  interface Props {
    view: ViewId;
    project: Project;
    /** the track the editor and the sound are about */
    track: number;
    onView: (v: ViewId) => void;
    topBar: Snippet;
    ideasPane: Snippet;
    musePane: Snippet;
    createPane: Snippet;
    mapPane: Snippet;
    stepsPane: Snippet;
    soundPane: Snippet;
    rackPane: Snippet;
    arrangePane: Snippet;
    mixerPane: Snippet;
    performPane: Snippet;
  }
  let { view, project, track, onView, topBar, ideasPane, musePane, createPane, mapPane, stepsPane, soundPane, rackPane, arrangePane, mixerPane, performPane }: Props = $props();
  /** the screen that has the editor under it and the sound beside it, if this is one */
  const docked = $derived(isDocked(view) ? view : null);
  const at = $derived(docked ? panels[docked] : null);
  const name = $derived(project.tracks[track]?.name ?? '');
  const scene = $derived(project.patterns[project.current]);
  /** the song plays one clip in many places: an edit is heard in all of them */
  const uses = $derived(project.arr.filter((b) => b.track === track && b.scene === project.current).length);

  // the editor's height: dragged with the mouse or the arrow keys
  let root: HTMLElement | undefined = $state();
  function drag(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    const on = docked;
    if (!on) return;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!root) return;
      const r = root.getBoundingClientRect();
      setPanel(on, { height: (r.bottom - ev.clientY) / r.height }, false);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setPanel(on, {});
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  function splitKey(e: KeyboardEvent) {
    const d = e.key === 'ArrowUp' ? 0.03 : e.key === 'ArrowDown' ? -0.03 : 0;
    if (!d || !docked || !at) return;
    setPanel(docked, { height: at.height + d });
    e.preventDefault();
  }
</script>

<div class="desk" class:full={!docked} class:folded={at && !at.sound} style:--dock={`${Math.round((at?.height ?? 0.5) * 100)}%`}>
  <div class="top">{@render topBar()}</div>

  <Nav {view} {onView} fixed={false} rack />

  <div class="center" bind:this={root}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <section class="main" onpointerdowncapture={() => { if (docked) feel.pane = 'clips'; }} aria-label={tl('Main view')}>
      {#if view === 'ideas'}{@render ideasPane()}
      {:else if view === 'muse'}{@render musePane()}
      {:else if view === 'create'}{@render createPane()}
      {:else if view === 'map'}{@render mapPane()}
      {:else if view === 'rack'}{@render rackPane()}
      {:else if view === 'arrange'}{@render arrangePane()}
      {:else if view === 'mix'}{@render mixerPane()}
      {:else}{@render performPane()}{/if}
    </section>

    {#if docked && at}
      {#if at.dock}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
        <div
          class="split"
          role="separator"
          aria-orientation="horizontal"
          aria-label={tl('Resize the editor')}
          tabindex="0"
          aria-valuenow={Math.round(at.height * 100)}
          aria-valuemin="22"
          aria-valuemax="80"
          onpointerdown={drag}
          onkeydown={splitKey}
        ></div>
      {/if}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <section class="dock" class:open={at.dock} onpointerdowncapture={() => { if (at.dock) feel.pane = 'editor'; }} aria-label={tl('Editor')}>
        <button class="fold" aria-expanded={at.dock} style:--c={project.tracks[track] ? trackColor(project.tracks[track]) : undefined}
          title={at.dock ? tl('Hide the notes') : tl('Show the notes')} onclick={() => setPanel(docked, { dock: !at.dock })}>
          <Icon name={at.dock ? 'caret-down' : 'caret-right'} /><b>{tl('Notes')}</b><i aria-hidden="true"></i>
          <span>{name} · {project.current + 1} {scene?.name}</span>
          {#if uses > 1}<span class="uses" title={tl('One clip plays in all of them: a change is heard in each')}>{tl('Blocks in the song: {n}', { n: uses })}</span>{/if}
        </button>
        {#if at.dock}<div class="dock-body">{@render stepsPane()}</div>{/if}
      </section>
    {/if}
  </div>

  {#if docked && at}
    <aside class="inspector" class:open={at.sound} aria-label={tl('Sound')}>
      <button class="fold" aria-expanded={at.sound} title={at.sound ? tl('Hide the sound') : tl('Show the sound')} onclick={() => setPanel(docked, { sound: !at.sound })}>
        <Icon name={at.sound ? 'caret-right' : 'left'} /><b>{tl('Sound')}</b>{#if at.sound}<span>{name}</span>{/if}
      </button>
      {#if at.sound}<div class="sound-body">{@render soundPane()}</div>{/if}
    </aside>
  {/if}
</div>

<style>
  .desk {
    --rail: 84px;
    --inspector: clamp(340px, 25vw, 440px);
    height: 100vh;
    height: 100dvh;
    display: grid;
    grid-template-columns: var(--rail) minmax(0, 1fr) var(--inspector);
    grid-template-rows: auto minmax(0, 1fr);
    gap: 6px;
    padding: 6px;
    overflow: hidden;
  }
  .desk.folded { grid-template-columns: var(--rail) minmax(0, 1fr) 34px; }
  .desk.full { grid-template-columns: var(--rail) minmax(0, 1fr); }
  .top { grid-column: 1 / -1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }


  .center { min-height: 0; display: flex; flex-direction: column; }
  .main { flex: 1 1 0; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
  .split { flex: 0 0 10px; cursor: row-resize; display: flex; align-items: center; justify-content: center; touch-action: none; }
  .split::before { content: ''; width: 64px; height: 3px; border-radius: 2px; background: var(--border); }
  .split:hover::before, .split:focus-visible::before { background: var(--text-1); }
  .split:focus-visible { outline: none; }
  .dock.open { flex-basis: var(--dock); }
  .dock:not(.open) { margin-top: 6px; }
  .dock { flex: 0 0 auto; min-height: 0; display: flex; flex-direction: column; background: var(--surface-1); border-radius: var(--r-panel); }
  .dock-body { flex: 1; min-height: 0; overflow: auto; padding: 0 6px 6px; display: flex; flex-direction: column; gap: 6px; }

  /* the roll fills the editor; the first line of what follows (Develop, automation) shows that there is more below */
  .dock-body > :global(.roll.dense) { height: calc(100% - 30px); min-height: 330px; }

  /* the name of a panel is the key that folds it; folded, it is all that is left of the panel */
  .fold { flex: none; display: flex; align-items: center; gap: 6px; width: 100%; min-height: 28px; padding: 0 10px 0 6px; background: transparent; color: var(--text-2); font-size: var(--fs-label); text-align: left; white-space: nowrap; }
  .fold:focus-visible { outline-offset: -2px; }
  .fold b { color: var(--text-1); font-weight: 600; }
  .fold i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  .fold span { overflow: hidden; text-overflow: ellipsis; }
  .fold .uses { margin-left: auto; }
  .inspector { min-height: 0; background: var(--surface-1); border-radius: var(--r-panel); display: flex; flex-direction: column; overflow: hidden; }
  .inspector:not(.open) .fold { flex: 1; flex-direction: column; justify-content: flex-start; padding: 10px 0; }
  .inspector:not(.open) .fold b { writing-mode: vertical-rl; }
  .sound-body { flex: 1; min-height: 0; overflow: auto; padding: 0 6px 6px; display: flex; flex-direction: column; gap: 6px; }
  /* a mouse needs less room than a finger: the clip grid shrinks so a whole scene list fits */
  .main :global(.grid:not(.across) > .slot), .main :global(.grid:not(.across) > button.scene) { min-height: 36px; }
  /* bars a mouse can hit comfortably; the timeline fills the width */
  .main :global(.arr) { --cell: 32px; --lane: 40px; }
  .main :global(.arr .panel) { min-height: 0; }
  .main :global(.arr .btns) { display: flex; flex-wrap: wrap; }
  .main :global(.arr .mode) { flex: 0 0 auto; }
  .main :global(.arr .bar .dim) { margin-right: auto; }
  /* launching and the track list share one line, so the clips start higher */
  .main > :global(.page[data-tour='clips']) { flex-direction: row; flex-wrap: wrap; align-items: center; }
  .main > :global(.page[data-tour='clips'] > *) { flex: 1 0 100%; }
  .main > :global(.page[data-tour='clips'] > .bar) { flex: 1 1 auto; }
  .main > :global(.page[data-tour='clips'] > .mgr:not([open])) { flex: 0 0 auto; }
  .main :global(.quant) { flex: 0 0 auto; }
  .main :global(.grid:not(.across) .stop) { min-height: 30px; }
  .main :global(.seg2 button), .main :global(.quant select), .main :global(.stopall) { min-height: 34px; }
  .main :global(.stage) { height: auto; }
  .main > :global(.arr:has(> .tight)) { flex: 1 0 0; min-height: 220px; height: 0; }
  .main > :global(*), .dock-body > :global(*), .sound-body > :global(*) { flex-shrink: 0; }
</style>
