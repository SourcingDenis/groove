<script lang="ts">
  import { tl } from '../../i18n.svelte';
  import type { Engine } from '../../engine/engine';
  import type { Performer } from '../../live/perform';
  import type { Project } from '../../model';
  import { KITS, PRESETS, type UserPreset } from '../../presets';
  import { noteLabel, padNotes, type Column } from '../../simple';
  import type { Store } from '../../store/store';
  import KindIcon from './KindIcon.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    performer: Performer;
    col: Column;
    userPresets: UserPreset[];
    /** the full sound page: macros, effects, evolve, sampler */
    onMore: () => void;
  }
  let { project, store, engine, performer, col, userPresets, onMore }: Props = $props();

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
      ? (col.tracks.every((t) => project.tracks[t].preset === project.tracks[first].preset && !project.tracks[t].patch) ? project.tracks[first].preset : '')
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
  function hit(p: Pad, i: number) {
    performer.hit(p.track, p.notes.length ? p.notes : undefined);
    lit = i;
    setTimeout(() => { if (lit === i) lit = -1; }, 140);
  }
  const color = $derived(`var(--clip-${col.color % 14})`);
</script>

<div class="sound" style:--c={color}>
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

  <div class="pads" class:few={pads.length <= 4} style:--n={Math.min(4, pads.length)}>
    {#each ordered as p, i}
      <button class="pad" class:lit={lit === i} onpointerdown={(e) => { e.preventDefault(); hit(p, i); }} onclick={(e) => { if (e.detail === 0) hit(p, i); }} aria-label={p.label || tl('Pad {n}', { n: i + 1 })}>
        {#if p.label}<span>{p.label}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .sound { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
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
</style>
