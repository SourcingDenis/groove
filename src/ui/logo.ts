/**
 * The Groove mark: eight steps of a sequencer bent into a G, seven round the ring and the lit one its crossbar.
 * Pure geometry in a 512×512 box, shared by the site's animated logo (ui/Logo.svelte) and scripts/make-icon.mjs.
 */
export const LOGO_BG = '#111113';
export const LOGO_INK = '#ececee';
export const LOGO_AMBER = '#ffb400';

/** One step of the mark: an SVG element name and its attributes (fill left to the caller). */
export interface Cell { tag: 'path' | 'rect'; attrs: Record<string, string | number> }

const R1 = 98; // ring, inside and outside
const R2 = 184;
const GAP = 14; // the same clearance everywhere: between steps, and between the ring and the bar
const BAR = 80; // height of the crossbar
const ROUND = 12; // corner radius
const STEPS = 7; // on the ring
const MOUTH = 310; // where the ring ends, degrees clockwise from the bar

const at = (r: number, a: number) => `${+(256 + r * Math.cos(a)).toFixed(2)} ${+(256 + r * Math.sin(a)).toFixed(2)}`;

/**
 * Ring step `k`, counted clockwise from the one under the crossbar. The outline is drawn ROUND inside
 * the shape and stroked back out to it, which rounds the corners; the gaps are parallel, not wedges.
 */
function step(k: number): Cell {
  const lo = R1 + ROUND, hi = R2 - ROUND;
  const under = BAR / 2 + GAP; // the first step's top edge runs along the bar
  const a0 = Math.asin(under / ((R1 + R2) / 2));
  const part = ((MOUTH * Math.PI) / 180 - a0) / STEPS;
  const from = (r: number) => (k === 0 ? Math.asin((under + ROUND) / r) : a0 + k * part + Math.asin((GAP / 2 + ROUND) / r));
  const to = (r: number) => a0 + (k + 1) * part - Math.asin(((k === STEPS - 1 ? 0 : GAP / 2) + ROUND) / r);
  return { tag: 'path', attrs: { d: `M${at(hi, from(hi))}A${hi} ${hi} 0 0 1 ${at(hi, to(hi))}L${at(lo, to(lo))}A${lo} ${lo} 0 0 0 ${at(lo, from(lo))}Z`, 'stroke-width': ROUND * 2, 'stroke-linejoin': 'round' } };
}

const bar: Cell = { tag: 'rect', attrs: { x: 262, y: 256 - BAR / 2, width: 256 + R2 - 262, height: BAR, rx: ROUND } };

/**
 * The steps in the order a pen draws the G: from the top end of the mouth round anticlockwise to the
 * step under the crossbar, then the crossbar.
 */
export const CELLS: Cell[] = [6, 5, 4, 3, 2, 1, 0].map(step).concat(bar);

/** The step lit amber in the still mark: the crossbar. */
export const LIT = CELLS.length - 1;

/** Serialises a cell for a static SVG file. */
export const cellSvg = (c: Cell, fill: string) =>
  `<${c.tag} ${Object.entries(c.attrs).map(([k, v]) => `${k}="${v}"`).join(' ')} fill="${fill}"${c.tag === 'path' ? ` stroke="${fill}"` : ''}/>`;

/** The still mark, its beats lit. */
export const markSvg = () => CELLS.map((c, i) => cellSvg(c, i === LIT ? LOGO_AMBER : LOGO_INK)).join('');

function mix(a: string, b: string, t: number) {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('');
}
const TRAIL = mix(LOGO_INK, LOGO_AMBER, 0.4);

/** The cell under the playhead for a transport step since Play (-1 stopped): one lap of the letter per bar, a cell per 8th. */
export const barCell = (g: number) => (g < 0 ? -1 : Math.floor((g % 16) / 2));

/** Colour of cell `i` while the head is on cell `s` (-1 = stopped: the still mark). The head is amber, the cell behind it fading. */
export function cellColour(i: number, s: number): string {
  if (s < 0) return i === LIT ? LOGO_AMBER : LOGO_INK;
  if (i === s) return LOGO_AMBER;
  return s - i === 1 ? TRAIL : LOGO_INK;
}
