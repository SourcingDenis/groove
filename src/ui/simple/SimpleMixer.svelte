<script lang="ts">
  import { onMount } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import type { Project } from '../../model';
  import { dbToFader, faderToDb, formatDb, snapDb, FADER_MIN } from '../../mixer';
  import { atLevel, balanceOf, columnMuted, columnSolo, columnVol, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import EqSheet from '../EqSheet.svelte';
  import PumpPanel from '../PumpPanel.svelte';
  import Sheet from '../Sheet.svelte';
  import Sign from '../Sign.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';
  import { autoMix, mixing } from '../mixHelp.svelte';
  import Balance from '../Balance.svelte';
  import { trackColor } from '../color';

  interface Props { project: Project; store: Store; engine: Engine; cols: Column[]; onMore: () => void }
  let { project, store, engine, cols, onMore }: Props = $props();

  let pumping = $state(false);
  let checking = $state(false);
  /** the track whose EQ is open */
  let eq = $state<number | null>(null);
  const hasEq = (c: Column) => c.tracks.some((t) => project.tracks[t].devices.some((d) => d.kind === 'eq8' && d.on));

  // meters
  let levels = $state<number[]>([]);
  onMount(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!document.hidden) levels = engine.levels();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
  const level = (c: Column) => Math.max(0, ...c.tracks.map((t) => levels[t] ?? 0));
  /** not heard: muted, or another one is on solo */
  const soloing = $derived(project.tracks.some((t) => t.solo));
  const unheard = (c: Column) => columnMuted(project, c) || (soloing && !c.tracks.some((t) => project.tracks[t].solo));

  /** the folded drums keep their balance, also over a trip to the bottom: there it cannot be read from the faders any more */
  const balances = new Map<string, number[]>();
  function hold(c: Column) {
    if (columnVol(project, c) > FADER_MIN || balances.get(c.id)?.length !== c.tracks.length) balances.set(c.id, balanceOf(c.tracks.map((t) => project.tracks[t].vol), FADER_MIN));
  }
  function setVol(c: Column, db: number) {
    if (balances.get(c.id)?.length !== c.tracks.length) hold(c);
    store.setVols(atLevel(balances.get(c.id)!, db, FADER_MIN).map((vol, i) => ({ track: c.tracks[i], vol })));
  }
  function mute(c: Column) {
    const to = !columnMuted(project, c);
    for (const t of c.tracks) if (project.tracks[t].muted !== to) store.toggleMute(t);
  }
  function solo(c: Column) {
    const to = !columnSolo(project, c);
    for (const t of c.tracks) if (project.tracks[t].solo !== to) store.toggleSolo(t);
  }

  // the fader moves with the finger from where it was (no jump on touch); a double-tap returns it to 0 dB
  // each finger holds its own fader
  const drags = new Map<number, { c: Column; y: number; f: number; h: number; moved: boolean }>();
  let lastTap = { id: '', at: 0 };
  function down(e: PointerEvent, c: Column) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    hold(c);
    const now = performance.now();
    if (lastTap.id === c.id && now - lastTap.at < 300) { setVol(c, 0); lastTap = { id: '', at: 0 }; return; }
    lastTap = { id: c.id, at: now };
    drags.set(e.pointerId, { c, y: e.clientY, f: dbToFader(columnVol(project, c)), h: el.getBoundingClientRect().height, moved: false });
  }
  function move(e: PointerEvent) {
    const drag = drags.get(e.pointerId);
    if (!drag) return;
    if (!drag.moved) {
      if (Math.abs(e.clientY - drag.y) < 4) return;
      // two quick pulls are not a double tap
      drag.moved = true;
      if (lastTap.id === drag.c.id) lastTap = { id: '', at: 0 };
    }
    const f = drag.f + (drag.y - e.clientY) / drag.h;
    setVol(drag.c, snapDb(faderToDb(f)));
  }
  function up(e: PointerEvent) { drags.delete(e.pointerId); }
  function key(e: KeyboardEvent, c: Column) {
    const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    hold(c);
    setVol(c, snapDb(columnVol(project, c) + dir));
  }
  const name = colLabel;
  const color = trackColor;
</script>

<div class="mixer" data-tour="simple-mix">
  <div class="cols" class:many={cols.length > 4}>
    {#each cols as c (c.id)}
      {@const vol = columnVol(project, c)}
      {@const muted = columnMuted(project, c)}
      <div class="col" style:--c={color(c)} class:silent={unheard(c)}>
        <span class="head" style:color={color(c)} title={name(c)}><KindIcon kind={c.kind} preset={project.tracks[c.tracks[0]].preset} size={24} /><small>{name(c)}</small></span>
        <div class="msrow">
          <button class="ms" class:on={muted} aria-pressed={muted} onclick={() => mute(c)} aria-label={tl('Mute {name}', { name: name(c) })}>M</button>
          <button class="ms" class:on={columnSolo(project, c)} aria-pressed={columnSolo(project, c)} onclick={() => solo(c)} aria-label={tl('Solo {name}', { name: name(c) })}>S</button>
          <button class="eq" class:used={hasEq(c)} onclick={() => (eq = c.tracks[0])} aria-label={tl('EQ {name}', { name: name(c) })}>EQ</button>
        </div>
        <div
          class="fader"
          role="slider"
          tabindex="0"
          aria-label={tl('Volume {name}', { name: name(c) })}
          aria-valuemin={FADER_MIN}
          aria-valuemax={6}
          aria-valuenow={vol}
          aria-valuetext={`${formatDb(vol)} dB`}
          onpointerdown={(e) => down(e, c)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          onkeydown={(e) => key(e, c)}
        >
          <i class="fill" style:height={`${dbToFader(vol) * 100}%`}></i>
          <i class="zero" style:bottom={`${dbToFader(0) * 100}%`}></i>
          <i class="meter" style:height={`${Math.min(1, level(c)) * 100}%`}></i>
          <span class="db">{formatDb(vol)} dB</span>
        </div>
      </div>
    {/each}
  </div>
  <div class="extra">
    <button class="more auto" disabled={mixing.busy} aria-busy={mixing.busy} onclick={() => autoMix(store)}>{#if mixing.busy}<Sign name="faders" size={18} plain />&nbsp;{/if}{mixing.busy ? tl('Listening…') : tl('Balance the mix')}</button>
    <button class="more" onclick={() => (checking = true)}>{tl('What is missing')} ›</button>
    <button class="more" onclick={() => (pumping = true)}>{tl('Sidechain')} ›</button>
    <button class="more" onclick={onMore}>{tl('Pan, sends, sidechain, master, analyser')} ›</button>
  </div>
  {#if eq !== null && project.tracks[eq]}<EqSheet {project} {store} {engine} track={eq} onTrack={(t) => (eq = t)} onClose={() => (eq = null)} />{/if}
  {#if checking}<Sheet title={tl('What is missing')} onClose={() => (checking = false)}><Balance {project} {store} /></Sheet>{/if}
  {#if pumping}<Sheet title={tl('Sidechain')} onClose={() => (pumping = false)}><PumpPanel {project} {store} {engine} /></Sheet>{/if}
</div>

<style>
  .mixer { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  .cols { flex: 1 1 auto; display: flex; overflow-x: auto; min-height: 0; }
  .col { flex: 1 0 72px; display: flex; flex-direction: column; border-right: 1px solid var(--surface-0); min-width: 0; }
  /* more than fit: the next one peeks in, like on the clip grid */
  .many .col { flex-basis: clamp(88px, calc(100% / 3.6), 128px); }
  .head { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 4px 2px; background: var(--surface-1); }
  .head small { font-size: var(--fs-caption); color: var(--text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .msrow { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 1px; border-top: 1px solid var(--surface-0); }
  .ms { flex: 1 1 0; min-width: 0; min-height: 48px; padding: 0; border: 0; border-radius: 0; background: var(--surface-1); color: var(--text-2); font-size: var(--fs-title); font-weight: 700; }
  .ms.on { background: var(--on); color: var(--on-text); }
  .eq { flex: 1 0 100%; min-width: 0; min-height: 44px; padding: 0; border: 0; border-top: 1px solid var(--surface-0); border-radius: 0; background: var(--surface-1); color: var(--text-2); font-size: var(--fs-label); font-weight: 600; }
  .eq.used { color: var(--c); box-shadow: inset 0 -3px 0 var(--c); }
  .fader { position: relative; flex: 1 1 auto; min-height: 160px; background: var(--surface-2); border-top: 1px solid var(--surface-0); touch-action: pan-x; overflow: hidden; cursor: ns-resize; }
  .fader:focus-visible { outline-offset: -2px; }
  .fill { position: absolute; left: 0; right: 0; bottom: 0; background: color-mix(in srgb, var(--c) 75%, var(--surface-1)); }
  /* a track that is not heard keeps its colour, at 30 % */
  .silent .fill { background: color-mix(in srgb, var(--c) 30%, var(--surface-2)); }
  .silent .head { opacity: .55; }
  .zero { position: absolute; left: 0; right: 0; height: 1px; background: rgba(255, 255, 255, .35); }
  .meter { position: absolute; left: 50%; bottom: 0; width: 6px; margin-left: -3px; background: rgba(255, 255, 255, .55); border-radius: 3px 3px 0 0; transition: height 60ms linear; }
  /* white on a dark pill: legible over the fill, over the empty track and in both themes */
  .db { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(0, 0, 0, .72); color: #fff; white-space: nowrap; font-family: var(--mono); font-size: var(--fs-caption); letter-spacing: -.02em; pointer-events: none; }
  @media (max-width: 359px) { .db { padding: 2px 5px; } }
  /* the two short ones share a row: the faders need the height */
  .extra { flex: 0 0 auto; display: grid; grid-template-columns: 1fr 1fr; }
  .more:first-child, .more:last-child { grid-column: 1 / -1; }
  .more:nth-child(3) { border-left: 1px solid var(--surface-0); }
  .auto { font-weight: 600; }
  .more { flex: 0 0 auto; min-height: 44px; border: 0; border-radius: 0; border-top: 1px solid var(--surface-0); background: var(--surface-1); color: var(--text-2); }
  /* sideways the three keys share a row and the faders get the height */
  @media (orientation: landscape) and (max-height: 500px) {
    .extra { display: flex; }
    .msrow { flex-wrap: nowrap; }
    .eq { flex: 1 1 0; min-height: 48px; border-top: 0; }
    .more { flex: 1 1 0; min-width: 0; padding: 0 6px; line-height: 1.15; font-size: var(--fs-label); }
    .head { flex-direction: row; justify-content: center; gap: 6px; padding: 4px; }
    .fader { min-height: 96px; }
    .db { bottom: 4px; }
  }
</style>
