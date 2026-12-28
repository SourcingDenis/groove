/**
 * A beat's cover, drawn from its own pattern: every drum is a stripe across the card, a hit is a block of full colour as
 * long as it is strong, and the stripes come back mirrored at the bottom. Pure text; the site puts it on the page and
 * scripts/make-covers.mjs rasters it for link previews.
 */
import { GENRE_NAMES, lanes, stepsOf, type Beat, type GenreId } from './beat.ts';

export const COVER_W = 1200;
export const COVER_H = 630;
const STRIPES = 4;
export const STRIPE_H = 42;
/** from the card's edge to where the name begins */
const M = 64;

/** `stripes`: from the kick, in the middle, out to the edge */
export const PALETTES: Record<GenreId, { bg: string; ink: string; line: string; stripes: [string, string, string, string] }> = {
  house: { bg: '#2b2140', ink: '#fff3e0', line: '#ff7a59', stripes: ['#ff7a59', '#ffc145', '#5bc0be', '#9d8df1'] },
  techno: { bg: '#1b1d20', ink: '#f1f1ec', line: '#e8e23a', stripes: ['#e8e23a', '#c9ccd1', '#7f868f', '#4f8a8b'] },
  garage: { bg: '#12343b', ink: '#fdf6e3', line: '#f2a154', stripes: ['#f2a154', '#e8505b', '#c7e8d5', '#4aa3a2'] },
  breaks: { bg: '#5a2413', ink: '#fff1d6', line: '#ffb238', stripes: ['#ffb238', '#f26b21', '#f7dba7', '#79a89a'] },
  dnb: { bg: '#10253f', ink: '#eef6fb', line: '#4fd1c5', stripes: ['#4fd1c5', '#f6f36b', '#5a8fd8', '#c6d8ec'] },
  boombap: { bg: '#3a3227', ink: '#fbf0d9', line: '#d9573c', stripes: ['#d9573c', '#e6b450', '#8aa37b', '#c8b79a'] },
  trap: { bg: '#241226', ink: '#fbeefa', line: '#e84393', stripes: ['#e84393', '#f8c14b', '#8c6bd8', '#59c9d6'] },
  drill: { bg: '#262c35', ink: '#eef1f5', line: '#74b3e8', stripes: ['#74b3e8', '#e35d5d', '#aab6c4', '#5f7488'] },
  lofi: { bg: '#4a3a52', ink: '#fdeee2', line: '#f5a889', stripes: ['#f5a889', '#f4d58d', '#9ec5ab', '#b59bc9'] },
  dembow: { bg: '#0f4a43', ink: '#fff6df', line: '#ffcb3d', stripes: ['#ffcb3d', '#ff6f59', '#7fd8be', '#f49ac1'] },
  amapiano: { bg: '#5b1f33', ink: '#ffeedd', line: '#f59b3a', stripes: ['#f59b3a', '#f3d250', '#e8607a', '#72b7a8'] },
  electro: { bg: '#171b4d', ink: '#eef0ff', line: '#3ddad7', stripes: ['#3ddad7', '#ff5fa2', '#f7e14c', '#7c83fd'] },
};

const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The rows that make the stripes, from the middle out: the drums in the beat's order, then the lines. */
export const striped = (b: Beat) => lanes(b).slice(0, STRIPES);

/** how wide a letter of Martian Mono is, in its own size */
const ADVANCE = 0.75;
/** The whole card. `font`: a CSS font-family that is Martian Mono: its letters are all of one width, so the name can be fitted. */
export function coverSvg(b: Beat, font = 'var(--mono)'): string {
  const p = PALETTES[b.genre];
  const col = COVER_W / stepsOf(b);
  const rows = striped(b);
  const n = (x: number) => +x.toFixed(2);
  const stripes = rows.map((lane, i) => {
    const out = rows.length - 1 - i;
    const blocks = (y: number) => lane.hits.map((h) => `M${n(h.step * col)} ${y}h${n(col * Math.max(0.3, h.vel))}v${STRIPE_H}h${n(-col * Math.max(0.3, h.vel))}z`).join('');
    const top = out * STRIPE_H, bottom = COVER_H - (out + 1) * STRIPE_H;
    const band = (y: number) => `M0 ${y}h${COVER_W}v${STRIPE_H}H0z`;
    return `<path fill="${mix(p.bg, p.stripes[i], 0.24)}" d="${band(top)}${band(bottom)}"/><path fill="${p.stripes[i]}" d="${blocks(top)}${blocks(bottom)}"/>`;
  }).join('');
  const name = b.name.toUpperCase();
  const px = Math.min(150, (COVER_W - 2 * M) / (name.length * ADVANCE));
  const text = (x: number, y: number, size: number, s: string, extra = '') => `<text x="${x}" y="${y}" font-size="${n(size)}" fill="${p.ink}" ${extra}>${esc(s)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COVER_W} ${COVER_H}" font-family="${font}" font-weight="800" aria-hidden="true">`
    + `<rect width="${COVER_W}" height="${COVER_H}" fill="${p.bg}"/>${stripes}`
    + text(M - 4, 332, px, name)
    + `<rect y="356" width="${COVER_W}" height="20" fill="${p.line}"/>`
    + text(M, 424, 34, `${GENRE_NAMES[b.genre].toUpperCase()} / ${b.bpm} BPM`)
    + text(COVER_W - M, 424, 34, 'GROOVE', 'text-anchor="end"')
    + '</svg>';
}
