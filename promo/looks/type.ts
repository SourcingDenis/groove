/** Sizes, curves and the words every look shares. */
import type { Score, Stage } from './score.ts';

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
  g.save(); g.font = `${o.weight ?? 700} ${o.size}px ${SANS}`; g.letterSpacing = `${-o.size * 0.028}px`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  say.forEach((line, i) => {
    const k = s.index ? out((t - s.from - i * 0.05 + 0.02) / 0.3) : 1, words = line.split(/(\*[^*]+\*)/).filter(Boolean).map((w) => ({ text: w.replace(/\*/g, ''), hot: w[0] === '*' }));
    let x = o.x - (o.align === 'center' ? words.reduce((n, w) => n + g.measureText(w.text).width, 0) / 2 : 0);
    g.globalAlpha = k * gone;
    for (const w of words) { g.fillStyle = w.hot ? o.hot : o.ink; g.fillText(w.text, x, o.y + i * o.size * lead + (1 - k) * 22); x += g.measureText(w.text).width; }
  });
  g.restore();
}
/** the steps a part hits in the first bar, counted from 1 */
export const steps = (score: Score, id: string) => [...new Set(score.reel.parts[score.part(id)].voices.flatMap((v) => { const r = score.reel.beat.rows[v] ?? ''; return v === 'bass' ? [...r.matchAll(/(\d+):/g)].map((m) => +m[1]).filter((n) => n < 16) : [...r.replace(/\s/g, '')].slice(0, 16).flatMap((c, n) => (c === '.' ? [] : [n])); }))].sort((a, b) => a - b).map((n) => n + 1);

const NAME: Record<string, string> = { kick: 'Kick', clap: 'Clap', hat: 'Hat', open: 'Open hat', bass: 'Bass' };
/** big numbers keep clear of what the app lays over a reel: its header, its buttons on the right, its caption below */
const SAFE = { left: 76, right: 944, top: 250, bottom: 1500 }, LABEL = 204;
/** where the numbers of the card stand: a line a drum, two when it has more than six hits, cut in the middle of the bar */
export function card(score: Score) {
  const rows = score.reel.parts.map(({ id, voices }) => { const all = steps(score, id); return { id, lines: all.length > 6 ? [all.filter((n) => n <= 8), all.filter((n) => n > 8)].filter((l) => l.length) : [all], notes: voices.includes('bass') }; });
  const wide = Math.max(6, ...rows.flatMap((r) => r.lines.map((l) => l.length))), pitch = (SAFE.right - SAFE.left - LABEL) / wide, top = 560, count = rows.reduce((n, r) => n + r.lines.length, 0), room = SAFE.bottom - top;
  let size = pitch * 0.75; const tall = (z: number) => count * z * 1.16 + rows.length * z * 0.34 + (rows.some((r) => r.notes) ? z * 0.5 : 0); if (tall(size) > room) size *= room / tall(size);
  const gap = Math.min(size * 0.62, size * 0.34 + (room - tall(size)) / rows.length); let y = top + size * 0.72;
  return { size, rows: rows.map((r) => { const at = y, out = r.lines.flatMap((l, k) => l.map((n, j) => ({ n, x: SAFE.left + LABEL + (j + 0.5) * pitch, y: at + k * size * 1.16 }))); y += r.lines.length * size * 1.16 + gap + (r.notes ? size * 0.5 : 0); return { id: r.id, y: at, at: out, notes: r.notes }; }) };
}
/** the pattern in numbers: it grows a line at a time under the picture, and for the card it comes up and fills the screen */
export function recipe(g: G, score: Score, s: Stage, t: number, o: { y: number; ink: string; /** a colour a drum; none said: ink */ hue?: Record<string, string>; /** a number while it sounds */ hit?: string }) {
  const { beat, name } = score.reel, last = score.stages.find((q) => q.card), up = (d = 0) => (last && t >= last.from ? out((t - last.from - d) / 0.55) : 0), big = card(score), now = ((t - s.from) / s.step) % 16, head = up();
  const put = (text: string, x: number, y: number, size: number, weight: number, color: string, alpha: number, align: CanvasTextAlign = 'left') => { g.textAlign = align; g.font = `${weight} ${size}px ${SANS}`; g.letterSpacing = `${-size * 0.02}px`; g.globalAlpha = alpha; g.fillStyle = color; g.fillText(text, x, y); };
  g.save(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const tempo = `${beat.bpm} BPM    swing ${beat.mpc ?? 50}%`; if (head < 1) put(tempo, 78, 222, 30, 500, o.ink, 0.6 * (1 - head)); if (head) put(tempo, SAFE.left + 4, 478 + (1 - head) * 30, 54, 500, o.ink, 0.9 * head);
  if (head && name) put(name, SAFE.left - 6, 400 + (1 - head) * 30, 176, 900, o.ink, head);
  if (s.index) big.rows.forEach((row, i) => {
    const from = score.stages.find((q) => q.of === row.id)?.from ?? 0, k = ease((t - from) / 0.25), b = up(i * 0.035), y = o.y + i * 46, size = lerp(33, big.size, b), hue = o.hue?.[row.id] ?? o.ink, dim = s.of && s.of !== row.id ? 0.5 : 1;
    if (!k) return;
    put(NAME[row.id] ?? row.id, lerp(80, SAFE.left, b), lerp(y, row.y, b), lerp(33, 44, b), 600, o.ink, k * dim);
    const sung = row.notes ? new Map([...(beat.rows.bass ?? '').matchAll(/(\d+):([^*\s]+)/g)].map((m) => [+m[1] + 1, m[2]])) : null;
    row.at.forEach((q, j) => {
      const since = now - (q.n - 1), hit = since >= 0 && since < 4 ? Math.exp(-since / 1.1) : 0, x = lerp(280 + j * 56, q.x, b), at = lerp(y, q.y, b);
      put(String(q.n), x, at, size * (1 + 0.1 * hit), 800, hue, k * dim, 'center'); if (hit > 0.02) put(String(q.n), x, at, size * (1 + 0.1 * hit), 800, o.hit ?? '#ffffff', k * dim * hit, 'center');
      if (sung && b) put(sung.get(q.n) ?? '', x, at + big.size * 0.56, big.size * 0.44, 500, o.ink, 0.7 * ease((b - 0.7) / 0.3), 'center');
    });
  });
  g.restore();
}
