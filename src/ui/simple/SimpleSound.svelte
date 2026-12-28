<script lang="ts">
  import { kitTracks } from '../../tracks';
  import { onDestroy, untrack } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import type { Performer } from '../../live/perform';
  import { isSampled, MACROS, type Project, type SoundParams } from '../../model';
  import { dbToFader, faderToDb, formatDb, snapDb } from '../../mixer';
  import Knob from './Knob.svelte';
  import SynthPanel from '../SynthPanel.svelte';
  import { KITS, macroDefaults, shelvesOf, type UserPreset } from '../../presets';
  import { drumTracks, isDrum, noteLabel, padNotes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import { applyUserSound } from '../ownsound';
  import { notify } from '../toast.svelte';
  import KindIcon from './KindIcon.svelte';
  import { trackColor } from '../color';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    performer: Performer;
    col: Column;
    userPresets: UserPreset[];
    /** the folded drums open on this one; without it, on the kits */
    track?: number;
    /** the full sound page: macros, effects, evolve, sampler */
    onMore: (track: number) => void;
  }
  let { project, store, engine, performer, col, track, userPresets, onMore }: Props = $props();

  /** the folded drums: a row of them on top says whose sound this is */
  const whole = $derived(col.kind === 'beat');
  let chosen = $state(untrack(() => track ?? -1));
  const first = $derived(col.tracks.includes(chosen) ? chosen : col.tracks[0]);
  const kind = $derived(project.tracks[first].kind);
  const drum = $derived(isDrum(kind));
  let query = $state('');
  let tab = $state<'presets' | 'knobs' | 'synth' | 'kits'>(untrack(() => (col.kind === 'beat' && track === undefined ? 'kits' : 'presets')));
  function choose(t: number) {
    chosen = t;
    query = '';
    if (tab === 'kits') tab = 'presets';
    void engine.audition(t, []);
  }

  /** a track that plays a sample has no synth to show */
  const synth = $derived(kind !== 'sampler' && !isSampled(project.tracks[first]));
  $effect(() => { if (tab === 'synth' && !synth) tab = 'knobs'; });

  interface Item { id: string; name: string; shelf?: string; user?: UserPreset }
  const items = $derived.by<Item[]>(() => {
    const base: Item[] = tab === 'kits'
      ? KITS.map((k) => ({ id: k.id, name: k.name }))
      : [...shelvesOf(kind).flatMap((s) => s.presets.map((p) => ({ id: p.id, name: p.name, shelf: s.label && tl(s.label) }))), ...userPresets.filter((u) => u.kind === kind).map((u) => ({ id: `u:${u.id}`, name: u.name, shelf: tl('Mine'), user: u }))];
    const q = query.trim().toLowerCase();
    return q ? base.filter((i) => `${i.name} ${i.shelf ?? ''}`.toLowerCase().includes(q)) : base;
  });
  /** the kit every drum of it is on; '' when they differ */
  const kitNow = $derived.by(() => {
    const on = kitTracks(project.tracks).map((t) => project.tracks[t]);
    return on.length && on.every((t) => t.preset === on[0].preset && !t.patch && !isSampled(t)) ? on[0].preset : '';
  });
  const current = $derived(
    tab === 'kits' ? kitNow
      : project.tracks[first].preset,
  );
  const isSel = (i: Item) => !i.user && i.id === current && (tab === 'kits' || (!project.tracks[first].patch && !isSampled(project.tracks[first])));

  async function pick(i: Item) {
    if (tab === 'kits') {
      store.applyKit(i.id);
      void engine.audition(kitTracks(project.tracks)[0], []);
      return;
    }
    if (i.user) { if (!(await applyUserSound(store, engine, first, i.user))) { notify(tl('The audio of this sound is not in this browser any more.')); return; } }
    else store.setPreset(first, i.id);
    void engine.audition(first, padNotes(project, first, 4));
  }

  // pads to hear the sound: this drum first and the rest of the kit, notes of the key on a synth, slices on audio
  interface Pad { track: number; notes: number[]; label: string }
  const pads = $derived.by<Pad[]>(() => {
    if (whole) return col.tracks.map((t) => ({ track: t, notes: [], label: tl(project.tracks[t].name) }));
    if (drum) return [first, ...drumTracks(project).filter((t) => t !== first)].map((t) => ({ track: t, notes: [], label: tl(project.tracks[t].name) }));
    if (kind === 'sampler') return Array.from({ length: Math.max(1, project.tracks[first].slices) }, (_, i) => ({ track: first, notes: [i], label: String(i + 1) }));
    return Array.from({ length: 16 }, (_, i) => { const notes = padNotes(project, first, i); return { track: first, notes, label: notes.length ? noteLabel(notes[0]) : '' }; });
  });
  // bottom-left is the lowest, like a pad controller
  const upward = $derived(!drum && pads.length > 4);
  const ordered = $derived.by(() => {
    if (!upward) return pads;
    const rows: Pad[][] = [];
    for (let i = 0; i < pads.length; i += 4) rows.push(pads.slice(i, i + 4));
    return rows.reverse().flat();
  });
  let lit = $state(-1);
  function press(e: PointerEvent, p: Pad, i: number) {
    e.preventDefault();
    performer.down(`ptr:${e.pointerId}`, p.track, p.notes.length ? p.notes : undefined);
    flash(i);
  }
  const lift = (e: PointerEvent) => performer.up(`ptr:${e.pointerId}`);
  onDestroy(() => performer.upAll('ptr:'));
  // keyboard / switch access: a click with no pointer
  function hit(p: Pad, i: number) {
    performer.hit(p.track, p.notes.length ? p.notes : undefined);
    flash(i);
  }
  function flash(i: number) {
    lit = i;
    setTimeout(() => { if (lit === i) lit = -1; }, 140);
  }
  // the sound that is on is in sight when a list opens
  let list: HTMLUListElement | undefined = $state();
  $effect(() => {
    void first;
    if (tab === 'presets' || tab === 'kits') list?.querySelector('.cur')?.scrollIntoView?.({ block: 'center' });
  });
  const color = $derived(trackColor(tab === 'kits' ? col : project.tracks[first]));

  // --- knobs: the sound's macros and the track's mix ---
  interface K { id: string; label: string; value: number; min: number; max: number; step: number; reset: number; origin?: number; format: (v: number) => string; set: (v: number) => void }
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const panTxt = (v: number) => (Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`);
  function knobsOf(t: number): K[] {
    const tr = project.tracks[t];
    const macro: K[] = MACROS[tr.kind].map((m) => ({
      id: m.key, label: tl(m.label), value: tr.params[m.key], min: m.min, max: m.max, step: m.step,
      reset: macroDefaults(tr)[m.key], origin: m.key === 'tune' ? 0 : undefined,
      format: m.key === 'tune' ? (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}` : pct,
      set: (v: number) => store.setParam(t, m.key as keyof SoundParams, v),
    }));
    const vol: K = {
      id: 'vol', label: tl('Volume'), value: dbToFader(tr.vol), min: 0, max: 1, step: 0.005, reset: dbToFader(0),
      format: (f: number) => formatDb(faderToDb(f)), set: (f: number) => store.setMix(t, 'vol', snapDb(faderToDb(f))),
    };
    return [
      ...macro, vol,
      { id: 'pan', label: tl('Pan'), value: tr.pan, min: -1, max: 1, step: 0.02, reset: 0, origin: 0, format: panTxt, set: (v: number) => store.setMix(t, 'pan', v) },
      { id: 'a', label: tl('Delay'), value: tr.sendA, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setMix(t, 'sendA', v) },
      { id: 'b', label: tl('Reverb'), value: tr.sendB, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setMix(t, 'sendB', v) },
      { id: 'duck', label: tl('Sidechain'), value: tr.duck, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setDuck(t, v) },
    ];
  }
  const knobs = $derived(knobsOf(first));
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} />

<div class="sound" style:--c={color}>
  {#if whole}
    <div class="drums" role="group" aria-label={tl('Drums')}>
      {#each col.tracks as t (t)}
        {@const on = tab !== 'kits' && t === first}
        <button class:cur={on} aria-pressed={on} style:--c={trackColor(project.tracks[t])} onclick={() => choose(t)}>
          <KindIcon kind={project.tracks[t].kind} preset={project.tracks[t].preset} size={20} /><small>{tl(project.tracks[t].name)}</small>
        </button>
      {/each}
    </div>
  {/if}
  <div class="tabs" role="tablist" aria-label={tl('Sound')}>
    <button role="tab" aria-selected={tab === 'presets'} class:cur={tab === 'presets'} onclick={() => (tab = 'presets')}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>{tl('Presets')}
    </button>
    <button role="tab" aria-selected={tab === 'knobs'} class:cur={tab === 'knobs'} onclick={() => (tab = 'knobs')}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 18.5a8 8 0 1 1 10 0M12 12l3-4" /></svg>{tl('Knobs')}
    </button>
    {#if synth}
      <button role="tab" aria-selected={tab === 'synth'} class:cur={tab === 'synth'} onclick={() => (tab = 'synth')}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 12c2.5-9 5-9 7.5 0s5 9 7.5 0 2-4 3-5" /></svg>{tl('Synth')}
      </button>
    {/if}
    {#if drum}
      <button role="tab" aria-selected={tab === 'kits'} class:cur={tab === 'kits'} onclick={() => (tab = 'kits')}><KindIcon kind="beat" size={20} />{tl('Kits')}</button>
    {/if}
  </div>

  {#if tab === 'synth'}
    <div class="synth"><SynthPanel {project} {store} {engine} index={first} /></div>
  {:else if tab === 'knobs'}
    <div class="knobs">
      {#key first}
        <div class="kgrid">
          {#each knobs as k (k.id)}
            <Knob label={k.label} value={k.value} min={k.min} max={k.max} step={k.step} reset={k.reset} origin={k.origin} format={k.format} {color} onChange={k.set} />
          {/each}
        </div>
      {/key}
      <button class="more" onclick={() => onMore(first)}>{tl('Effects, Evolve, sampler')} ›</button>
    </div>
  {:else}
  <label class="search">
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20" /></svg>
    <input type="search" placeholder={tl('Search')} bind:value={query} aria-label={tl('Search sounds')} />
  </label>

  <ul class="list" bind:this={list} aria-label={tab === 'kits' ? tl('Drum kits') : tl('Sounds')}>
    {#each items as i, n (i.id)}
      {#if i.shelf && i.shelf !== items[n - 1]?.shelf}<li class="shelf">{i.shelf}</li>{/if}
      <li>
        <button class:cur={isSel(i)} aria-pressed={isSel(i)} onclick={() => pick(i)}>
          <KindIcon kind={tab === 'kits' ? 'beat' : kind} preset={i.id} size={22} />
          <span>{i.name}</span>
          {#if i.user}<small>{tl('Mine')}</small>{/if}
        </button>
      </li>
    {:else}
      <li class="none">{tl('Nothing found')}</li>
    {/each}
    <li><button class="more" onclick={() => onMore(first)}>{tl('Fine-tune: knobs, effects, Evolve')} ›</button></li>
  </ul>
  {/if}

  <div class="pads" class:few={pads.length <= 4} class:upward class:low={tab === 'knobs' || tab === 'synth' || kind !== 'sampler'} style:--n={drum && [5, 6, 9].includes(pads.length) ? 3 : Math.min(4, pads.length)} style:--wide={Math.min(8, pads.length)}>
    {#each ordered as p, i}
      <button class="pad" class:lit={lit === i} onpointerdown={(e) => press(e, p, i)} onpointerleave={lift} oncontextmenu={(e) => e.preventDefault()} onclick={(e) => { if (e.detail === 0) hit(p, i); }} aria-label={p.label || tl('Pad {n}', { n: i + 1 })}>
        {#if p.label}<span>{p.label}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .sound { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; container-type: inline-size; }
  .drums { flex: 0 0 auto; display: flex; overflow-x: auto; scrollbar-width: none; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .drums button { flex: 1 0 54px; min-width: 0; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 0 2px; border: 0; border-radius: 0; background: transparent; color: var(--c); }
  .drums small { max-width: 100%; font-size: var(--fs-caption); line-height: 1.05; letter-spacing: -.02em; text-align: center; color: var(--text-2); }
  .drums .cur { background: var(--surface-3); }
  .drums .cur small { color: var(--text-1); font-weight: 600; }
  .tabs { display: flex; flex: 0 0 auto; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .tabs button { flex: 1; min-height: 52px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 0; background: transparent; color: var(--text-2); }
  .tabs button + button { border-left: 1px solid var(--surface-0); }
  .tabs button.cur { color: var(--c); background: var(--surface-0); }
  .tabs svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .knobs { flex: 1 1 0; overflow: auto; min-height: 120px; background: var(--canvas); padding: 12px 6px; display: flex; flex-direction: column; gap: 10px; }
  /* the panel is long: it scrolls, and the pads give it the room of two rows */
  .synth { flex: 1 1 0; overflow: auto; min-height: 120px; padding: 8px; }
  .sound:has(.synth) .pads:not(.few) .pad:nth-last-child(n + 9) { display: none; }
  .sound:has(.synth) .pad { aspect-ratio: auto; min-height: 0; height: 52px; }
  /* four tabs on a narrow phone: words only */
  @media (max-width: 480px) { .tabs:has(> :nth-child(4)) :global(svg) { display: none; } }
  .kgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px 4px; }
  .knobs .more { margin-top: auto; min-height: 44px; background: transparent; color: var(--text-2); }
  .search { display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 52px; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); color: var(--text-2); }
  .search svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .search input { flex: 1; min-height: 44px; border: 0; background: transparent; font-size: var(--fs-title); outline: none; user-select: text; -webkit-user-select: text; }
  .list { list-style: none; margin: 0; padding: 0; flex: 1 1 0; overflow: auto; min-height: 120px; }
  .list button { width: 100%; min-height: 60px; display: flex; align-items: center; gap: 14px; padding: 0 18px; border: 0; border-radius: 0; border-bottom: 1px solid var(--surface-1); background: var(--surface-0); color: var(--text-1); font-size: var(--fs-title); text-align: left; }
  .list button span { flex: 1; }
  .list button small { color: var(--text-2); font-size: var(--fs-caption); }
  .list button.cur { color: var(--c); background: var(--surface-1); font-weight: 600; }
  .list .more { color: var(--text-2); justify-content: center; }
  .shelf { padding: 14px 18px 6px; color: var(--text-2); font-size: var(--fs-label); background: var(--surface-0); }
  .none { padding: 18px; color: var(--text-2); }
  .pads { flex: 0 0 auto; display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 2px; background: var(--surface-0); padding: 2px 0 0; }
  .pad { aspect-ratio: 1 / 0.7; border: 0; border-radius: 0; color: var(--text-2); font-size: var(--fs-label); touch-action: none; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
  .few .pad { aspect-ratio: auto; min-height: 120px; }
  .pad.lit, .pad:active { background: var(--c); color: var(--on-track); }
  /* a wide pane, as on a tablet: the pads stay a finger high and the list keeps the rest */
  @container (min-width: 600px) {
    .pad { aspect-ratio: auto; height: 64px; }
    .few .pad { min-height: 96px; }
    /* upright, the pane is the lower half of the screen */
    @media (orientation: portrait) { .pad { height: 52px; } }
  }
  /* a short screen gives the room to the knobs and the list: the two lower rows of pads stay */
  @media (max-height: 700px) {
    .low .pad:nth-last-child(n + 9) { display: none; }
    .knobs { padding: 8px 6px; gap: 4px; }
    .kgrid { row-gap: 8px; }
  }
  /* sideways there are ~350 px: slimmer bars and one row of pads (eight notes) leave room for the list */
  @media (orientation: landscape) and (max-height: 500px) {
    .tabs button, .search { min-height: 44px; }
    .list button { min-height: 52px; }
    .pads { max-height: 62px; overflow: hidden; }
    .pads:not(.few) { grid-template-columns: repeat(var(--wide), minmax(0, 1fr)); }
    /* two rows become one: the lower row, which comes last, stands first, so the notes still go up from the left */
    .upward .pad:nth-last-child(-n + 4) { order: -1; }
    .upward .pad:nth-last-child(n + 9) { display: none; }
    .pad, .few .pad { aspect-ratio: auto; min-height: 0; height: 60px; }
  }
</style>
