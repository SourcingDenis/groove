import { APP_HASH } from './route';

/** "or by email" on the site's pages: Root.svelte shows the form while this is on, and goes on to `to` once signed in. */
export const byEmail = $state({ open: false, to: APP_HASH });
