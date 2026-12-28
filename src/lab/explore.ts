import { signature, type Branch, type Distance } from './muse';

/**
 * What the Muse page remembers: each first phrase starts an exploration, a tree of the phrases grown from it.
 * Going back removes nothing, and every set of variations that was offered stays. The functions change the
 * object they are given, so they work on reactive state as they do on a plain one.
 */

/** A phrase that can be heard, with the track it sounds on. */
export type Leaf = Branch & { id: string; track: number };

export type TreeNode = Leaf & {
  parent: string | null;
  /** the sets of variations offered from here, by distance, oldest first */
  pages: Partial<Record<Distance, Leaf[][]>>;
  /** which of them is on screen */
  at: Partial<Record<Distance, number>>;
};

export interface Exploration { id: string; updated: number; nodes: TreeNode[]; current: string }

export interface MuseData {
  /** newest first */
  explorations: Exploration[];
  kept: Leaf[];
  /** the exploration on screen; null: the start */
  open: string | null;
  distance: Distance;
  tab: 'notes' | 'worlds';
  /** hear the phrase over the other parts of the scene */
  together: boolean;
  worldSeed: number;
}

/** older explorations go; what was kept with a heart stays */
export const MAX_EXPLORATIONS = 20;

export const newLeafId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const emptyData = (worldSeed: number): MuseData => ({
  explorations: [], kept: [], open: null, distance: 'near', tab: 'notes', together: true, worldSeed,
});

const asNode = (leaf: Leaf, parent: string | null): TreeNode => ({
  id: leaf.id, kind: leaf.kind, bars: leaf.bars, hits: leaf.hits, move: leaf.move, track: leaf.track, parent, pages: {}, at: {},
});

/** Starts an exploration from a first phrase and opens it. */
export function explore(data: MuseData, first: Leaf, now: number): Exploration {
  const x: Exploration = { id: newLeafId(), updated: now, nodes: [asNode(first, null)], current: first.id };
  data.explorations = [x, ...data.explorations].slice(0, MAX_EXPLORATIONS);
  data.open = x.id;
  return data.explorations[0];
}

export const nodeOf = (x: Exploration, id: string): TreeNode | undefined => x.nodes.find((n) => n.id === id);
export const childrenOf = (x: Exploration, id: string): TreeNode[] => x.nodes.filter((n) => n.parent === id);

/** From the first phrase to this one. */
export function pathTo(x: Exploration, id: string): TreeNode[] {
  const out: TreeNode[] = [];
  for (let n = nodeOf(x, id); n && !out.includes(n); n = n.parent ? nodeOf(x, n.parent) : undefined) out.unshift(n);
  return out;
}

/** Grows a phrase from the current one. The same phrase grown before is gone to, not made twice. */
export function growInto(x: Exploration, leaf: Leaf, now: number): void {
  x.updated = now;
  if (nodeOf(x, leaf.id)) { x.current = leaf.id; return; }
  const same = childrenOf(x, x.current).find((n) => signature(n) === signature(leaf));
  if (same) { x.current = same.id; return; }
  x.nodes.push(asNode(leaf, x.current));
  x.current = leaf.id;
}

export const pageOf = (n: TreeNode, d: Distance): Leaf[] | undefined => n.pages[d]?.[n.at[d] ?? 0];

export function addPage(n: TreeNode, d: Distance, leaves: Leaf[]): void {
  n.pages[d] = [...(n.pages[d] ?? []), leaves];
  n.at[d] = n.pages[d]!.length - 1;
}

/** Where a phrase was offered or grown: the exploration, and the node to grow it from (itself when it is one). */
export function findLeaf(data: MuseData, id: string): { x: Exploration; node: string } | null {
  // the one on screen first: growing a card of it must stay in it
  const list = [...data.explorations].sort((a, b) => +(b.id === data.open) - +(a.id === data.open));
  for (const x of list) {
    if (nodeOf(x, id)) return { x, node: id };
    const owner = x.nodes.find((n) => Object.values(n.pages).some((sets) => sets.some((set) => set.some((l) => l.id === id))));
    if (owner) return { x, node: owner.id };
  }
  return null;
}

/** Saved data made usable: what does not hold together is left out, never thrown at the page. */
export function restore(raw: unknown, worldSeed: number): MuseData {
  const out = emptyData(worldSeed);
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<MuseData>;
  const sound = (l: Leaf | undefined) => !!l && typeof l.id === 'string' && Array.isArray(l.hits) && l.bars > 0;
  out.explorations = (Array.isArray(r.explorations) ? r.explorations : [])
    .filter((x) => x && Array.isArray(x.nodes) && x.nodes.every((n) => sound(n) && n.pages && n.at) && x.nodes.some((n) => n.id === x.current))
    .slice(0, MAX_EXPLORATIONS);
  out.kept = (Array.isArray(r.kept) ? r.kept : []).filter(sound);
  out.open = out.explorations.some((x) => x.id === r.open) ? r.open! : null;
  if (r.distance === 'different' || r.distance === 'far') out.distance = r.distance;
  if (r.tab === 'worlds') out.tab = r.tab;
  if (r.together === false) out.together = false;
  if (typeof r.worldSeed === 'number') out.worldSeed = r.worldSeed;
  return out;
}
