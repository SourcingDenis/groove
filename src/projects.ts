import { emptyStep, migrate, type Pattern, type Project, type Step } from './model';

/**
 * Projects as files and as links.
 * - A `.groove` file is the whole project plus its sampler audio (base64), for backups and moving between devices.
 * - A beat link carries the project in the URL hash (`#beat=…`), compacted and deflated; sampler audio stays behind.
 */

export const FILE_FORMAT = 'groove';
export const SHARE_PREFIX = '#beat=';
/** links longer than this are refused by some chats and browsers: offer the file instead */
export const MAX_SHARE_URL = 16000;

// --- compact form: only what differs from an empty step / default length ---

interface CompactPattern {
  name: string;
  length: number;
  /** omitted when every track runs the pattern's length */
  trackLen?: number[];
  has: boolean[];
  auto?: Pattern['auto'];
  follow?: Pattern['follow'];
  /** the map: where it was put, or what it is a ride between */
  at?: Pattern['at'];
  between?: Pattern['between'];
  timbre?: Pattern['timbre'];
  /** [track, step, the step] for every step that is not an empty one */
  s: [number, number, Step][];
  /** rows are kept at least this long (the step grid grows rows and keeps their tail) */
  rows: number;
}

export interface CompactProject {
  v: 1;
  project: Omit<Project, 'patterns'>;
  patterns: CompactPattern[];
  /** the beat's name; links only, and not in those made before it was added */
  name?: string;
}

const EMPTY = JSON.stringify(emptyStep());

export function compact(p: Project): CompactProject {
  const { patterns, ...rest } = p;
  return {
    v: 1,
    project: rest,
    patterns: patterns.map((pt) => {
      const s: [number, number, Step][] = [];
      pt.steps.forEach((row, t) => row.forEach((st, i) => { if (JSON.stringify(st) !== EMPTY) s.push([t, i, st]); }));
      const out: CompactPattern = { name: pt.name, length: pt.length, has: pt.has, s, rows: Math.max(0, ...pt.steps.map((r) => r.length)) };
      if (pt.trackLen.some((n) => n !== pt.length)) out.trackLen = pt.trackLen;
      if (pt.auto?.length) out.auto = pt.auto;
      if (pt.follow?.some((f) => f)) out.follow = pt.follow;
      if (pt.at) out.at = pt.at;
      if (pt.between) out.between = pt.between;
      if (pt.timbre) out.timbre = pt.timbre;
      return out;
    }),
  };
}

export function expand(c: CompactProject): Project {
  const n = c.project.tracks.length;
  const patterns: Pattern[] = c.patterns.map((cp) => {
    const rows = Math.max(cp.rows ?? cp.length, cp.length);
    const steps = Array.from({ length: n }, () => Array.from({ length: rows }, emptyStep));
    for (const [t, i, st] of cp.s) if (steps[t] && i >= 0 && i < rows) steps[t][i] = { ...emptyStep(), ...st };
    const pt: Pattern = {
      name: cp.name,
      length: cp.length,
      trackLen: cp.trackLen ?? Array.from({ length: n }, () => cp.length),
      steps,
      has: cp.has,
    };
    if (cp.auto) pt.auto = cp.auto;
    if (Array.isArray(cp.follow)) pt.follow = Array.from({ length: n }, (_, i) => cp.follow![i] ?? null);
    if (cp.at) pt.at = cp.at;
    if (cp.between) pt.between = cp.between;
    if (cp.timbre) pt.timbre = cp.timbre;
    return pt;
  });
  return { ...c.project, patterns } as Project;
}

// --- bytes <-> base64(url) ---

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const toUrl = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrl = (s: string) => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  return b + '='.repeat((4 - (b.length % 4)) % 4);
};

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const canDeflate = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

// --- beat links ---

/** The project as the text after `#beat=`: 'z' + deflated JSON, or 'j' + plain JSON where the browser can't compress. */
export async function encodeShare(p: Project, name = ''): Promise<string> {
  const plain = JSON.parse(JSON.stringify(p)) as Project;
  // sampler audio lives in this browser only; the link keeps the steps and the name of the sample
  // (a track that played a sound of its own goes back to its preset)
  for (const t of plain.tracks) { t.sample = null; delete t.root; delete t.loop; }
  const json = new TextEncoder().encode(JSON.stringify({ ...compact(plain), ...(name && { name: name.slice(0, 200) }) }));
  if (!canDeflate()) return 'j' + toUrl(bytesToBase64(json));
  return 'z' + toUrl(bytesToBase64(await pipe(json, new CompressionStream('deflate-raw'))));
}

/** The project in a link's hash (with or without `#beat=`), or null if it can't be read. */
export const decodeShare = async (hash: string): Promise<Project | null> => (await decodeLink(hash))?.project ?? null;

/** The same with the beat's name, '' in an old link. */
export async function decodeLink(hash: string): Promise<{ project: Project; name: string } | null> {
  try {
    const code = hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : hash;
    const kind = code[0];
    let bytes = base64ToBytes(fromUrl(code.slice(1)));
    if (kind === 'z') {
      if (!canDeflate()) return null;
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    } else if (kind !== 'j') return null;
    const c = JSON.parse(new TextDecoder().decode(bytes)) as CompactProject;
    if (!c || c.v !== 1 || !c.project || !Array.isArray(c.patterns)) return null;
    const project = migrate(expand(c));
    return project && { project, name: typeof c.name === 'string' ? c.name.slice(0, 200) : '' };
  } catch {
    return null;
  }
}

export const shareUrl = (loc: Pick<Location, 'origin' | 'pathname'>, code: string) => loc.origin + loc.pathname + SHARE_PREFIX + code;

/** Sampler tracks whose audio a link can't carry. */
export const tracksWithSamples = (p: Project) => p.tracks.filter((t) => !!t.sample).map((t) => t.name);

// --- .groove files ---

export interface GrooveFile {
  format: typeof FILE_FORMAT;
  name: string;
  project: Project;
  samples: Record<string, { mime: string; data: string }>;
}

export async function toFile(name: string, p: Project, samples: Record<string, Blob>): Promise<string> {
  const out: GrooveFile = { format: FILE_FORMAT, name, project: JSON.parse(JSON.stringify(p)), samples: {} };
  for (const [id, blob] of Object.entries(samples)) {
    out.samples[id] = { mime: blob.type || 'application/octet-stream', data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
  }
  return JSON.stringify(out);
}

/** Reads a `.groove` file; throws with a short reason when it isn't one. */
export function fromFile(text: string): { name: string; project: Project; samples: Record<string, Blob> } {
  let raw: GrooveFile;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('not a Groove file');
  }
  if (!raw || raw.format !== FILE_FORMAT) throw new Error('not a Groove file');
  const project = migrate(raw.project);
  if (!project) throw new Error('this project version cannot be read');
  const samples: Record<string, Blob> = {};
  for (const [id, s] of Object.entries(raw.samples ?? {})) samples[id] = new Blob([base64ToBytes(s.data) as BlobPart], { type: s.mime });
  return { name: typeof raw.name === 'string' && raw.name ? raw.name : 'Imported beat', project, samples };
}

/** A file name from a project name: letters, digits, dashes. */
export function fileName(name: string): string {
  const base = name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'beat';
  return `${base}.groove`;
}
