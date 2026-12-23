<script lang="ts">
  import { kitTracks } from '../../tracks';
  import { onDestroy } from 'svelte';
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import type { Performer } from '../../live/perform';
  import { MACROS, type Project, type SoundParams } from '../../model';
  import { dbToFader, faderToDb, formatDb, snapDb } from '../../mixer';
  import Knob from './Knob.svelte';
  import { KITS, macroDefaults, PRESETS, type UserPreset } from '../../presets';
  import { noteLabel, padNotes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import KindIcon from './KindIcon.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    performer: Performer;
    col: Column;
    /** open on this drum's knobs */
    track?: number;
    userPresets: UserPreset[];
    /** the full sound page: macros, effects, evolve, sampler */
    onMore: () => void;
  }
  let { project, store, engine, performer, col, track, userPresets, onMore }: Props = $props();

  const first = $derived(col.tracks[0]);
  const kind = $derived(project.tracks[first].kind);
  let query = $state('');

  interface Item { id: string; name: string; user?: UserPreset }
  const items = $derived.by<Item[]>(() => {
    const base: Item[] = col.kind === 'beat'
      ? KITS.map((k) => ({ id: k.id, name: k.name }))
      : [...PRESETS[kind].map((p) => ({ id: p.id, name: p.name })), ...userPresets.filter((u) => u.kind === kind).map((u) => ({ id: `u:${u.id}`, name: u.name, user: u }))];
    const q = query.trim().toLowerCase();
    return q ? base.filter((i) => i.name.toLowerCase().includes(q)) : base;
  });
  const current = $derived(
    col.kind === 'beat'
      ? (kitTracks(project.tracks).every((t) => project.tracks[t].preset === project.tracks[first].preset && !project.tracks[t].patch) ? project.tracks[first].preset : '')
      : project.tracks[first].preset,
  );
  const isSel = (i: Item) => !i.user && i.id === current && !project.tracks[first].patch;

  function pick(i: Item) {
    if (col.kind === 'beat') {
      store.applyKit(i.id);
      void engine.audition(col.tracks[0], []);
      return;
    }
    if (i.user) store.applySound(first, i.user);
    else store.setPreset(first, i.id);
    void engine.audition(first, padNotes(project, first, 4));
  }

  // pads to hear the sound: one per drum on the beat, notes of the key on a synth, slices on audio
  interface Pad { track: number; notes: number[]; label: string }
  const pads = $derived.by<Pad[]>(() => {
    if (col.kind === 'beat') return col.tracks.map((t) => ({ track: t, notes: [], label: project.tracks[t].name }));
    if (kind === 'sampler') return Array.from({ length: Math.max(1, project.tracks[first].slices) }, (_, i) => ({ track: first, notes: [i], label: String(i + 1) }));
    return Array.from({ length: 16 }, (_, i) => { const notes = padNotes(project, first, i); return { track: first, notes, label: notes.length ? noteLabel(notes[0]) : '' }; });
  });
  // bottom-left is the lowest, like a pad controller
  const ordered = $derived.by(() => {
    if (pads.length <= 4) return pads;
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
  const color = $derived(`var(--clip-${col.color % 14})`);

  // --- knobs: the sound's macros and the track's mix, a row of four per drum on the beat ---
  // svelte-ignore state_referenced_locally
  let tab = $state<'presets' | 'knobs'>(track === undefined ? 'presets' : 'knobs');
  interface K { id: string; label: string; value: number; min: number; max: number; step: number; reset: number; origin?: number; format: (v: number) => string; set: (v: number) => void }
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const panTxt = (v: number) => (Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`);
  function knobsOf(t: number, withSends: boolean): K[] {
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
    if (!withSends) return [vol, ...macro];
    return [
      ...macro, vol,
      { id: 'pan', label: tl('Pan'), value: tr.pan, min: -1, max: 1, step: 0.02, reset: 0, origin: 0, format: panTxt, set: (v: number) => store.setMix(t, 'pan', v) },
      { id: 'a', label: tl('Delay'), value: tr.sendA, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setMix(t, 'sendA', v) },
      { id: 'b', label: tl('Reverb'), value: tr.sendB, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setMix(t, 'sendB', v) },
      { id: 'duck', label: tl('Sidechain'), value: tr.duck, min: 0, max: 1, step: 0.01, reset: 0, format: pct, set: (v: number) => store.setDuck(t, v) },
    ];
  }
  // on the beat one drum at a time: its four knobs fit the screen, so nothing has to be scrolled past a dial
  // svelte-ignore state_referenced_locally
  let drum = $state(track === undefined ? 0 : Math.max(0, col.tracks.indexOf(track)));
  const knobTrack = $derived(col.kind === 'beat' ? (col.tracks[drum] ?? first) : first);
  const knobs = $derived(knobsOf(knobTrack, col.kind !== 'beat'));
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} />

<div class="sound" style:--c={color}>
  <div class="tabs" role="tablist" aria-label={tl('Sound')}>
    <button role="tab" aria-selected={tab === 'presets'} class:sel={tab === 'presets'} onclick={() => (tab = 'presets')}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>{col.kind === 'beat' ? tl('Kits') : tl('Presets')}
    </button>
    <button role="tab" aria-selected={tab === 'knobs'} class:sel={tab === 'knobs'} onclick={() => (tab = 'knobs')}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 18.5a8 8 0 1 1 10 0M12 12l3-4" /></svg>{tl('Knobs')}
    </button>
  </div>

  {#if tab === 'knobs'}
    {#if col.kind === 'beat'}
      <div class="drums" role="group" aria-label={tl('Drum')}>
        {#each col.tracks as t, i (t)}
          <button class:sel={t === knobTrack} aria-pressed={t === knobTrack} onclick={() => { drum = i; performer.hit(t); }}>{project.tracks[t].name}</button>
        {/each}
      </div>
      <label class="own">{tl('Sound')}
        <select value={project.tracks[knobTrack].patch ? '' : project.tracks[knobTrack].preset} onchange={(e) => { store.setPreset(knobTrack, e.currentTarget.value); void engine.audition(knobTrack, []); }}>
          {#if project.tracks[knobTrack].patch}<option value="">{tl('Evolved')}</option>{/if}
          {#each PRESETS[project.tracks[knobTrack].kind] as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
        </select>
      </label>
    {/if}
    <div class="knobs">
      {#key knobTrack}
        <div class="kgrid">
          {#each knobs as k (k.id)}
            <Knob label={k.label} value={k.value} min={k.min} max={k.max} step={k.step} reset={k.reset} origin={k.origin} format={k.format} {color} onChange={k.set} />
          {/each}
        </div>
      {/key}
      <button class="more" onclick={onMore}>{tl('Effects, Evolve, sampler')} ›</button>
    </div>
  {:else}
  <label class="search">
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20" /></svg>
    <input type="search" placeholder={tl('Search')} bind:value={query} aria-label={tl('Search sounds')} />
  </label>

  <ul class="list" aria-label={col.kind === 'beat' ? tl('Drum kits') : tl('Sounds')}>
    {#each items as i (i.id)}
      <li>
        <button class:sel={isSel(i)} aria-pressed={isSel(i)} onclick={() => pick(i)}>
          <KindIcon kind={col.kind} size={22} />
          <span>{i.name}</span>
          {#if i.user}<small>{tl('Mine')}</small>{/if}
        </button>
      </li>
    {:else}
      <li class="none">{tl('Nothing found')}</li>
    {/each}
    <li><button class="more" onclick={onMore}>{tl('Fine-tune: knobs, effects, Evolve')} ›</button></li>
  </ul>
  {/if}

  <div class="pads" class:few={pads.length <= 4} class:low={tab === 'knobs' || kind !== 'sampler'} style:--n={Math.min(4, pads.length)}>
    {#each ordered as p, i}
      <button class="pad" class:lit={lit === i} onpointerdown={(e) => press(e, p, i)} onpointerleave={lift} oncontextmenu={(e) => e.preventDefault()} onclick={(e) => { if (e.detail === 0) hit(p, i); }} aria-label={p.label || tl('Pad {n}', { n: i + 1 })}>
        {#if p.label}<span>{p.label}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .sound { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
  .tabs { display: flex; flex: 0 0 auto; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); }
  .tabs button { flex: 1; min-height: 52px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 0; background: transparent; color: var(--text-2); }
  .tabs button + button { border-left: 1px solid var(--surface-0); }
  .tabs button.sel { color: var(--c); background: var(--surface-0); }
  .tabs svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .knobs { flex: 1 1 0; overflow: auto; min-height: 120px; background: #000; padding: 12px 6px; display: flex; flex-direction: column; gap: 10px; }
  .drums { flex: 0 0 auto; display: flex; gap: 4px; padding: 6px 8px; overflow-x: auto; scrollbar-width: none; background: var(--surface-1); }
  .own { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 0 12px 6px; background: var(--surface-1); color: var(--text-2); font-size: var(--fs-label); }
  .own select { flex: 1; min-height: var(--ctl); }
  .drums::-webkit-scrollbar { display: none; }
  .drums button { flex: 1 0 auto; border-radius: 999px; background: var(--surface-2); border-color: transparent; }
  .drums button.sel { background: var(--c); color: var(--on-track); }
  .kgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px 4px; }
  .knobs .more { margin-top: auto; min-height: 44px; background: transparent; border-color: transparent; color: var(--text-2); }
  .search { display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 52px; background: var(--surface-1); border-bottom: 1px solid var(--surface-0); color: var(--text-2); }
  .search svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .search input { flex: 1; min-height: 44px; border: 0; background: transparent; color: var(--text-1); font: inherit; font-size: var(--fs-title); outline: none; user-select: text; -webkit-user-select: text; }
  .list { list-style: none; margin: 0; padding: 0; flex: 1 1 0; overflow: auto; min-height: 120px; }
  .list button { width: 100%; min-height: 60px; display: flex; align-items: center; gap: 14px; padding: 0 18px; border: 0; border-radius: 0; border-bottom: 1px solid var(--surface-1); background: var(--surface-0); color: var(--text-1); font-size: var(--fs-title); text-align: left; }
  .list button span { flex: 1; }
  .list button small { color: var(--text-2); font-size: var(--fs-caption); }
  .list button.sel { color: var(--c); background: var(--surface-1); font-weight: 600; }
  .list .more { color: var(--text-2); font-size: var(--fs-body); justify-content: center; }
  .none { padding: 18px; color: var(--text-2); }
  .pads { flex: 0 0 auto; display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 2px; background: var(--surface-0); padding: 2px 0 0; }
  .pad { aspect-ratio: 1 / 0.7; border: 0; border-radius: 0; background: var(--surface-2); color: var(--text-2); font-size: var(--fs-label); touch-action: none; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
  .few .pad { aspect-ratio: auto; min-height: 120px; }
  .pad.lit, .pad:active { background: var(--c); color: var(--on-track); }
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
    .pads:not(.few) { grid-template-columns: repeat(8, minmax(0, 1fr)); }
    .pad, .few .pad { aspect-ratio: auto; min-height: 0; height: 60px; }
  }
</style>
