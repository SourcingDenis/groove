<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import type { Project } from '../../model';
  import { NEW_DRUMS, type NewTrack } from '../../tracks';
  import { STOP } from '../../engine/sequencer';
  import { clipLen, clipTap, hasClip, isDrum, thumb, type Column } from '../../simple';
  import Icon from '../Icon.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';

  interface Props {
    project: Project;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    cols: Column[];
    /** open a clip in the editor (creating it when the slot is empty) */
    onOpen: (c: Column, scene: number) => void;
    /** hold on a clip, or its ⋯ */
    onMenu: (c: Column, scene: number) => void;
    onSound: (c: Column) => void;
    onAdd: (kind: NewTrack | 'beat') => void;
    canAdd: boolean;
  }
  let { project, engine, pos, playing, cols, onOpen, onMenu, onSound, onAdd, canAdd }: Props = $props();

  // rows grow with the song: at least 8, two past the last used scene
  const lastUsed = $derived(project.patterns.reduce((m, pt, i) => (cols.some((c) => c.tracks.some((t) => pt.has[t])) ? i : m), -1));
  const rows = $derived(Math.min(project.patterns.length, Math.max(8, lastUsed + 2)));
  const scenes = $derived(Array.from({ length: rows }, (_, i) => i));
  const hasDrums = $derived(cols.some((c) => isDrum(c.kind)));

  const live = (c: Column, s: number) => playing && c.tracks.some((t) => pos.tracks[t]?.clip === s);
  const queued = (c: Column, s: number) => playing && c.tracks.some((t) => pos.tracks[t]?.queued === s);
  /** stopped, the current scene is what ▶ plays */
  const picked = (c: Column, s: number) => !playing && project.current === s && hasClip(project, c, s);
  const sceneUsed = (s: number) => cols.some((c) => hasClip(project, c, s));
  const sceneLive = (s: number) => playing && pos.tracks.some((x) => x.clip === s);
  /** ■ was pressed: the clips stop at the end of the bar, not at once */
  const stopping = $derived(playing && pos.tracks.some((x) => x.clip !== null && x.queued === STOP));
  function progress(c: Column, s: number) {
    const t = c.tracks.find((x) => pos.tracks[x]?.clip === s);
    const st = t === undefined ? undefined : pos.tracks[t];
    if (!st || st.pos < 0) return 0;
    const len = clipLen(project, c, s);
    return ((st.pos % len) + 1) / len;
  }
  const color = (c: Column) => `var(--clip-${c.color % 14})`;

  /** the clip tapped last: it says what a second tap does ("Edit ›") and gets a ⋯ that opens what a hold opens */
  let touched = $state<{ id: string; s: number } | null>(null);
  /** the ⋯ comes up under the finger: the click of the tap that brought it is not a tap on it */
  let touchedAt = 0;
  const chosen = (c: Column, s: number) =>
    touched?.id === c.id && touched.s === s && hasClip(project, c, s) && (live(c, s) || queued(c, s) || picked(c, s));

  // the first tap launches a clip (or picks the one already playing), the second opens it; hold opens the clip menu
  const HOLD_MS = 420;
  let press: { c: Column; s: number; x: number; y: number; timer: ReturnType<typeof setTimeout>; long: boolean } | null = null;
  function down(e: PointerEvent, c: Column, s: number) {
    opening = null;
    const timer = setTimeout(() => {
      if (!press) return;
      press.long = true;
      navigator.vibrate?.(12);
      if (hasClip(project, c, s)) onMenu(c, s);
    }, HOLD_MS);
    press = { c, s, x: e.clientX, y: e.clientY, timer, long: false };
  }
  function move(e: PointerEvent) {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel();
  }
  function cancel() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  function up() {
    if (!press) return;
    clearTimeout(press.timer);
    const p = press;
    press = null;
    if (!p.long) tap(p.c, p.s, true);
  }
  /** the editor opens on the click that ends the tap: opened earlier, it would get that click itself, on whatever is under the finger */
  let opening: { c: Column; s: number } | null = null;
  function tap(c: Column, s: number, byFinger = false) {
    const what = clipTap({ has: hasClip(project, c, s), chosen: chosen(c, s), on: live(c, s) || picked(c, s) });
    if (what === 'open') {
      if (byFinger) opening = { c, s };
      else onOpen(c, s);
      return;
    }
    touched = { id: c.id, s };
    touchedAt = performance.now();
    if (what === 'pick') return;
    if (playing) for (const t of c.tracks) engine.launchClip(t, s);
    else engine.launchScene(s);
  }
  function click(e: MouseEvent, c: Column, s: number) {
    // keyboard and assistive tech: Enter / Space give a click with no pointer
    if (e.detail === 0) { tap(c, s); return; }
    const o = opening;
    opening = null;
    if (o && o.c.id === c.id && o.s === s) onOpen(c, s);
  }

  let synthMenu = $state(false);
  let drumMenu = $state(false);
  const SYNTHS: { kind: Project['tracks'][number]['kind']; label: string }[] = [
    { kind: 'bass', label: 'Bass' }, { kind: 'lead', label: 'Lead' }, { kind: 'chord', label: 'Chords' }, { kind: 'bell', label: 'Bell' },
  ];
</script>

<div class="grid" data-tour="simple-grid">
  <div class="cols">
    <!-- the scene rail: each row is a part of the song; ▶ plays the whole row, ■ stops every clip -->
    <div class="rail">
      <button class="stopall" class:pending={stopping} disabled={!playing} onclick={() => engine.stopAll()} aria-label={tl('Stop all clips')}><Icon name="stop" size={18} /></button>
      {#each scenes as s}
        <button class="scene" data-tour={s === 0 ? 'simple-rail' : undefined} class:used={sceneUsed(s)} class:live={sceneLive(s)} class:cur={!playing && project.current === s}
          onclick={() => engine.launchScene(s, true)} aria-label={tl('Play scene {n}', { n: s + 1 })}>
          <span class="n">{s + 1}</span><Icon name="play" size={14} />
        </button>
      {/each}
    </div>

    {#each cols as c, ci (c.id)}
      <div class="col" class:drum={isDrum(c.kind)}>
        <button class="head" data-tour={ci === 0 ? 'simple-head' : undefined} style:color={color(c)} onclick={() => onSound(c)} aria-label={tl('Sound of {name}', { name: colLabel(c) })}>
          <KindIcon kind={c.kind} preset={project.tracks[c.tracks[0]].preset} size={24} />
          <span class="nm">{colLabel(c)}</span>
        </button>
        {#each scenes as s}
          {@const has = hasClip(project, c, s)}
          {@const sel = chosen(c, s)}
          <div class="slot" style:--c={color(c)}>
            <button
              class="cell"
              class:has
              class:live={live(c, s)}
              class:queued={queued(c, s)}
              class:picked={picked(c, s)}
              aria-label={has ? tl('{name}, scene {n}', { name: colLabel(c), n: s + 1 }) : tl('New clip: {name}, scene {n}', { name: colLabel(c), n: s + 1 })}
              onpointerdown={(e) => down(e, c, s)}
              onpointermove={move}
              onpointerup={up}
              onpointercancel={cancel}
              onpointerleave={cancel}
              oncontextmenu={(e) => e.preventDefault()}
              onclick={(e) => click(e, c, s)}
            >
              {#if has}
                <svg class="thumb" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {#each thumb(project, c, s) as b}
                    <rect x={b.x * 100} y={b.y * 100 - 4} width={Math.max(1.2, b.w * 100 - 0.8)} height="8" />
                  {/each}
                </svg>
                {#if live(c, s)}<i class="prog" style:width={`${progress(c, s) * 100}%`}></i>{/if}
                {#if sel}<span class="edit" aria-hidden="true">{tl('Edit ›')}</span>{/if}
              {:else}
                <span class="plus" aria-hidden="true">+</span>
              {/if}
            </button>
            <!-- beside the cell, not inside it: a button cannot hold a button -->
            {#if sel}
              <button class="more" onclick={(e) => { if (e.detail === 0 || performance.now() - touchedAt > 350) onMenu(c, s); }} aria-label={tl('Clip menu: {name}, scene {n}', { name: colLabel(c), n: s + 1 })}><span aria-hidden="true">⋯</span></button>
            {/if}
          </div>
        {/each}
      </div>
    {/each}

    <div class="add" data-tour="simple-add">
      <span class="add-t">{tl('Add track')}</span>
      {#if !hasDrums}
        <button disabled={!canAdd} onclick={() => onAdd('beat')}><KindIcon kind="beat" /><span>{tl('Drum kit')}</span></button>
      {:else}
        <div class="synth">
          <button disabled={!canAdd} aria-expanded={drumMenu} onclick={() => { drumMenu = !drumMenu; synthMenu = false; }}><KindIcon kind="beat" /><span>{tl('Drum')}</span></button>
          {#if drumMenu}
            <div class="pop two" role="menu">
              {#each NEW_DRUMS as d}
                <button role="menuitem" onclick={() => { drumMenu = false; onAdd(d.id); }}>{tl(d.label)}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      <div class="synth">
        <button disabled={!canAdd} aria-expanded={synthMenu} onclick={() => { synthMenu = !synthMenu; drumMenu = false; }}><KindIcon kind="chord" /><span>{tl('Synth')}</span></button>
        {#if synthMenu}
          <div class="pop" role="menu">
            {#each SYNTHS as s}
              <button role="menuitem" onclick={() => { synthMenu = false; onAdd(s.kind); }}>{tl(s.label)}</button>
            {/each}
          </div>
        {/if}
      </div>
      <button disabled={!canAdd} onclick={() => onAdd('sampler')}><KindIcon kind="sampler" /><span>{tl('Audio')}</span></button>
    </div>
  </div>
</div>

<style>
  .grid { flex: 1 1 auto; overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; --head: 64px; --row: 92px; }
  /* sideways: shorter rows, so three of them and the header fit a phone's 350 px */
  @media (orientation: landscape) and (max-height: 500px) { .grid { --head: 52px; --row: 76px; } }
  .cols { display: flex; min-height: 100%; width: max-content; min-width: 100%; }

  .rail { position: sticky; left: 0; z-index: 4; flex: 0 0 44px; width: 44px; display: flex; flex-direction: column; background: var(--surface-1); border-right: 1px solid var(--surface-0); }
  .stopall {
    position: sticky; top: 0; z-index: 5; flex: 0 0 var(--head); height: var(--head); width: 44px; padding: 0; border: 0; border-radius: 0;
    background: var(--surface-1); border-bottom: 1px solid var(--surface-0); display: flex; align-items: center; justify-content: center; color: var(--text-1);
  }
  .stopall:disabled { color: var(--text-3); }
  .stopall.pending { animation: blink .5s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .stopall.pending { animation: none; background: var(--surface-3, var(--surface-2)); } }
  .scene {
    flex: 0 0 var(--row); height: var(--row); width: 44px; padding: 0; border: 0; border-radius: 0; background: var(--surface-2); border-bottom: 1px solid var(--surface-0);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-2); font-size: var(--fs-label);
  }
  .scene .n { font-variant-numeric: tabular-nums; font-weight: 600; }
  .scene.used { color: var(--text-1); }
  .scene.cur { box-shadow: inset 0 0 0 2px var(--text-1); }
  .scene.live { background: var(--on); color: var(--on-text); }

  /* three and a half columns on screen: the next one peeks in, so it is clear the grid goes on */
  .col { flex: 0 0 auto; width: clamp(88px, calc((100vw - 44px) / 3.6), 128px); display: flex; flex-direction: column; border-right: 1px solid var(--surface-0); }
  /* the six drums of a kit fit a phone side by side: a hit needs less room than a melody */
  .col.drum { width: clamp(50px, calc((100vw - 44px) / 6), 80px); }
  .drum .head { padding: 0; }
  .drum .nm { white-space: normal; text-align: center; line-height: 1.1; font-size: 11px; letter-spacing: -.02em; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .drum .edit { left: 2px; right: 2px; transform: none; padding: 2px 0; text-align: center; font-size: var(--fs-caption); }
  .head {
    position: sticky; top: 0; z-index: 2; height: var(--head); border: 0; border-radius: 0; background: var(--surface-1); padding: 0 4px;
    border-bottom: 1px solid var(--surface-0); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  }
  .nm { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-label); color: var(--text-2); }
  .slot { position: relative; flex: 0 0 var(--row); height: var(--row); }
  .cell {
    position: relative; display: block; width: 100%; height: 100%; border: 0; border-radius: 0; padding: 0; overflow: hidden;
    background: var(--surface-2); border-bottom: 1px solid var(--surface-0); color: var(--text-3);
    touch-action: pan-x pan-y; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none;
  }
  .cell.has { background: color-mix(in srgb, var(--c) 62%, var(--surface-1)); }
  .cell.live { background: var(--c); }
  .cell.picked { box-shadow: inset 0 0 0 3px var(--text-1); }
  .cell.queued { animation: blink .5s steps(2, jump-none) infinite; }
  @media (prefers-reduced-motion: reduce) { .cell.queued { animation: none; box-shadow: inset 0 0 0 3px var(--c); } }
  @keyframes blink { 50% { filter: brightness(1.35); } }
  .plus { font-size: 28px; font-weight: 300; line-height: 1; }
  .thumb { position: absolute; inset: 14% 4%; width: 92%; height: 72%; }
  .thumb rect { fill: rgba(0, 0, 0, .55); }
  .prog { position: absolute; left: 0; bottom: 0; height: 4px; background: rgba(0, 0, 0, .55); }
  /* the clip tapped last: what a second tap does, written on it (white on a dark pill: legible on every clip colour) */
  .edit { position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(0, 0, 0, .72); color: #fff; font-size: var(--fs-label); white-space: nowrap; pointer-events: none; }
  /* 44 x 44 to touch, a smaller dot to look at */
  .more { position: absolute; top: 0; right: 0; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 0; background: transparent; display: grid; place-items: center; }
  /* a drum's cell is as narrow as the ⋯: the ⋯ keeps to the top, so the middle still opens the clip */
  .drum .more { width: 100%; height: 40px; min-height: 0; justify-items: end; padding: 0 4px; }
  @media (orientation: landscape) and (max-height: 500px) { .drum .more { height: 34px; } }
  .more span { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: rgba(0, 0, 0, .72); color: #fff; font-size: 18px; line-height: 1; padding-bottom: 4px; }

  .add {
    flex: 0 0 auto; width: 92px; display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: 10px;
    padding: 8px; background: var(--surface-1); position: relative; align-self: stretch;
  }
  .add-t { position: absolute; top: 8px; left: 0; right: 0; text-align: center; font-size: var(--fs-label); color: var(--text-2); line-height: 1.2; }
  .add button, .synth > button { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 76px; width: 100%; padding: 8px 0; background: var(--surface-2); border-color: transparent; color: var(--text-2); font-size: var(--fs-label); }
  .synth { position: relative; }
  .pop { position: absolute; right: calc(100% + 6px); top: 0; display: flex; flex-direction: column; gap: 4px; padding: 4px; background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-ctl); z-index: 5; min-width: 120px; }
  .pop.two { display: grid; grid-template-columns: 1fr 1fr; min-width: 224px; }
  .pop button { min-height: var(--ctl); flex-direction: row; justify-content: flex-start; padding: 0 12px; font-size: var(--fs-body); color: var(--text-1); }
</style>
