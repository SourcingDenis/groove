import type { Chop } from '../lab/chopper';
import type { Project } from '../model';

/** A bank of sixteen chops: what they are, and the recording they are of. */
export interface Bank { of: Float32Array; chops: Chop[] }

/**
 * Every bank put into a project since the page was opened, by the id of its sample. A project holds that id, so undo, redo
 * and another view all come back to the right chops.
 */
export const banks = new Map<string, Bank>();

/** The track that plays the chops of this recording; -1 = none. */
export const bankTrack = (p: Pick<Project, 'tracks'>, of: Float32Array | undefined): number =>
  p.tracks.findIndex((t) => t.kind === 'sampler' && !!t.sample && !!of && banks.get(t.sample)?.of === of);

export interface ChopSource { x: Float32Array; sampleRate: number; name: string; span: [number, number]; /** the recording was longer than is chopped */ long: boolean }
/** What the chopper of the Ideas page is open on; kept outside the page, so that a look at another view does not close it. */
let source = $state.raw<ChopSource | null>(null);
export const chopping = { get source() { return source; }, set source(v) { source = v; } };
