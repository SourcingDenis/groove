import type { State } from '../../model';

/** What the map says to the panels beside it: the clips of the place where the dot stands, null between places. */
export const mapView = $state<{ here: State | null }>({ here: null });
