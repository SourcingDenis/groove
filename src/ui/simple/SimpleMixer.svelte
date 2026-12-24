<script lang="ts">
  import { onMount } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import type { Project } from '../../model';
  import { dbToFader, faderToDb, formatDb, snapDb, FADER_MIN } from '../../mixer';
  import { atLevel, balanceOf, columnMuted, columnSolo, columnVol, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import PumpPanel from '../PumpPanel.svelte';
  import Sheet from '../Sheet.svelte';
  import KindIcon from './KindIcon.svelte';
  import { colLabel } from './names';
  import { autoMix, mixing } from '../mixHelp.svelte';

  interface Props { project: Project; store: Store; engine: Engine; cols: Column[]; onMore: () => void }
  let { project, store, engine, cols, onMore }: Props = $props();

  let pumping = $state(false);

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

  /** the folded drums keep their balance, also over a trip to the bottom: there it cannot be read from the faders any more */
  let balance: { id: string; of: number[] } | null = null;
  function hold(c: Column) {
    if (columnVol(project, c) > FADER_MIN || balance?.id !== c.id) balance = { id: c.id, of: balanceOf(c.tracks.map((t) => project.tracks[t].vol), FADER_MIN) };
  }
  function setVol(c: Column, db: number) {
    if (balance?.id !== c.id) hold(c);
    atLevel(balance!.of, db, FADER_MIN).forEach((v, i) => { if (project.tracks[c.tracks[i]].vol !== v) store.setMix(c.tracks[i], 'vol', v); });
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
  let drag: { c: Column; y: number; f: number; h: number } | null = null;
  let lastTap = { id: '', at: 0 };
  function down(e: PointerEvent, c: Column) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    hold(c);
    const now = performance.now();
    if (lastTap.id === c.id && now - lastTap.at < 300) { setVol(c, 0); drag = null; lastTap = { id: '', at: 0 }; return; }
    lastTap = { id: c.id, at: now };
    drag = { c, y: e.clientY, f: dbToFader(columnVol(project, c)), h: el.getBoundingClientRect().height };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const f = drag.f + (drag.y - e.clientY) / drag.h;
    setVol(drag.c, snapDb(faderToDb(f)));
  }
  function up() { drag = null; }
  function key(e: KeyboardEvent, c: Column) {
    const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    hold(c);
    setVol(c, snapDb(columnVol(project, c) + dir));
  }
  const name = colLabel;
  const color = (c: Column) => `var(--clip-${c.color % 14})`;
</script>

<div class="mixer">
  <div class="cols" class:many={cols.length > 4}>
    {#each cols as c (c.id)}
      {@const vol = columnVol(project, c)}
      {@const muted = columnMuted(project, c)}
      <div class="col" style:--c={color(c)} class:muted>
        <span class="head" style:color={color(c)} title={name(c)}><KindIcon kind={c.kind} preset={project.tracks[c.tracks[0]].preset} size={26} /><small>{name(c)}</small></span>
        <button class="ms" class:on={muted} aria-pressed={muted} onclick={() => mute(c)} aria-label={tl('Mute {name}', { name: name(c) })}>M</button>
        <button class="ms solo" class:on={columnSolo(project, c)} aria-pressed={columnSolo(project, c)} onclick={() => solo(c)} aria-label={tl('Solo {name}', { name: name(c) })}>S</button>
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
  <button class="more auto" disabled={mixing.busy} aria-busy={mixing.busy} onclick={() => autoMix(store)}>{mixing.busy ? tl('Listening…') : tl('Balance the mix')}</button>
  <button class="more" onclick={() => (pumping = true)}>{tl('Sidechain')} ›</button>
  {#if pumping}<Sheet title={tl('Sidechain')} onClose={() => (pumping = false)}><PumpPanel {project} {store} {engine} /></Sheet>{/if}
  <button class="more" onclick={onMore}>{tl('Pan, sends, sidechain, master, analyser')} ›</button>
</div>

<style>
  .mixer { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  .cols { flex: 1 1 auto; display: flex; overflow-x: auto; min-height: 0; }
  .col { flex: 1 0 max(88px, 25vw); display: flex; flex-direction: column; border-right: 1px solid var(--surface-0); min-width: 0; }
  /* more than fit: the next one peeks in, like on the clip grid */
  .many .col { flex-basis: clamp(88px, calc(100vw / 3.6), 128px); }
  .head { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px 6px; background: var(--surface-1); }
  .head small { font-size: var(--fs-caption); color: var(--text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ms { flex: 0 0 auto; min-height: 64px; border: 0; border-radius: 0; border-top: 1px solid var(--surface-0); background: var(--surface-1); color: var(--text-2); font-size: var(--fs-title); font-weight: 700; }
  .ms.on { background: var(--mute); color: var(--on-mute); }
  .ms.solo.on { background: var(--solo); color: var(--on-solo); }
  .fader { position: relative; flex: 1 1 auto; min-height: 160px; background: var(--surface-2); border-top: 1px solid var(--surface-0); touch-action: pan-x; overflow: hidden; cursor: ns-resize; }
  .fader:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .fill { position: absolute; left: 0; right: 0; bottom: 0; background: color-mix(in srgb, var(--c) 75%, var(--surface-1)); }
  .muted .fill { background: color-mix(in srgb, var(--c) 25%, var(--surface-2)); }
  .zero { position: absolute; left: 0; right: 0; height: 1px; background: rgba(255, 255, 255, .35); }
  .meter { position: absolute; left: 50%; bottom: 0; width: 6px; margin-left: -3px; background: rgba(255, 255, 255, .55); border-radius: 3px 3px 0 0; transition: height 60ms linear; }
  /* white on a dark pill: legible over the fill, over the empty track and in both themes */
  .db { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(0, 0, 0, .72); color: #fff; white-space: nowrap; font-size: var(--fs-body); font-variant-numeric: tabular-nums; pointer-events: none; }
  .auto { color: var(--accent); font-weight: 600; }
  .more { flex: 0 0 auto; min-height: 48px; border: 0; border-radius: 0; border-top: 1px solid var(--surface-0); background: var(--surface-1); color: var(--text-2); }
</style>
