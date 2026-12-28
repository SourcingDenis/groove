<script lang="ts">
  import { MAKE_HASH } from './site/route';
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Library } from '../store/library';
  import type { Store } from '../store/store';
  import { endSketch, sketch, sketchClock, SKETCH_CHOICES, startSketch } from './sketch.svelte';
  import { shareData, shareLink } from '../share';
  import ProjectsPanel from './ProjectsPanel.svelte';
  import Sheet from './Sheet.svelte';

  interface Props {
    project: Project; library: Library; libVersion: number;
    /** given on a computer, where a timed sketch can be started */
    store?: Store;
    onAll: () => void; onNew: () => void; onGuide: () => void; onClose: () => void;
  }
  let { project, library, libVersion, store, onAll, onNew, onGuide, onClose }: Props = $props();

  let shareNote = $state('');
  let shareUrl = $state('');
  async function share() {
    const d = shareData(location);
    const r = await shareLink(navigator, d);
    shareUrl = r === 'failed' ? d.url : '';
    shareNote = r === 'copied' ? tl('Link copied') : r === 'failed' ? tl('Could not share: copy the link below') : '';
  }
</script>

<Sheet title={tl('Project')} {onClose}>
  <button onclick={onAll}>{tl('All projects')}</button>
  <button onclick={onGuide}>{tl('Continue step by step')}</button>
  <button onclick={() => (location.hash = MAKE_HASH)}>{tl('A track that writes itself')}</button>
  <ProjectsPanel {library} {project} version={libVersion} {onNew} />
  {#if store}
    {@const s = store}
    <div class="card">
      <h3>{tl('Sketch')}</h3>
      <p>{tl('Write first, edit later: for a set time nothing can be deleted.')}</p>
      {#if sketch.until === null}
        <div class="times">
          {#each SKETCH_CHOICES as m (m)}<button onclick={() => { startSketch(s, m); onClose(); }}>{tl('{n} min', { n: m })}</button>{/each}
        </div>
      {:else}
        <button onclick={() => endSketch(s, false)}>✎ {sketchClock()} · {tl('End the sketch now')}</button>
      {/if}
    </div>
  {/if}
  <div class="card">
    <h3>{tl('Share')}</h3>
    <p>{tl('Send the link to a friend. It opens as a card with a picture in chats and social networks.')}</p>
    <button onclick={share}>{tl('Share Groove')}</button>
    <p class="note" role="status">{shareNote}</p>
    {#if shareUrl}<input class="url" readonly value={shareUrl} aria-label={tl('Link')} onfocus={(e) => e.currentTarget.select()} />{/if}
  </div>
</Sheet>

<style>
  h3 { margin: 0; font-size: var(--fs-body); }
  p { margin: 0; font-size: var(--fs-body); color: var(--text-2); }
  .card { background: var(--surface-1); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .note { min-height: 18px; color: var(--on); }
  .times { display: flex; flex-wrap: wrap; gap: 4px; }
  .url { width: 100%; padding: 0 10px; user-select: text; -webkit-user-select: text; }
</style>
