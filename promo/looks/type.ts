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

const NAME: Record<string, string> = { kick: 'KICK', clap: 'CLAP', hat: 'HAT', open: 'OPEN HAT', bass: 'BASS' };
/** the pattern in numbers: it grows a line at a time, and is whole at the end to be saved */
export function recipe(g: G, score: Score, s: Stage, t: number, o: { y: number; ink: string; hot: string }) {
  const last = score.stages[score.stages.length - 1], { beat, parts } = score.reel;
  g.font = `400 21px ${MONO}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = o.ink;
  g.globalAlpha = 0.6; g.fillText(`${beat.bpm} BPM   SWING ${beat.mpc ?? 50}%`, 80, 222);
  if (s.index) parts.forEach(({ id }, i) => {
    const from = score.stages.find((q) => q.of === id)!.from, k = ease((t - from) / 0.25) * (s === last ? ease((s.to - t) / 0.12) : 1), y = o.y + i * 37, now = ((t - s.from) / s.step) % 16;
    if (!k) return;
    g.globalAlpha = k * (s.of === id || !s.of ? 1 : 0.45); g.fillStyle = o.ink; g.fillText(NAME[id], 80, y);
    steps(score, id).forEach((n, j) => { g.fillStyle = now >= n - 1 && now < n + 0.6 ? o.hot : o.ink; g.fillText(String(n), 270 + j * 58, y); });
  });
  g.globalAlpha = 1;
}
