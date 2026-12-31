/** Several clips at once: which slots a selection takes in, and where its clips land. Pure, so it is tested. */

/** A slot of the clip grid; `col` counts columns, which are tracks or the drums folded into one. */
export interface Cell { col: number; scene: number }
export interface Spot { track: number; scene: number }
interface Col { tracks: number[] }

/** Every slot of the rectangle between two corners. */
export function boxOf(a: Cell, b: Cell): Cell[] {
  const [c0, c1] = [Math.min(a.col, b.col), Math.max(a.col, b.col)];
  const [s0, s1] = [Math.min(a.scene, b.scene), Math.max(a.scene, b.scene)];
  const out: Cell[] = [];
  for (let col = c0; col <= c1; col++) for (let scene = s0; scene <= s1; scene++) out.push({ col, scene });
  return out;
}

/**
 * Where clips stand after moving by columns and scenes, in the same order. 'room': one would fall off the grid.
 * 'fit': the folded drums only go to their own column, where each keeps its track.
 */
export function landing(clips: Spot[], by: Cell, cols: Col[], scenes: number): Spot[] | 'room' | 'fit' {
  const out: Spot[] = [];
  for (const { track, scene } of clips) {
    const to = scene + by.scene;
    if (to < 0 || to >= scenes) return 'room';
    if (!by.col) { out.push({ track, scene: to }); continue; }
    const from = cols.findIndex((c) => c.tracks.includes(track));
    const col = cols[from + by.col];
    if (!col) return 'room';
    if (cols[from].tracks.length > 1 || col.tracks.length > 1) return 'fit';
    out.push({ track: col.tracks[0], scene: to });
  }
  return out;
}

/** How far down a copy of the clips goes: the first place under them where every slot is empty; 0 when there is none. */
export function roomBelow(clips: Spot[], taken: (track: number, scene: number) => boolean, scenes: number): number {
  if (!clips.length) return 0;
  const rows = clips.map((c) => c.scene);
  const last = Math.max(...rows);
  for (let by = last - Math.min(...rows) + 1; last + by < scenes; by++) {
    if (clips.every((c) => !taken(c.track, c.scene + by))) return by;
  }
  return 0;
}
