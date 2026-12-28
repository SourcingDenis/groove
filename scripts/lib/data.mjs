import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Where the downloaded datasets live: never inside the repository. */
export const dataDir = () => process.env.GROOVE_DATA ?? join(tmpdir(), 'groove-datasets');
