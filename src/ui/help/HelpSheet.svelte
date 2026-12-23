<script lang="ts">
  /** The knowledge base over the running app: the music plays on. */
  import { tl } from '../../i18n.svelte';
  import type { ArticleId } from '../../help';
  import Sheet from '../Sheet.svelte';
  import HelpBrowser from './HelpBrowser.svelte';
  import { help } from './state.svelte';

  const id = $derived(help.open || null);
</script>

<Sheet title={tl('Knowledge base')} wide onClose={() => (help.open = null)}>
  <HelpBrowser {id} go={(to) => (help.open = (to ?? '') as ArticleId | '')} />
</Sheet>
