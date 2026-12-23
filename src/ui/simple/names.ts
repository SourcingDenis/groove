import { tl } from '../../i18n.svelte';
import type { Column } from '../../simple';

/** The name a column shows: the track's. A stock English name (Kick, Bass, Lead) is translated; one the person typed stays as it is. */
export const colLabel = (c: Column) => tl(c.name);
