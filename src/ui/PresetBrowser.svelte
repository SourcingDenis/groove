<script lang="ts">
  import { tick } from 'svelte';
  import { tl } from '../i18n.svelte';
  import type { Engine } from '../engine/engine';
  import { isSampled, type Project } from '../model';
  import { getPreset, KITS, presetParams, type UserPreset } from '../presets';
  import { isDrum, padNotes } from '../simple';
  import { findSounds, MINE, soundsOf, stepSound, type SoundItem } from '../soundlist';
  import type { Store } from '../store/store';
  import { kitTracks } from '../tracks';
  import Icon from './Icon.svelte';
  import { applyUserSound } from './ownsound';
  import { notify } from './toast.svelte';

  /** The sounds of one track: search, shelves, the person's own. A click takes a sound, the triangle only lets it be heard. */
  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    index: number;
    userPresets: UserPreset[];
    /** a clip of this track is playing: a new sound is heard in it at once */
    sounding: boolean;
    onSave: (name: string) => void;
    onDelete: (id: string) => void;
  }
  let { project, store, engine, index, userPresets, sounding, onSave, onDelete }: Props = $props();

  const KIT = 'Kits';
  const track = $derived(project.tracks[index]);
  const drum = $derived(isDrum(track.kind) && kitTracks(project.tracks).includes(index));
  const all = $derived(soundsOf(track.kind, userPresets));
  const shelves = $derived(['', ...(drum ? [KIT] : []), ...new Set(all.map((i) => i.shelf).filter(Boolean))]);
  let chosen = $state('');
  /** a shelf this kind of track does not have shows everything */
  const shelf = $derived(shelves.includes(chosen) ? chosen : '');
  let query = $state('');
  const kits = $derived(shelf === KIT);
  // what is typed is looked for on every shelf
  const items = $derived<SoundItem[]>(kits ? findSounds(KITS.map((k) => ({ id: k.id, name: k.name, shelf: '' })), query) : query.trim() ? findSounds(all, query, tl) : shelf ? all.filter((i) => i.shelf === shelf) : all);

  /** the last own sound that was put on: a track remembers only the preset under it */
  let own = $state.raw<{ track: number; id: string; preset: string } | null>(null);
  const plain = $derived(!track.patch && !isSampled(track));
  const kitNow = $derived.by(() => {
    const on = kitTracks(project.tracks).map((i) => project.tracks[i]);
    return on.length && on.every((t) => t.preset === on[0].preset && !t.patch && !isSampled(t)) ? on[0].preset : '';
  });
  const current = $derived(kits ? kitNow : own && own.track === index && own.preset === track.preset && all.some((i) => i.id === own!.id) ? own.id : plain ? track.preset : '');
  const name = $derived(kits ? (KITS.find((k) => k.id === kitNow)?.name ?? '–') : all.find((i) => i.id === current)?.name ?? (isSampled(track) ? track.sampleName || tl('Own sound') : `${getPreset(track.kind, track.preset).name} · ${tl('changed')}`));

  async function take(i: SoundItem) {
    if (kits) store.applyKit(i.id);
    else if (i.user) {
      const at = index;
      if (!(await applyUserSound(store, engine, at, i.user))) { notify(tl('The audio of this sound is not in this browser any more.')); return; }
      own = { track: at, id: i.id, preset: store.get().tracks[at]?.preset ?? '' };
    } else { store.setPreset(index, i.id); own = null; }
    if (!sounding) void engine.audition(index, padNotes(store.get(), index, 4));
  }
  function step(by: 1 | -1) {
    const to = stepSound(items, current, by);
    if (to) void take(to).then(tick).then(() => list?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }));
  }
  /** heard on this track, through its effects and fader; the project does not change */
  function hear(i: SoundItem) {
    const p = getPreset(track.kind, i.user?.preset ?? i.id);
    void engine.auditionPatch(index, i.user?.config ?? p.config, padNotes(project, index, 4), 1, i.user?.params ?? presetParams(p));
  }

  // the sound that is on is in sight when the list opens
  let list: HTMLUListElement | undefined = $state();
  $effect(() => {
    void index; void shelf;
    const on = list?.querySelector<HTMLElement>('.sel');
    if (list && on) list.scrollTop = on.offsetTop - (list.clientHeight - on.offsetHeight) / 2;
  });

  let naming = $state(false);
  let title = $state('');
  function startSave() { title = `${track.name} ${userPresets.filter((u) => u.kind === track.kind).length + 1}`; naming = true; }
  function save() {
    const n = title.trim();
    if (!n) return;
    onSave(n);
    naming = false;
    chosen = MINE;
    query = '';
  }
</script>

<div class="browser" data-tour="presets">
  <div class="now">
    <button onclick={() => step(-1)} disabled={!items.length} aria-label={tl('Previous sound')} title={tl('Previous sound')}><Icon name="left" /></button>
    <output title={name}>{name}</output>
    <button onclick={() => step(1)} disabled={!items.length} aria-label={tl('Next sound')} title={tl('Next sound')}><Icon name="right" /></button>
    <input type="search" placeholder={tl('Search')} aria-label={tl('Search sounds')} bind:value={query}
      onkeydown={(e) => { if (e.key === 'Enter' && items[0]) { e.preventDefault(); void take(items[0]); } }} />
  </div>
  {#if shelves.length > 1}
    <div class="chips wrap" role="group" aria-label={tl('Shelves of sounds')}>
      {#each shelves as s (s)}
        {@const here = s === shelf && (kits || !query.trim())}
        <button class="tgl" class:on={here} aria-pressed={here} onclick={() => { chosen = s; query = ''; }}>{s === '' ? tl('All') : s === KIT ? tl('Kits') : tl(s)}</button>
      {/each}
    </div>
  {/if}
  {#if kits}<p class="hint">{tl('A kit changes the kick, the snare and the closed hat together.')}</p>{/if}
  <ul bind:this={list} aria-label={kits ? tl('Drum kits') : tl('Sounds')}>
    {#each items as i (i.id)}
      <li class:sel={i.id === current}>
        {#if !kits && !i.user?.sample}<button class="hear" onclick={() => hear(i)} aria-label={tl('Listen to {name}', { name: i.name })} title={tl('Listen')}><Icon name="play" size={12} /></button>{/if}
        <button class="take" aria-pressed={i.id === current} title={i.name} onclick={() => void take(i)}>{i.name}</button>
        {#if i.user}<button class="hear" onclick={() => onDelete(i.user!.id)} aria-label={tl('Delete {name}', { name: i.name })} title={tl('Delete')}><Icon name="close" size={12} /></button>{/if}
      </li>
    {:else}
      <li class="none">{tl('Nothing found')}</li>
    {/each}
  </ul>
  {#if naming}
    <form onsubmit={(e) => { e.preventDefault(); save(); }}>
      <input bind:value={title} maxlength="24" aria-label={tl('Preset name')} />
      <button type="submit" class="primary">{tl('Save')}</button>
      <button type="button" onclick={() => (naming = false)}>{tl('Cancel')}</button>
    </form>
  {:else}
    <button class="keep" onclick={startSave}>{tl('+ Save current sound')}</button>
  {/if}
</div>

<style>
  .browser { display: flex; flex-direction: column; gap: 6px; }
  .now { display: flex; align-items: center; gap: 4px; }
  .now button { flex: none; width: var(--ctl); padding: 0; }
  .now output { flex: 1 1 0; min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: var(--fs-body); font-weight: 600; font-family: inherit; }
  .now input { flex: 1 1 0; min-width: 0; margin-left: 4px; padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .chips button { padding: 0 10px; }
  .hint { margin: 0; }
  ul { position: relative; list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 3px; max-height: 236px; overflow: auto; overscroll-behavior: contain; }
  li { display: flex; min-width: 0; border-radius: var(--r-ctl); background: var(--key, var(--surface-2)); }
  li button { background: transparent; color: inherit; border: 0; }
  li.sel { background: var(--on); color: var(--on-text); }
  .take { flex: 1; min-width: 0; padding: 0 6px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hear { flex: none; width: max(24px, calc(var(--ctl) * .75)); min-width: 0; padding: 0; color: var(--text-2); }
  .hear + .take { padding-left: 0; }
  li.sel .hear { color: inherit; }
  @media (hover: hover) { li:not(.sel):hover { background: var(--surface-3); } .hear:hover { color: var(--text-1); } }
  .none { grid-column: 1 / -1; padding: 8px; background: none; color: var(--text-2); font-size: var(--fs-label); }
  form { display: grid; grid-template-columns: 1fr auto auto; gap: 4px; }
  form input { min-width: 0; padding: 0 10px; user-select: text; -webkit-user-select: text; }
  .keep { align-self: flex-start; padding: 0 10px; background: transparent; color: var(--text-2); }
</style>
