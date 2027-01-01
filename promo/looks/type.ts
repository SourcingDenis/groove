/** Sizes, curves and the words every look shares. */
import { parseLine } from '../../src/beats/beat.ts';
import type { Beat, Score, Stage } from './score.ts';

export const W = 1080, H = 1920;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };
export const out = (x: number) => 1 - (1 - clamp(x)) ** 4;
export const SANS = '"Onest Variable"', MONO = '"Martian Mono Variable"';
export const FONTS = [`500 40px ${SANS}`, `700 40px ${SANS}`, `900 40px ${SANS}`, `400 40px ${MONO}`, `700 40px ${MONO}`];
export type G = CanvasRenderingContext2D;

/** A look: it draws any moment of the reel. */
export interface Look { draw(t: number, samples?: number, fps?: number): void }

/** lines that come up with their scene and go with it; *stars* take the accent. The first scene is there from the first frame. */
export function lines(g: G, s: Stage, t: number, say: string[], o: { x: number; y: number; size: number; lead?: number; ink: string; hot: string; align?: 'left' | 'center'; weight?: number }) {
  const gone = ease((s.to - t) / 0.09), lead = o.lead ?? 1.12;
  const set = (size: number) => { g.font = `${o.weight ?? 700} ${size}px ${SANS}`; g.letterSpacing = `${-size * 0.028}px`; };
  g.save(); set(o.size); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const wide = Math.max(...say.map((l) => g.measureText(l.replace(/\*/g, '')).width)); if (wide > W - 2 * 76) set((o.size * (W - 2 * 76)) / wide); // a long line makes its words smaller
  say.forEach((line, i) => {
    const k = s.index ? out((t - s.from - i * 0.05 + 0.02) / 0.3) : 1, words = line.split(/(\*[^*]+\*)/).filter(Boolean).map((w) => ({ text: w.replace(/\*/g, ''), hot: w[0] === '*' }));
    let x = o.x - (o.align === 'center' ? words.reduce((n, w) => n + g.measureText(w.text).width, 0) / 2 : 0);
    g.globalAlpha = k * gone;
    for (const w of words) { g.fillStyle = w.hot ? o.hot : o.ink; g.fillText(w.text, x, o.y + i * o.size * lead + (1 - k) * 22); x += g.measureText(w.text).width; }
  });
  g.restore();
}
/** the steps a part hits in the bar, counted from 1 */
export const steps = (score: Score, id: string) => [...new Set(score.bar(id).map((h) => h.n))].sort((a, b) => a - b);

export const NAME: Record<string, string> = { kick: 'Kick', snare: 'Snare', clap: 'Clap', rim: 'Rim', hat: 'Hat', open: 'Open hat', ride: 'Ride', shaker: 'Shaker', tom: 'Tom', conga: 'Conga', cowbell: 'Cowbell', bass: 'Bass', guitar: 'Guitar' };
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** a triad by its name, whichever of its notes is the lowest */
function chord(text: string) {
  const pcs = parseLine(`0:${text}`)![0].notes.map((n) => n % 12), has = (root: number, ...up: number[]) => up.every((u) => pcs.includes((root + u) % 12));
  const root = pcs.find((p) => has(p, 3, 7) || has(p, 4, 7)); return root === undefined ? text : ROOTS[root] + (has(root, 3, 7) ? 'm' : '');
}
/** how the beat swings */
export const feel = ({ mpc = 50, eighths }: Beat) => (mpc > 50 ? `swing ${mpc}%${eighths ? ' on eighths' : ''}` : 'straight');
/** what stands under a number: the note of a bass or the chord of a guitar, both of them when the second bar has another, the count of a roll */
export function under(score: Score, id: string) {
  if (id === 'bass' || id === 'guitar') {
    const out = new Map<number, string>();
    for (const m of (score.reel.beat.rows[id] ?? '').matchAll(/(\d+):([^*\s]+)/g)) { const n = (+m[1] % score.round) + 1, is = id === 'bass' ? m[2] : chord(m[2]), was = out.get(n); out.set(n, was && was !== is ? `${was}/${is}` : is); }
    return out;
  }
  return new Map(score.bar(id).filter((h) => h.roll > 1).map((h) => [h.n, `×${h.roll}`]));
}
/** softer than this is a ghost: its number is faint */
const GHOST = 0.31;
/** big numbers keep clear of what the app lays over a reel: its header, its buttons on the right, its caption below */
const SAFE = { left: 76, right: 944, top: 250, bottom: 1500 }, LABEL = 204;
/** where the numbers of the card stand: a line a drum, two when it has more than six hits, cut in the middle of the bar */
export function card(score: Score) {
  const rows = score.reel.parts.map(({ id }) => { const all = steps(score, id); return { id, lines: all.length > 6 ? [all.filter((n) => n <= score.round / 2), all.filter((n) => n > score.round / 2)].filter((l) => l.length) : [all], notes: under(score, id).size > 0 }; });
  const wide = Math.max(6, ...rows.flatMap((r) => r.lines.map((l) => l.length))), pitch = (SAFE.right - SAFE.left - LABEL) / wide, top = 560, room = SAFE.bottom - top;
  // in sizes of a number: a line, a line with something under its numbers, the least air between two drums
  const deep = (r: (typeof rows)[number]) => r.lines.length * (r.notes ? 1.66 : 1.16), need = rows.reduce((n, r) => n + deep(r) + 0.34, 0), size = Math.min(pitch * 0.75, room / need), gap = Math.min(size * 0.62, size * 0.34 + (room - need * size) / rows.length); let y = top + size * 0.72;
  return { size, rows: rows.map((r) => { const at = y, out = r.lines.flatMap((l, k) => l.map((n, j) => ({ n, x: SAFE.left + LABEL + (j + 0.5) * pitch, y: at + k * size * (r.notes ? 1.66 : 1.16) }))); y += deep(r) * size + gap; return { id: r.id, y: at, at: out, notes: r.notes }; }) };
}
/** the pattern in numbers: it grows a line at a time under the picture, and for the card it comes up and fills the screen */
export function recipe(g: G, score: Score, s: Stage, t: number, o: { y: number; ink: string; /** a colour a drum; none said: ink */ hue?: Record<string, string>; /** a number while it sounds */ hit?: string }) {
  const { beat, name } = score.reel, soft = score.reel.parts.some((p) => score.bar(p.id).some((h) => h.vel < GHOST)), last = score.stages.find((q) => q.card), up = (d = 0) => (last && t >= last.from ? out((t - last.from - d) / 0.55) : 0), big = card(score), now = ((((t - s.from) / s.step) % score.round) * 16) / score.round, head = up();
  const put = (text: string, x: number, y: number, size: number, weight: number, color: string, alpha: number, align: CanvasTextAlign = 'left') => { g.textAlign = align; g.font = `${weight} ${size}px ${SANS}`; g.letterSpacing = `${-size * 0.02}px`; g.globalAlpha = alpha; g.fillStyle = color; g.fillText(text, x, y); };
  g.save(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const tempo = `${beat.bpm} BPM    ${feel(beat)}${score.round > 16 ? '    2 bars' : ''}`; if (head < 1) put(tempo, 78, 222, 30, 500, o.ink, 0.6 * (1 - head)); if (head) put(tempo, SAFE.left + 4, 478 + (1 - head) * 30, 54, 500, o.ink, 0.9 * head); if (head && soft) put('faint = quiet', SAFE.right, 478 + (1 - head) * 30, 34, 500, o.ink, 0.55 * head, 'right');
  if (head && name) { g.font = `900 176px ${SANS}`; g.letterSpacing = '-3.52px'; put(name, SAFE.left - 6, 400 + (1 - head) * 30, Math.min(176, (176 * (SAFE.right - SAFE.left)) / g.measureText(name).width), 900, o.ink, head); }
  if (s.index) big.rows.forEach((row, i) => {
    const from = score.stages.find((q) => q.of === row.id)?.from ?? 0, k = ease((t - from) / 0.25), b = up(i * 0.035), y = o.y + i * 46, size = lerp(33, big.size, b), hue = o.hue?.[row.id] ?? o.ink, dim = s.of && s.of !== row.id ? 0.5 : 1;
    if (!k) return;
    put(NAME[row.id] ?? row.id, lerp(80, SAFE.left, b), lerp(y, row.y, b), lerp(33, 44, b), 600, o.ink, k * dim);
    const late = beat.late?.[row.id as 'hat'] ?? 0; if (late && b) put(`${Math.abs(late)} ms ${late > 0 ? 'late' : 'early'}`, SAFE.left, lerp(y, row.y, b) + 38, 29, 500, o.ink, 0.6 * ease((b - 0.7) / 0.3));
    const sub = under(score, row.id), two = [...sub.values()].some((x) => x.includes('/')); if (two && b) put('bar 1/bar 2', SAFE.left, lerp(y, row.y, b) + 38, 29, 500, o.ink, 0.6 * ease((b - 0.7) / 0.3));
    const faint = new Set(score.bar(row.id).filter((h) => h.vel < GHOST && h.roll === 1).map((h) => h.n));
    const when = new Map(score.bar(row.id).map((h) => [h.n, h.at]).reverse() as [number, number][]);
    row.at.forEach((q, j) => {
      const since = now - (when.get(q.n) ?? q.n - 1), hit = since >= 0 && since < 4 ? Math.exp(-since / 1.1) : 0, x = lerp(280 + j * (row.at.length > 12 ? 45 : 56), q.x, b), at = lerp(y, q.y, b), a = k * dim * (faint.has(q.n) ? 0.45 : 1);
      put(String(q.n), x, at, size * (1 + 0.1 * hit), 800, hue, a, 'center'); if (hit > 0.02) put(String(q.n), x, at, size * (1 + 0.1 * hit), 800, o.hit ?? '#ffffff', a * hit, 'center');
      if (b && sub.has(q.n)) put(sub.get(q.n)!, x, at + big.size * 0.56, big.size * (two ? 0.38 : 0.44), 500, o.ink, 0.7 * ease((b - 0.7) / 0.3), 'center');
    });
  });
  g.restore();
}
