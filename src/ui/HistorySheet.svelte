<script lang="ts">
  /** The moments of this beat: tap one to hear it in place of the beat, go back to it if it was better. */
  import { onDestroy } from 'svelte';
  import type { Engine } from '../engine/engine';
  import { heardBeside, type Moment } from '../history';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Store } from '../store/store';
  import { momentsOf, sayWhat } from './history.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { notifyUndo } from './toast.svelte';

  interface Props { project: Project; store: Store; engine: Engine; playing: boolean; onToggle: () => void | Promise<void>; onClose: () => void }
  let { project, store, engine, playing, onToggle, onClose }: Props = $props();

  // the store is not reactive: `project` changes with every edit in it
  const list = $derived.by(() => { void project; return momentsOf(store); });
  let picked = $state.raw<Project | null>(null);
  const cur = $derived(list.find((m) => m.project === picked) ?? list.find((m) => m.now)!);
  const audible = $derived(cur.now || heardBeside(cur.project, project) !== null);

  const opened = Date.now();
  const ago = (at: number) => {
    const min = Math.floor((opened - at) / 60_000);
    return min < 1 ? tl('just now') : min < 60 ? tl('{n} min ago', { n: min }) : tl('{n} h ago', { n: Math.floor(min / 60) });
  };
  const title = (m: Moment) => (m.change ? sayWhat(m.change, m.project) : tl('The earliest version kept'));

  async function hear(m: Moment) {
    picked = m.project;
    const ok = engine.listenTo(m.now ? null : m.project);
    // what cannot be heard beside the beat leaves the beat as it is
    if (!ok) { engine.listenTo(null); return; }
    if (!playing) await onToggle();
  }
  function back() {
    if (cur.now) return;
    engine.listenTo(null);
    store.restore(cur.project);
    notifyUndo(tl('Back at an earlier version'), store);
    onClose();
  }
  onDestroy(() => engine.listenTo(null));
</script>

<Sheet title={tl('History')} {onClose}>
  <p class="lead">{tl('Tap a moment to hear how the beat was then. Nothing changes until you go back to it.')}</p>
  <ol>
    {#each list as m (m.project)}
      <li>
        <button class="m" class:sel={m === cur} aria-pressed={m === cur} onclick={() => void hear(m)}>
          <Icon name={m === cur && playing && audible ? 'wave' : 'play'} size={18} />
          <span class="t"><b>{title(m)}</b><small>{[m.now ? tl('The beat now') : '', m.at ? ago(m.at) : ''].filter(Boolean).join(' · ')}</small></span>
        </button>
      </li>
    {/each}
  </ol>
  {#if list.length === 1}<p class="lead">{tl('Nothing to compare yet: every change you make will appear here.')}</p>{/if}
  <div class="foot">
    {#if !audible}<p role="status">{tl('It has other tracks, so it can be heard only after going back to it. Undo returns here.')}</p>{/if}
    <div class="acts">
      <button class="ic" onclick={() => void onToggle()} aria-label={playing ? tl('Stop') : tl('Play')}><Icon name={playing ? 'stop' : 'play'} size={20} /></button>
      <button class="primary" disabled={cur.now} onclick={back}>{tl('Go back to this version')}</button>
    </div>
  </div>
</Sheet>

<style>
  .lead { margin: 4px 6px; font-size: var(--fs-body); color: var(--text-2); }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .m { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 12px; padding: 8px 14px; text-align: left; background: var(--surface-1); border-color: transparent; }
  .m.sel { background: var(--selected); color: var(--on-selected); border-color: var(--selected); }
  .t { display: flex; flex-direction: column; min-width: 0; }
  .t b { font-size: var(--fs-title); font-weight: 600; overflow-wrap: anywhere; }
  .t small { font-size: var(--fs-label); color: var(--text-2); }
  .sel small { color: inherit; }
  /* the pull of the sheet's own padding: nothing of the list shows under the buttons */
  .foot { position: sticky; bottom: -8px; margin: 0 -8px -8px; padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); background: var(--surface-0); border-top: 1px solid var(--divider); }
  .foot p { margin: 0 6px 8px; font-size: var(--fs-label); color: var(--text-2); }
  .acts { display: flex; gap: 8px; }
  .acts button { min-height: 48px; }
  .ic { min-width: 48px; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
  .primary { flex: 1; font-weight: 600; background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
</style>
