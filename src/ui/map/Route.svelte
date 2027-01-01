<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import { arrBars } from '../../arrangement';
  import { type Place, RIDE_BARS, RIDES, rideIn, stateOf } from '../../map';
  import type { Project, RideOrder, RideShape } from '../../model';
  import { insertScene, movePart, type Part, type PartError, partEnd, parts, removePart, resizePart, type SongEdit, stepBars } from '../../parts';
  import { dropRide, refused, type RouteNo, setRide } from '../../rides';
  import type { Store } from '../../store/store';
  import Icon from '../Icon.svelte';
  import Sheet from '../Sheet.svelte';
  import { trackColor } from '../color';
  import { notify, notifyUndo } from '../toast.svelte';

  /** The song as a way over the places: the same one the Song screen has. Places one after another, rides drawn as slopes. */
  interface Props {
    project: Project;
    store: Store;
    places: Place[];
    /** the bar of the song that plays, -1 when it does not */
    bar: number;
    step: number;
    onPlayFrom: (bar: number) => void;
    /** the part whose tools are open */
    picked?: number | null;
    /** under a map that fills the screen: one line, its tools lie over the map */
    compact?: boolean;
    /** the song part by part, on a screen of its own */
    onSong?: () => void;
    /** lay a route; offered here while there is none */
    onRoute?: () => void;
  }
  let { project, store, places, bar, step, onPlayFrom, picked = $bindable(null), compact = false, onSong, onRoute }: Props = $props();

  const list = $derived(parts(project));
  const total = $derived(arrBars(project.arr));
  const rides = $derived(list.map((x) => rideIn(project, x)));
  const nameOf = (x: Part) => x.label ?? (x.scene < 0 ? tl('Silence') : (project.patterns[x.scene]?.name ?? ''));
  const playingPart = $derived(list.findIndex((x) => bar >= x.start && bar < partEnd(x)));

  const sel = $derived(picked !== null && picked < list.length ? picked : null);
  // the part went away (Undo): nothing is open any more
  $effect(() => { if (picked !== null && picked >= list.length) picked = null; });
  /** the part before the ride that the tools are about: a chosen ride itself, or the one that leaves the chosen part */
  const from = $derived(sel === null ? null : rides[sel] !== null ? sel - 1 : sel);
  const ridePart = $derived(from !== null && from >= 0 && from + 1 < list.length && rides[from + 1] !== null ? from + 1 : null);
  /** a part to ride to: the next one that is a place */
  const canRide = $derived(from !== null && from >= 0 && (ridePart !== null ? ridePart + 1 < list.length : from + 1 < list.length));
  const rideNow = $derived(ridePart === null ? null : project.patterns[rides[ridePart]!]?.between ?? null);
  let shape = $state<RideShape>('even');
  $effect(() => { shape = rideNow?.shape ?? 'even'; });
  /** the tracks that are not the same at both ends of the ride: theirs is the way it can be put in order */
  const changing = $derived.by(() => {
    if (!rideNow) return [];
    const a = stateOf(project, rideNow.a), b = stateOf(project, rideNow.b);
    return project.tracks.flatMap((_, t) => (a[t] !== b[t] ? [t] : []));
  });
  type Turn = 'first' | 'with' | 'last';
  const turnOf = (t: number): Turn => (rideNow?.first?.includes(t) ? 'first' : rideNow?.last?.includes(t) ? 'last' : 'with');
  const TURNS: Record<Turn, string> = { with: 'with the others', first: 'first', last: 'last' };
  const NEXT: Record<Turn, Turn> = { with: 'first', first: 'last', last: 'with' };
  function turn(t: number) {
    if (!rideNow || ridePart === null) return;
    const to = NEXT[turnOf(t)];
    const without = (list?: number[]) => (list ?? []).filter((x) => x !== t);
    ride(list[ridePart].bars, shape, {
      first: to === 'first' ? [...without(rideNow.first), t] : without(rideNow.first),
      last: to === 'last' ? [...without(rideNow.last), t] : without(rideNow.last),
    });
  }
  /** bars the two parts have together: a ride must be shorter */
  const room = $derived(from === null || from < 0 ? 0 : list[from].bars + (ridePart === null ? 0 : list[ridePart].bars));

  function say(e: PartError | RouteNo) {
    if (e === 'full') notify(tl('No room: a song is at most 160 bars.'));
    else if (e === 'last') notify(tl('A song cannot end in silence. Remove the whole part instead.'));
    else if (e === 'empty') notify(tl('There is no clip here yet.'));
    else if (e === 'short') notify(tl('The part is too short for this transition.'));
    else if (typeof e === 'object') notify(tl('No room: free {n} more scenes first.', { n: e.scenes }));
  }
  function write(r: SongEdit | PartError, removes = false): boolean {
    if (typeof r === 'string') { say(r); return false; }
    return store.arrSetSong(r, removes);
  }
  function ride(bars: number, as: RideShape, order: RideOrder = rideNow ?? {}) {
    if (from === null || from < 0) return;
    const p = store.get();
    const next = bars ? setRide(p, from, bars, as, order) : dropRide(p, from + 1);
    if (refused(next)) say(next);
    else { store.setRoute(next); picked = from; }
  }
  function setShape(as: RideShape) {
    shape = as;
    if (ridePart !== null) ride(list[ridePart].bars, as);
  }
  function resize(i: number, dir: 1 | -1) {
    write(resizePart(store.get(), i, stepBars(list[i].bars, dir)));
  }
  /** one place earlier or later: a ride is passed over with its place */
  function shift(i: number, dir: 1 | -1) {
    let to = i + dir;
    while (to >= 0 && to < list.length && rides[to] !== null) to += dir;
    if (to < 0 || to >= list.length) return;
    if (write(movePart(store.get(), i, to, tl('Silence')))) picked = null;
  }
  function remove(i: number) {
    const name = nameOf(list[i]);
    if (!write(removePart(store.get(), i), true)) return;
    picked = null;
    notifyUndo(tl('“{name}” removed', { name }), store);
  }

  let adding = $state(false);
  const choices = $derived(places.filter((q) => q.scene >= 0));
  function add(scene: number) {
    adding = false;
    const at = sel === null ? total : partEnd(list[sel]);
    write(insertScene(store.get(), scene, at));
  }
</script>

<div class="route" class:compact>
  <div class="way">
  {#if compact && total}<button class="end" onclick={() => onPlayFrom(0)} aria-label={tl('Play the song from the start')}><Icon name="play" size={18} /></button>{/if}
  <div class="line" role="group" aria-label={tl('The route')}>
    {#each list as x, i (i)}
      {@const r = rides[i]}
      {#if r !== null}
        <button class="part ride" class:cur={sel === i} style:flex="{x.bars} 0 44px" aria-pressed={sel === i}
          aria-label={tl('Transition, {bars} bars', { bars: x.bars })} onclick={() => (picked = sel === i ? null : i)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={project.patterns[r]?.between?.shape === 'late' ? 'M0 100C60 100 85 70 100 0V100Z' : project.patterns[r]?.between?.shape === 'drop' ? 'M0 100L80 20V100L86 100V0H100V100Z' : 'M0 100L100 0V100Z'} /></svg>
          <span class="bars">{x.bars}</span>
          {#if playingPart === i}<i class="prog" style:width="{((bar - x.start + Math.max(0, step + 1) / 16) / x.bars) * 100}%"></i>{/if}
        </button>
      {:else}
        <button class="part" class:cur={sel === i} class:now={playingPart === i} style:flex="{x.bars} 0 84px" aria-pressed={sel === i}
          aria-label={tl('Part {n}: {name}, {bars} bars', { n: i + 1, name: nameOf(x), bars: x.bars })} onclick={() => (picked = sel === i ? null : i)}>
          <span class="name">{nameOf(x)}</span><span class="bars">{x.bars}</span>
          {#if playingPart === i}<i class="prog" style:width="{((bar - x.start + Math.max(0, step + 1) / 16) / x.bars) * 100}%"></i>{/if}
        </button>
      {/if}
    {/each}
    {#if !list.length && onRoute}<button class="first" disabled={!places.length} onclick={onRoute}>{tl('Route for me')}</button>
    {:else if !list.length}<p class="none">{tl('No route yet: press Route for me, or add places one by one.')}</p>{/if}
    {#if choices.length}<button class="plus" aria-haspopup="dialog" onclick={() => (adding = true)}>+ {tl('Place')}</button>{/if}
    {#if total}<span class="total">{tl('{n} bars', { n: total })}</span>{/if}
  </div>
  {#if onSong}<button class="end word" onclick={onSong}>{tl('Song')}</button>{/if}
  </div>

  {#if sel !== null}
    {@const x = list[sel]}
    <div class="tools" role="group" aria-label={nameOf(x)}>
      <button class="ic" onclick={() => onPlayFrom(x.start)} aria-label={tl('Play from here')}><Icon name="play" size={16} /></button>
      {#if rides[sel] === null}
        <span class="size" role="group" aria-label={tl('Length')}>
          <button disabled={x.bars <= 1} onclick={() => resize(sel!, -1)} aria-label={tl('Shorter')}>−</button>
          <output>{x.bars}</output>
          <button onclick={() => resize(sel!, 1)} aria-label={tl('Longer')}>+</button>
        </span>
        <button class="ic" disabled={sel === 0} onclick={() => shift(sel!, -1)} aria-label={tl('Move earlier')}><Icon name="left" size={16} /></button>
        <button class="ic" disabled={sel === list.length - 1} onclick={() => shift(sel!, 1)} aria-label={tl('Move later')}><Icon name="right" size={16} /></button>
        <button class="danger" onclick={() => remove(sel!)}>{tl('Remove')}</button>
      {/if}
      {#if canRide}
        <span class="lbl">{tl('Transition')}</span>
        <div class="seg" role="group" aria-label={tl('Bars of the transition')}>
          <button class:sel={ridePart === null} aria-pressed={ridePart === null} onclick={() => { if (ridePart !== null) ride(0, shape); }}>{tl('None')}</button>
          {#each RIDE_BARS as n (n)}
            {@const cur = ridePart !== null && list[ridePart].bars === n}
            <button class:sel={cur} aria-pressed={cur} disabled={room <= n} onclick={() => ride(n, shape)}>{n}</button>
          {/each}
        </div>
        <div class="seg" role="group" aria-label={tl('Shape of the transition')}>
          {#each Object.entries(RIDES) as [id, r] (id)}
            <button class:sel={shape === id} aria-pressed={shape === id} title={tl(r.about)} onclick={() => setShape(id as RideShape)}>{tl(r.label)}</button>
          {/each}
        </div>
      {/if}
      {#if changing.length > 1}
        <div class="order chips" role="group" aria-label={tl('Who comes when')}>
          <span class="lbl">{tl('Order')}</span>
          {#each changing as t (t)}
            {@const when = turnOf(t)}
            <button class={when} style:--c={trackColor(project.tracks[t])} title={tl('Tap: first, last, or with the others')}
              aria-label={tl('{name}: {when}', { name: tl(project.tracks[t].name), when: tl(TURNS[when]) })} onclick={() => turn(t)}>
              <i aria-hidden="true"></i>{tl(project.tracks[t].name)}{#if when !== 'with'}<small>{tl(TURNS[when])}</small>{/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

{#if adding}
  <Sheet title={sel === null ? tl('Add to the end') : tl('Add after “{name}”', { name: nameOf(list[sel]) })} onClose={() => (adding = false)}>
    {#each choices as q (q.scene)}
      <button class="mi" onclick={() => add(q.scene)}>{q.name}</button>
    {/each}
  </Sheet>
{/if}

<style>
  .route { flex: none; display: flex; flex-direction: column; gap: 4px; }
  .way { display: flex; gap: 4px; min-width: 0; }
  .line { flex: 1 1 0; min-width: 0; display: flex; align-items: stretch; gap: 2px; overflow-x: auto; min-height: 48px; padding: 2px; border-radius: var(--r-panel); background: var(--well); scrollbar-width: thin; }
  .part { position: relative; flex: 0 0 auto; min-width: 44px; min-height: 44px; overflow: hidden; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 0; padding: 0 6px; background: var(--surface-2); }
  .part.cur { outline: 2px solid var(--text-1); outline-offset: -2px; }
  .name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-label); font-weight: 600; }
  .bars { font-size: var(--fs-caption); color: var(--text-2); }
  .ride { align-items: center; background: var(--surface-1); }
  .ride svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .ride path { fill: color-mix(in srgb, var(--text-2) 34%, transparent); }
  .ride .bars { position: relative; color: var(--text-1); }
  .prog { position: absolute; left: 0; bottom: 0; height: 4px; background: var(--now); }
  .plus { flex: 0 0 auto; min-height: 44px; background: transparent; color: var(--text-2); white-space: nowrap; }
  .total { flex: 0 0 auto; align-self: center; margin-left: auto; padding: 0 8px; font-size: var(--fs-label); color: var(--text-2); white-space: nowrap; }
  .none { margin: 0; align-self: center; padding: 0 8px; font-size: var(--fs-label); color: var(--text-2); }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .size { display: flex; align-items: center; }
  .size output { min-width: 24px; text-align: center; }
  .lbl { font-size: var(--fs-label); color: var(--text-2); padding: 0 4px 0 8px; }
  .tools .seg button { min-width: 36px; padding: 0 10px; }
  .order { flex: 1 1 100%; align-items: center; }
  .order i { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--c); }
  .order small { margin-left: 6px; font-size: var(--fs-caption); color: var(--text-2); }
  .order .first, .order .last { outline: 1px solid var(--text-2); outline-offset: -1px; }
  .compact { position: relative; padding: 4px 4px 4px; background: var(--surface-0); }
  .compact .line { scrollbar-width: none; }
  .compact .line::-webkit-scrollbar { display: none; }
  .end { flex: 0 0 auto; min-width: 44px; padding: 0; display: grid; place-items: center; background: transparent; }
  .end.word { padding: 0 10px; }
  .compact .tools { position: absolute; left: 8px; right: 8px; bottom: calc(100% + 8px); z-index: 4; max-height: 50dvh; overflow-y: auto; padding: 8px; border-radius: var(--r-panel); background: var(--surface-2); --key: var(--surface-3); box-shadow: 0 6px 24px rgba(0, 0, 0, .45); }
  .compact .tools button { min-height: 44px; }
  .compact .tools .seg button { flex: 1 1 auto; }
  .first { flex: 0 0 auto; min-height: 44px; background: var(--surface-2); white-space: nowrap; }
  .mi { display: flex; align-items: center; min-height: 48px; text-align: left; }
</style>
