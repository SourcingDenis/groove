/**
 * The Groove mark: a 16-step sequencer ring bent into a G, its crossbar two pads.
 * Pure geometry in a 512×512 box, shared by the site's animated logo (ui/Logo.svelte) and scripts/make-icon.mjs.
 */
export const LOGO_BG = '#111113';
export const LOGO_INK = '#ececee';
export const LOGO_AMBER = '#ffb400';

/** One step of the mark: an SVG element name and its attributes (fill left to the caller). */
export interface Cell { tag: 'path' | 'rect'; attrs: Record<string, string | number> }

const R1 = 122;
const R2 = 178;
const GAP = 6;
const rad = (d: number) => ((d - 90) * Math.PI) / 180;
const pt = (r: number, d: number) => [256 + r * Math.cos(rad(d)), 256 + r * Math.sin(rad(d))].map((v) => +v.toFixed(2));

function sector(i: number): Cell {
  const a1 = i * 22.5 + GAP / 2;
  const a2 = (i + 1) * 22.5 - GAP / 2;
  const [x1, y1] = pt(R2, a1), [x2, y2] = pt(R2, a2), [x3, y3] = pt(R1, a2), [x4, y4] = pt(R1, a1);
  return { tag: 'path', attrs: { d: `M${x1} ${y1}A${R2} ${R2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${R1} ${R1} 0 0 0 ${x4} ${y4}Z`, 'stroke-width': 10, 'stroke-linejoin': 'round' } };
}

function pad(outer: boolean): Cell {
  const h = R2 - R1 + 10, x0 = 262, w = (R2 + 5 - (x0 - 256) - 14) / 2, y = 256 - h - 4;
  return { tag: 'rect', attrs: { x: outer ? x0 + w + 14 : x0, y, width: w, height: h, rx: 9 } };
}

/**
 * The steps in the order a pen draws the G: from the top end of the mouth round anticlockwise to the
 * step under the crossbar, then along the crossbar into the middle. Ring steps 1–3 are the mouth.
 */
export const CELLS: Cell[] = [0, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4].map(sector).concat(pad(true), pad(false));

/** Lit amber in the still mark: the four beats of the ring (steps 0, 12, 8, 4) and the inner pad. */
export const BEATS = new Set([0, 4, 8, 12, 14]);

/** Serialises a cell for a static SVG file. */
export const cellSvg = (c: Cell, fill: string) =>
  `<${c.tag} ${Object.entries(c.attrs).map(([k, v]) => `${k}="${v}"`).join(' ')} fill="${fill}"${c.tag === 'path' ? ` stroke="${fill}"` : ''}/>`;

/** The still mark, its beats lit. */
export const markSvg = () => CELLS.map((c, i) => cellSvg(c, BEATS.has(i) ? LOGO_AMBER : LOGO_INK)).join('');

function mix(a: string, b: string, t: number) {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('');
}
export const LOGO_DIM_BEAT = mix(LOGO_BG, LOGO_AMBER, 0.55);
const TRAIL = [mix(LOGO_INK, LOGO_AMBER, 0.55), mix(LOGO_INK, LOGO_AMBER, 0.25)];

/** The 16th of the bar for a transport step since Play (-1 stopped): cells 0–14 are the lap, 15 the breath before the downbeat. */
export const barStep = (g: number) => (g < 0 ? -1 : g % 16);

/**
 * Colour of cell `i` while the transport is at bar step `s` (-1 = stopped: the still mark).
 * The head is amber with a two-cell trail; the cells the beats land on (0, 4, 8, 12) glow dim amber.
 */
export function cellColour(i: number, s: number): string {
  if (s < 0) return BEATS.has(i) ? LOGO_AMBER : LOGO_INK;
  if (i === s) return LOGO_AMBER;
  const back = s - i;
  if (back === 1 || back === 2) return TRAIL[back - 1];
  return i % 4 === 0 && i < 13 ? LOGO_DIM_BEAT : LOGO_INK;
}
