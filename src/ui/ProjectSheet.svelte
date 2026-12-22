<script lang="ts">
  import { tl } from '../i18n.svelte';
  import type { Project } from '../model';
  import type { Library } from '../store/library';
  import { shareData, shareLink } from '../share';
  import ProjectsPanel from './ProjectsPanel.svelte';
  import Sheet from './Sheet.svelte';

  interface Props { project: Project; library: Library; libVersion: number; onAll: () => void; onNew: () => void; onGuide: () => void; onClose: () => void }
  let { project, library, libVersion, onAll, onNew, onGuide, onClose }: Props = $props();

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
  <ProjectsPanel {library} {project} version={libVersion} {onNew} />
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
  .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--r-panel); padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .note { min-height: 18px; color: var(--on); }
  .url { min-height: var(--ctl); width: 100%; font: inherit; font-size: var(--fs-body); color: var(--text-1); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-ctl); padding: 0 10px; user-select: text; -webkit-user-select: text; }
</style>
