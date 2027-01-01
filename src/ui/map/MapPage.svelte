<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import { arrBars } from '../../arrangement';
  import { coverOfState } from '../../cover';
  import { type Dot, dotAt, heardOf, type Point, sharesOf, standing } from '../../dot';
  import type { Engine, PlayPosition } from '../../engine/engine';
  import { roadsOf } from '../../map';
  import type { Project } from '../../model';
  import { neighbours } from '../../neighbours';
  import { placeAt, placeOfMix } from '../../place';
  import { refused, suggestRoute } from '../../rides';
  import type { Store } from '../../store/store';
  import { alive, markAt, type Trace } from '../../traces';
  import { routeOfWalk } from '../../walktake';
  import Cover from '../Cover.svelte';
  import Help from '../Help.svelte';
  import Sheet from '../Sheet.svelte';
  import { notify, notifyUndo } from '../toast.svelte';
  import { trackColor } from '../color';
  import { glide, GLIDES, mapView, setGlide } from './map.svelte';
  import PlaceSound from './PlaceSound.svelte';
  import Route from './Route.svelte';
  import { traces } from './traces.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    /** starts the music when a touch finds it stopped */
    onPlay: () => void;
    onStop: () => void;
    onPlayFrom: (bar: number) => void;
    /** no room beside the map: the sound of a place opens as a sheet over it */
    compact?: boolean;
  }
  let { project, store, engine, pos, playing, onPlay, onStop, onPlayFrom, compact = false }: Props = $props();

  const places = $derived(engine.roam.places(project));
  const pictures = $derived(places.map((q) => coverOfState(project, q.state)));
  const roads = $derived(roadsOf(places));

  /** the finger, while it drags the dot */
  let drag = $state<Point | null>(null);
  /** the walk is not reactive: counts the touches, so the dot is read again also while nothing plays */
  let touched = $state(0);
  const dot = $derived.by<Dot | null>(() => {
    void touched;
    return dotAt({
      project, places, drag, roam: playing ? pos.roam : undefined, bar: playing ? pos.bar : -1, step: pos.step,
      clips: playing ? pos.tracks.map((t) => t.clip) : [], rest: engine.roam.on ? [engine.roam.x, engine.roam.y] : null,
    });
  });
  const at = $derived(dot?.at ?? null);
  const shares = $derived(sharesOf(places, dot));
  const on = $derived(standing(shares));
  const heard = $derived(heardOf(places, shares));
  /** the place the buttons speak of: the one you stand at, else the nearest */
  const around = $derived(on >= 0 ? places[on] : places[shares.indexOf(Math.max(...shares))]);

  // while you stand at a place its knobs are its own
  $effect(() => {
    const state = on >= 0 ? places[on].state : null;
    store.here = state;
    mapView.here = state;
  });
  onDestroy(() => {
    finishTake();
    store.here = null;
    mapView.here = null;
    engine.leaveMap();
  });

  const clamp = (v: number) => Math.min(1, Math.max(0, v));

  function walk(x: number, y: number, far: boolean) {
    if (!engine.roam.on && at) engine.roam.put(...at);
    // a tap flies there in as many bars as were chosen; a drag is the way itself
    engine.roamTo(x, y, far ? glide.bars : 0);
    touched++;
    if (!playing) onPlay();
  }

  // --- traces: what was left sounding; a tap brings it back ---
  const marks = $derived(traces.list.filter((t) => alive(project, t)).map((t) => ({ t, at: markAt(project, places, t) })));
  let picked = $state.raw<Trace | null>(null);
  const chosen = $derived(marks.find((m) => m.t === picked) ?? null);
  function pickTrace({ t, at: spot }: { t: Trace; at: Point }) {
    if (t.at) walk(...spot, true);
    else { engine.launchState(t.mix[0].state); touched++; }
    picked = t;
  }
  function keepTrace() {
    if (!chosen) return;
    const made = placeOfMix(store.get(), places, chosen.t.mix, chosen.at);
    if (!made) { noRoom(1); return; }
    store.addPlaces([made], made.scene);
    traces.drop(chosen.t);
    notifyUndo(tl('Place “{name}” made', { name: made.pattern.name }), store);
  }

  // --- the walk written down: what is heard, bar by bar, until it is stopped; then it is the song (walktake.ts) ---
  let recording = $state(false);
  /** the music has been running since the take began, so a silence now ends it */
  let ran = false;
  const take = $derived.by(() => { void pos; return recording ? engine.walkTake : null; });
  function record() {
    if (recording) { finishTake(); return; }
    if (!at) return;
    engine.startWalkTake();
    ran = playing;
    recording = true;
    walk(at[0], at[1], false);
  }
  /** `on`: something else was started meanwhile, and it goes on */
  function finishTake(on = false) {
    if (!recording) return;
    recording = false;
    const heard = engine.endWalkTake() ?? [];
    if (!on) onStop();
    const way = routeOfWalk(store.get(), heard);
    if (!way) { notify(tl('Too short: a walk is written down in whole bars.')); return; }
    // the song is what ▶ plays next, unless something else plays already
    if (!store.setRoute(way, !on)) return;
    const n = way.bars;
    notifyUndo(way.lost ? tl('Walk recorded: {n} bars. Scenes ran out, so it is simpler than you walked.', { n }) : tl('Walk recorded: {n} bars', { n }), store);
  }
  $effect(() => {
    if (!recording) return;
    if (playing) ran = true;
    const other = !!take?.over;
    if (other || (ran && !playing)) untrack(() => finishTake(other));
  });

  // --- the finger: a tap goes there on the bar, a drag goes with it; a place that is dragged is moved (by touch, held first) ---
  let field: HTMLDivElement | undefined = $state();
  let area: HTMLDivElement | undefined = $state();
  let gestures = 0;
  let press: { id: number; x: number; y: number; moved: boolean; scene: number; place: number; trace: number; off: Point; touch: boolean; lifted: boolean } | null = null;
  /** how near to the dot a press on a place still takes the dot */
  const GRAB = 18;
  /** how long a finger rests on a place before it carries it */
  const HOLD_MS = 350;
  let holding: ReturnType<typeof setTimeout> | undefined;
  /** the place a finger has picked up */
  let lifted = $state(-1);
  onDestroy(() => clearTimeout(holding));

  function pointOf(e: PointerEvent): Point {
    const r = area!.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp(1 - (e.clientY - r.top) / r.height)];
  }
  function down(e: PointerEvent) {
    if (press || !e.isPrimary || e.button !== 0 || !places.length) return;
    e.preventDefault();
    field!.focus({ preventScroll: true });
    field!.setPointerCapture(e.pointerId);
    const mark = (e.target as HTMLElement).closest<HTMLElement>('[data-trace]');
    const trace = mark ? +mark.dataset.trace! : -1;
    if (trace < 0) picked = null;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-place]');
    let place = el ? +el.dataset.place! : -1;
    const [px, py] = pointOf(e);
    if (place >= 0 && at) {
      const r = area!.getBoundingClientRect();
      if (Math.hypot((at[0] - px) * r.width, (at[1] - py) * r.height) < GRAB) place = -1;
    }
    const q = place >= 0 ? places[place] : null;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, scene: q?.scene ?? -1, place, trace, off: q ? [q.x - px, q.y - py] : [0, 0], touch: e.pointerType === 'touch', lifted: false };
    if (!q) return;
    gestures++;
    if (press.touch && press.scene >= 0) {
      holding = setTimeout(() => {
        if (!press || press.moved) return;
        press.lifted = true;
        lifted = press.place;
        navigator.vibrate?.(12);
      }, HOLD_MS);
    }
  }
  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    if (!press.moved) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < (press.touch ? 9 : 5)) return;
      press.moved = true;
      clearTimeout(holding);
      // a finger that did not wait goes with the dot, also when it began on a place
      if (press.touch && !press.lifted) press.place = -1;
    }
    const [x, y] = pointOf(e);
    if (press.place < 0) {
      drag = [x, y];
      walk(x, y, false);
    } else if (press.scene >= 0) {
      const round = (v: number) => Math.round(clamp(v) * 1000) / 1000;
      store.movePlace(press.scene, [round(x + press.off[0]), round(y + press.off[1])], String(gestures));
      if (!dragged.includes(press.scene)) dragged.push(press.scene);
    }
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const was = press;
    press = null;
    drag = null;
    lifted = -1;
    clearTimeout(holding);
    if (e.type === 'pointercancel' || was.moved || was.lifted) return;
    if (was.trace >= 0 && marks[was.trace]) { pickTrace(marks[was.trace]); return; }
    const q = was.place >= 0 ? places[was.place] : null;
    walk(...(q ? ([q.x, q.y] as Point) : pointOf(e)), true);
  }
  function key(e: KeyboardEvent) {
    if (e.target !== field) return;
    const by = e.shiftKey ? 0.1 : 0.025;
    const steps: Record<string, Point> = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] };
    const step = steps[e.key];
    if (step && at) {
      const from: Point = engine.roam.on ? [engine.roam.x, engine.roam.y] : at;
      walk(clamp(from[0] + step[0]), clamp(from[1] + step[1]), false);
    } else if (e.key === 'Enter') placeHere();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // --- the buttons ---
  const noRoom = (n: number) => notify(tl('No room: free {n} more scenes first.', { n }));

  function addNeighbours() {
    if (!around || around.scene < 0) return;
    const names = { bare: tl('Bare'), denser: tl('Denser'), darker: tl('Darker'), contrast: tl('Contrast') };
    const made = neighbours(store.get(), around.scene, Date.now() % 1e6, names);
    if (typeof made === 'number') noRoom(made);
    else if (!made.length) notify(tl('Nothing to change around this place.'));
    else {
      store.addPlaces(made);
      notifyUndo(tl('{n} places around “{name}”', { n: made.length, name: around.name }), store);
    }
  }
  function placeHere() {
    if (on >= 0 || !at) return;
    const made = placeAt(store.get(), places, at, engine.roam.heardTune);
    if (!made) { noRoom(1); return; }
    store.addPlaces([made], made.scene);
    notifyUndo(tl('Place “{name}” made', { name: made.pattern.name }), store);
  }
  function routeForMe() {
    const way = suggestRoute(store.get());
    if (refused(way)) {
      if (way === 'few') notify(tl('Two places are needed: press Neighbours.'));
      else if (typeof way === 'object') noRoom(way.scenes);
      return;
    }
    if (store.setRoute(way, true)) notifyUndo(tl('Route laid: {n} bars', { n: arrBars(way.arr) }), store);
  }
  /** back to where its sound puts it, for a place dragged here */
  function unmove() {
    if (around && around.scene >= 0) store.movePlace(around.scene, null);
  }
  let dragged = $state<number[]>([]);
  const moved = $derived(!!around && dragged.includes(around.scene) && !!project.patterns[around.scene]?.at);

  const pinnable = $derived(project.tracks.flatMap((_, t) => (project.patterns.some((pt) => pt.has[t] && !pt.between) ? [t] : [])));
  function pin(t: number) {
    if (project.tracks[t].pin !== undefined) { store.pinTrack(t, null); return; }
    const scene = around?.state[t] ?? project.patterns.findIndex((pt) => pt.has[t] && !pt.between);
    if (scene < 0) return;
    store.pinTrack(t, scene);
    notifyUndo(tl('{name} is pinned: it stays the same wherever you are', { name: tl(project.tracks[t].name) }), store);
  }

  let soundOpen = $state(false);
  let soundTrack = $state(0);
  const track = $derived(Math.min(soundTrack, project.tracks.length - 1));
</script>

<section class="map" class:compact data-tour="map">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="field" bind:this={field} role="application" tabindex="0" aria-label={tl('Map of the track: arrows move you, Enter makes a place')}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key} oncontextmenu={(e) => e.preventDefault()}>
    <span class="axis top">{tl('brighter')}</span>
    <span class="axis bottom">{tl('darker')}</span>
    <span class="axis left">{tl('sparse')}</span>
    <span class="axis right">{tl('dense')}</span>
    <div class="area" bind:this={area}>
      <svg class="roads" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#each roads as [i, j] (`${i}:${j}`)}<line x1={places[i].x * 100} y1={(1 - places[i].y) * 100} x2={places[j].x * 100} y2={(1 - places[j].y) * 100} />{/each}
      </svg>
      {#each places as q, i (`${q.scene}:${q.state.join()}`)}
        <button class="place" class:here={on === i} class:lifted={lifted === i} data-place={i} style:left="{q.x * 100}%" style:top="{(1 - q.y) * 100}%" style:--glow={shares[i] ?? 0}
          aria-label={tl('Place {name}', { name: q.name })} onclick={(e) => { if (e.detail === 0) walk(q.x, q.y, true); }}>
          <span class="pic"><Cover marks={pictures[i]} /></span>
          <span class="nm">{q.name}</span>
        </button>
      {/each}
      {#each marks as m, i (m.t)}
        <button class="trace" class:on={chosen?.t === m.t} data-trace={i} style:left="{m.at[0] * 100}%" style:top="{(1 - m.at[1]) * 100}%"
          aria-label={tl('Trace {n}: something you left sounding', { n: i + 1 })} title={tl('A trace: something you left sounding')} onclick={(e) => { if (e.detail === 0) pickTrace(m); }}><i aria-hidden="true"></i></button>
      {/each}
      {#if at}<i class="dot" class:held={drag !== null} style:left="{at[0] * 100}%" style:top="{(1 - at[1]) * 100}%" aria-hidden="true"></i>{/if}
    </div>
    {#if !places.length}<p class="none">{tl('No clips yet. Make one in Clips, and it becomes a place here.')}</p>
    {:else if places.length === 1}<p class="none one">{tl('Press Neighbours: four more places stand around this one.')}</p>{/if}
  </div>

  <div class="bar">
    <p class="heard" aria-live="off">{#if heard.length}<b>{tl('Heard')}:</b> {heard.map((h) => `${h.name} ${h.percent} %`).join(', ')}{/if}</p>
    <div class="acts">
      {#if chosen}
        <button onclick={keepTrace}>{tl('Make it a place')}</button>
        <button onclick={() => { traces.drop(chosen.t); picked = null; }}>{tl('Remove the trace')}</button>
      {/if}
      {#if moved}<button onclick={unmove}>{tl('Back by sound')}</button>{/if}
      <button class="take" class:on={recording} aria-pressed={recording} onclick={record} disabled={!recording && !at}>
        <i aria-hidden="true"></i>{recording ? tl('Stop · {n} bars', { n: take?.bars ?? 0 }) : tl('Record the walk')}
      </button>
      <button onclick={addNeighbours} disabled={!around || around.scene < 0}>{tl('Neighbours')}</button>
      <button onclick={placeHere} disabled={on >= 0 || !at}>{tl('Place here')}</button>
      <button onclick={routeForMe} disabled={!places.length}>{tl('Route for me')}</button>
      <label class="glide">
        <span>{tl('Tap flies')}</span>
        <select value={glide.bars} onchange={(e) => setGlide(+e.currentTarget.value)}>
          {#each GLIDES as n (n)}<option value={n}>{n === 1 ? tl('1 bar') : tl('{n} bars', { n })}</option>{/each}
        </select>
      </label>
      {#if compact}<button onclick={() => (soundOpen = true)} aria-haspopup="dialog">{tl('Sound')}</button>{/if}
      <Help article="map" />
    </div>
  </div>

  {#if places.length > 1 && pinnable.length}
    <div class="pins chips" role="group" aria-label={tl('Pin a track')}>
      <span>{tl('Pin')}</span>
      {#each pinnable as t (t)}
        {@const pinned = project.tracks[t].pin !== undefined}
        <button class:on={pinned} aria-pressed={pinned} style:--c={trackColor(project.tracks[t])} onclick={() => pin(t)}><i aria-hidden="true"></i>{tl(project.tracks[t].name)}</button>
      {/each}
    </div>
  {/if}

  <Route {project} {store} {places} bar={playing ? pos.bar : -1} step={pos.step} {onPlayFrom} />
</section>

{#if soundOpen}
  <Sheet title={tl('Sound of this place')} onClose={() => (soundOpen = false)}>
    <PlaceSound {project} {store} here={mapView.here} {track} onTrack={(t) => (soundTrack = t)} macros />
  </Sheet>
{/if}

<style>
  .map { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; }
  /* on a short screen the map gives way first, then the screen scrolls; the rows under it are never squeezed */
  .map > :global(:not(.field)) { flex-shrink: 0; }
  .field { position: relative; flex: 1 1 0; min-height: 300px; container-type: size; background: var(--canvas); border-radius: var(--r-panel); touch-action: none; overflow: hidden; -webkit-touch-callout: none; }
  .field:focus-visible { outline-offset: -2px; }
  .area { position: absolute; inset: 52px 64px 62px; }
  .compact .field { min-height: 220px; }
  .compact .area { inset: 42px 46px 54px; }
  .axis { position: absolute; font-size: var(--fs-caption); color: var(--text-2); pointer-events: none; }
  .axis.top { top: 8px; left: 12px; }
  .axis.bottom { bottom: 8px; left: 12px; }
  .axis.left { bottom: 26px; left: 12px; }
  .axis.right { bottom: 8px; right: 12px; }
  .roads { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  .roads line { stroke: var(--divider); stroke-width: 2; vector-effect: non-scaling-stroke; }
  /* a place glows as much as it is heard; it is sized by the field, so that neighbours do not lie on each other's names */
  .place {
    position: absolute; width: clamp(56px, 11cqw, 112px); height: clamp(28px, 11cqh, 68px); translate: -50% -50%; padding: 4px; min-width: 0; min-height: 0;
    background: var(--surface-1); cursor: grab; overflow: visible;
    opacity: calc(0.66 + 0.34 * var(--glow));
    box-shadow: 0 0 calc(var(--glow) * 30px) color-mix(in srgb, var(--text-1) calc(var(--glow) * 60%), transparent);
  }
  .place.here { opacity: 1; outline: 2px solid var(--text-1); outline-offset: 0; }
  .place.lifted { opacity: 1; scale: 1.15; z-index: 1; cursor: grabbing; }
  /* a trace is a pale ring, easy to hit and easy to look past */
  .trace { position: absolute; width: 32px; height: 32px; min-width: 0; min-height: 0; padding: 0; translate: -50% -50%; display: grid; place-items: center; background: none; z-index: 1; }
  .trace i { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--text-2); background: var(--canvas); opacity: .8; }
  /* the chosen one rings the dot that came back to it */
  .trace.on i { width: 30px; height: 30px; border-color: var(--text-1); background: transparent; opacity: 1; }
  .pic { display: block; width: 100%; height: 100%; pointer-events: none; }
  .nm { position: absolute; top: calc(100% + 2px); left: 50%; translate: -50% 0; max-width: calc(100% + 32px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-caption); line-height: 1.2; color: var(--text-1); pointer-events: none; }
  .dot { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; background: var(--now); box-shadow: 0 0 20px var(--now), 0 0 0 3px var(--canvas); pointer-events: none; transition: left .11s linear, top .11s linear; z-index: 2; }
  .dot.held { transition: none; }
  .none { position: absolute; inset: auto 16px 40px; margin: 0; text-align: center; color: var(--text-2); font-size: var(--fs-body); pointer-events: none; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
  .heard { flex: 1 1 14ch; min-width: 0; min-height: var(--ctl); margin: 0; padding: 0 4px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: var(--fs-label); color: var(--text-2); }
  .heard b { color: var(--text-1); font-weight: 600; }
  .acts { display: flex; flex-wrap: wrap; gap: 4px; }
  .compact .acts { flex: 1 1 100%; }
  .compact .acts button { flex: 1 1 auto; min-height: 44px; }
  .glide { display: flex; align-items: center; gap: 6px; font-size: var(--fs-label); color: var(--text-2); white-space: nowrap; }
  .compact .glide { flex: 1 1 auto; justify-content: center; }
  .compact .glide select { min-height: 44px; }
  .take i { display: inline-block; width: 9px; height: 9px; margin-right: 6px; border-radius: 50%; background: var(--record); }
  .take.on i { border-radius: 2px; }
  .pins { align-items: center; }
  .pins > span { flex: none; font-size: var(--fs-label); color: var(--text-2); padding: 0 4px; }
  .pins i { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--c); }
  .pins button.on i { box-shadow: 0 0 0 2px var(--on-text); }
  @media (orientation: landscape) and (max-height: 500px) {
    .field { min-height: 200px; }
    .area { inset: 30px 46px 42px; }
  }
  @media (prefers-reduced-motion: reduce) { .dot { transition: none; } }
</style>
