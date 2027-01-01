/**
 * The map on the start page: its beat as the first of five places (neighbours.ts). The page walks it (ui/site/Hero.svelte) and the
 * app builds the very same one from the link (`#/app/walk/<beat>`), so the seed is fixed. Pure, tested.
 */
import type { Project } from '../model';
import { type Neighbour, withNeighbours } from '../neighbours';
import { firstBeatProject } from './firstbeat';
import type { Grid } from './firstgrid';

const SEED = 7;

export const firstMapProject = (g: Grid, names: Record<Neighbour, string>): Project => withNeighbours(firstBeatProject(g), SEED, names);
