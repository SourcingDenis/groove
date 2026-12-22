<script lang="ts">
  /**
   * Groove's window, drawn: the top bar, the five views and the stage. The scenes fade in and out behind 24 blocks that
   * never leave the stage and only change places (place.ts). Decorative: the chapters beside it say the same in words.
   */
  import type { Component } from 'svelte';
  import { tl } from '../../../i18n.svelte';
  import Icon, { type IconName } from '../../Icon.svelte';
  import Logo from '../../Logo.svelte';
  import { Clock, run } from '../clock.svelte';
  import { BLOCKS, TRACKS } from './beat';
  import { CHAPTERS, H, NOTES, placeAt, W } from './place';
  import { chapterAt, sceneOpacity, sceneTime } from './progress';
  import Idea from './scenes/Idea.svelte';
  import Clips from './scenes/Clips.svelte';
  import Notes from './scenes/Notes.svelte';
  import Sound from './scenes/Sound.svelte';
  import Song from './scenes/Song.svelte';
  import Mix from './scenes/Mix.svelte';
  import Live from './scenes/Live.svelte';
  import Keep from './scenes/Keep.svelte';

  /** `p`: the place in the story, in chapters; `dim`: the stage goes dark */
  let { p, dim = false }: { p: number; dim?: boolean } = $props();

  type Scene = Component<{ k: number; time: number; front?: boolean }>;
  const SCENES: Scene[] = [Idea, Clips, Notes, Sound, Song, Mix, Live, Keep] as Scene[];
  const FRONT: Scene[] = [Sound, Song, Mix, Live] as Scene[];
  const VIEWS: { label: string; icon: IconName }[] = [
    { label: 'Ideas', icon: 'nav-ideas' }, { label: 'Create', icon: 'nav-create' }, { label: 'Arrange', icon: 'nav-arrange' },
    { label: 'Mix', icon: 'nav-mix' }, { label: 'Perform', icon: 'nav-perform' },
  ];
  // the view each chapter happens in; files leave from the top bar, whatever the view
  const VIEW = [0, 1, 1, 1, 2, 3, 4, 4];

  // 120 BPM, eight steps a second; one loop of the clock is the twelve bars of the song
  const clock = new Clock(24, 9.55);
  const time = $derived(clock.t * 8);
  const n = CHAPTERS.length;
  const cur = $derived(chapterAt(p, n));
  // near the end of a chapter the window is already in the next one
  const view = $derived(VIEW[chapterAt(p + 0.12, n)]);
  const scenes = $derived(SCENES.map((S, i) => ({ S, i, o: sceneOpacity(p, i, n), k: sceneTime(p, i) })).filter((s) => s.o > 0));
  const blocks = $derived(TRACKS.flatMap((t, ti) => Array.from({ length: BLOCKS }, (_, j) => ({ c: t.c, ti, j, ...placeAt(p, ti, j, time) }))));

  /** a hit lights up as the playhead passes it, in the chapters that show steps; pads flash the same way */
  function lit(t: number, j: number): number {
    const k = sceneTime(p, cur);
    if (p - cur > 0.8) return 0;
    const ago = (h: number) => 1 - (((time % 16) - h + 16) % 16) / 2.5;
    if (cur === 6) return j === 0 ? Math.max(0, ...TRACKS[t].hits.map(ago)) : 0;
    if ((cur === 0 && k > 0.6) || (cur === 2 && k < NOTES.open)) return Math.max(0, ago(TRACKS[t].hits[j]));
    return 0;
  }
  // a roll shows one track, so its notes take that track's colour
  const colour = (c: number, t: number) => (cur === 2 && t > 2 && sceneTime(p, 2) > NOTES.open && p - 2 < 0.86 ? 3 : c);
</script>

<div class="win" aria-hidden="true">
  <div class="top">
    <Logo size={20} /><b>Groove</b><span class="name">My beat</span>
    <span class="tr"><Icon name="stop" size={12} /><span class="pos">{Math.floor(time / 16) + 1}.{Math.floor((time % 16) / 4) + 1}</span><span class="bpm">120</span></span>
    <span class="rec" class:on={cur === 0 || cur === 6}><Icon name="record" size={11} /></span>
  </div>
  <div class="mid">
    <div class="rail">
      {#each VIEWS as v, i}<span class:sel={i === view}><Icon name={v.icon} size={20} /><small>{tl(v.label)}</small></span>{/each}
    </div>
    <svg class:dim viewBox="0 0 {W} {H}" use:run={clock}>
      {#each scenes as s (s.i)}<g style:opacity={s.o}><s.S k={s.k} {time} /></g>{/each}
      {#each blocks as b (b.ti * 4 + b.j)}
        {#if b.o > 0.01}
          <g style="--c:var(--track-{colour(b.c, b.ti)})" style:opacity={b.o}>
            <rect class="blk" x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(b.r, b.w / 2, b.h / 2)} style:fill-opacity={0.12 + 0.88 * b.solid} />
            {#if b.solid < 1}<rect class="dash" x={b.x + 1} y={b.y + 1} width={b.w - 2} height={b.h - 2} rx={b.r} style:opacity={1 - b.solid} />{/if}
            {#if lit(b.ti, b.j) > 0 && b.solid > 0.5}<rect class="hit" x={b.x} y={b.y} width={b.w} height={b.h} rx={b.r} style:opacity={lit(b.ti, b.j) * 0.75} />{/if}
          </g>
        {/if}
      {/each}
      {#each scenes as s (s.i)}{#if FRONT.includes(s.S)}<g style:opacity={s.o}><s.S front k={s.k} {time} /></g>{/if}{/each}
    </svg>
  </div>
</div>

<style>
  .win { container-type: inline-size; overflow: hidden; color: var(--text-1); background: var(--surface-1); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 24px 64px rgba(0, 0, 0, .35); user-select: none; -webkit-user-select: none; }
  .top { display: flex; align-items: center; gap: var(--s-2); height: 40px; padding: 0 var(--s-3); border-bottom: 1px solid var(--divider); font-size: 13px; }
  .name { padding: 2px 8px; border: 1px solid var(--divider); border-radius: 4px; color: var(--text-2); font-size: 12px; white-space: nowrap; }
  .tr { margin: 0 auto; display: flex; align-items: center; gap: var(--s-3); font: 600 13px var(--mono); }
  .pos { min-width: 4ch; }
  .bpm { color: var(--text-2); }
  .rec { color: var(--text-3); transition: color .3s ease; }
  .rec.on { color: var(--record); }
  .mid { display: flex; background: var(--surface-0); }
  .rail { background: var(--surface-1); flex: 0 0 68px; display: flex; flex-direction: column; gap: 4px; padding: 6px 4px; border-right: 1px solid var(--divider); }
  .rail span { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: var(--text-2); border-radius: 4px; transition: background .3s ease, color .3s ease, box-shadow .3s ease; }
  .rail small { max-width: 60px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
  .rail .sel { color: var(--text-1); background: var(--surface-2); box-shadow: inset 3px 0 0 var(--selected); }
  svg { flex: 1; min-width: 0; width: 100%; height: auto; display: block; padding: 10px; background: var(--surface-0); }
  /* a small window has no room for the views: the drawing gets it all */
  @container (max-width: 460px) { .rail { display: none; } .top { height: 34px; } svg { padding: 8px; } }
  @container (max-width: 320px) { .name { display: none; } }

  /* only the drawing fades, not the window */
  svg { transition: opacity .3s ease; }
  svg.dim { opacity: 0; }
  .blk { fill: var(--c); transition: fill .35s ease; }
  .dash { fill: none; stroke: var(--c); stroke-width: 2; stroke-dasharray: 4 3; }
  .hit { fill: var(--on); }
  /* the scenes' shared ink */
  svg :global(.nm) { font: 600 11.5px var(--mono); fill: var(--text-2); }
  @container (max-width: 460px) { svg :global(.nm) { font-size: 14px; } }
  svg :global(.num) { font: 700 14px var(--mono); fill: var(--text-1); }
  svg :global(.lbl) { font: 600 13px var(--mono); fill: var(--text-1); }
  svg :global(.lbl.lit) { fill: var(--accent); }
  svg :global(.big) { font: 700 24px var(--mono); fill: var(--accent); }
  svg :global(.padname) { font: 700 13px var(--mono); fill: var(--on-track); }
  svg :global(.plus) { font: 400 18px var(--font); fill: var(--text-3); }
  svg :global(.cell) { fill: var(--surface-2); }
  svg :global(.cell.beat) { fill: var(--surface-3); }
  svg :global(.lane) { fill: var(--surface-2); opacity: .55; }
  svg :global(.panel) { fill: var(--surface-1); stroke: var(--divider); stroke-width: 1.5; }
  svg :global(.panel.hot) { stroke: var(--accent); }
  svg :global(.slot) { fill: none; stroke: var(--border); stroke-width: 1.5; stroke-dasharray: 5 4; }
  svg :global(.slot.hot) { stroke: var(--accent); stroke-dasharray: none; }
  svg :global(.mark) { fill: var(--surface-2); stroke: var(--accent); stroke-width: 1.5; }
  svg :global(.rail) { fill: var(--surface-3); }
  svg :global(.canvas) { fill: var(--surface-1); stroke: var(--divider); }
  svg :global(.line) { stroke: var(--divider); stroke-width: 1; }
  svg :global(.wire) { fill: none; stroke: var(--text-2); stroke-width: 2; }
  svg :global(.wait) { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-dasharray: 6 4; }
  svg :global(.ghost) { fill: var(--text-3); }
  svg :global(.ink2) { fill: var(--text-2); }
  svg :global(.acc) { fill: var(--accent); }
  svg :global(.vel) { fill: var(--track-3); opacity: .55; }
  svg :global(.cap) { fill: var(--on); stroke: var(--surface-0); stroke-width: 1.5; }
  svg :global(.dial) { fill: none; stroke: var(--surface-3); stroke-width: 6; stroke-linecap: round; }
  svg :global(.turn) { fill: none; stroke: var(--accent); stroke-width: 6; stroke-linecap: round; }
  svg :global(.needle) { stroke: var(--text-1); stroke-width: 3; stroke-linecap: round; }
  svg :global(.heart) { fill: var(--on-track); }
  svg :global(.ring) { fill: none; stroke: var(--accent); stroke-width: 1.5; }
</style>
