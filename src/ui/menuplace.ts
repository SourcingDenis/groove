/** Where a menu of `w` × `h` opened at a point stands, so that all of it is inside the window: it turns to the other side of the pointer. */
export function placeMenu(x: number, y: number, w: number, h: number, vw: number, vh: number, gap = 8): { left: number; top: number } {
  const fit = (at: number, size: number, room: number) => Math.max(gap, at + size + gap <= room ? at : at - size >= gap ? at - size : room - size - gap);
  return { left: fit(x, w, vw), top: fit(y, h, vh) };
}
