import type { Articles } from '../index';
import { clips } from './clips';
import { generate } from './generate';
import { ideas } from './ideas';
import { play } from './play';
import { song } from './song';
import { sound } from './sound';
import { start } from './start';

export default { ...start, ...ideas, ...generate, ...clips, ...sound, ...song, ...play } satisfies Articles;
