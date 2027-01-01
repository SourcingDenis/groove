/** The words behind the puppet, and the pattern under it when it is time to save it. */
import type { Score } from './score.ts';

export const W = 1080, H = 1920;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
export const ease = (x: number) => x * x * (3 - 2 * x);
export const out = (x: number) => 1 - (1 - x) ** 4;
const BIG = '"Sofia Sans Extra Condensed Variable"', MONO = '"Martian Mono Variable"';
export const FONTS = [`900 40px ${BIG}`, `500 40px ${MONO}`, `800 40px ${MONO}`];
/** Instagram's own bar is above, its buttons to the right of the lower half, the caption below 1500 */
const LEFT = 70, WIDE = 940, TOP = 236, INK = '#f4ecdf';

type G = CanvasRenderingContext2D;
export function drawBack(g: G, score: Score, t: number) {
  const s = score.at(t), x = t - s.from, { strings } = score.reel;
  g.globalAlpha = 1; g.fillStyle = '#050506'; g.fillRect(0, 0, W, H);
  // the lamp's beam in the dust
  g.save(); g.filter = 'blur(46px)';
  const beam = g.createLinearGradient(0, 380, 0, 1420); beam.addColorStop(0, 'rgba(255,214,160,0)'); beam.addColorStop(0.35, 'rgba(255,206,150,.10)'); beam.addColorStop(1, 'rgba(255,196,130,.02)');
  g.fillStyle = beam; g.beginPath(); g.moveTo(400, 300); g.lineTo(600, 300); g.lineTo(940, 1420); g.lineTo(140, 1420); g.fill(); g.restore();

  const lines = s.say.map((l) => l.split(/(\*[^*]+\*)/).filter(Boolean).map((w) => ({ text: w.replace(/\*/g, ''), hot: w[0] === '*' })));
  if (!lines.length) return;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `900 100px ${BIG}`; g.letterSpacing = '-1px';
  const widest = Math.max(...lines.map((l) => g.measureText(l.map((w) => w.text).join('')).width)), size = Math.min(lines.length > 1 ? 236 : 290, (100 * WIDE) / widest), lead = size * 0.8;
  g.font = `900 ${size}px ${BIG}`; g.letterSpacing = `${-size * 0.01}px`;
  const color = strings.find((q) => q.id === (s.of ?? s.cut))?.color ?? '#ffb347';
  const gone = ease(clamp((s.to - t) / 0.1));
  lines.forEach((l, i) => {
    // the hook is there on the first frame
    const k = s.index ? out(clamp((x - i * 0.07 + 0.03) / 0.3)) : 1, base = TOP + size * 0.7 + i * lead;
    let at = LEFT - size * 0.02;
    g.save(); g.beginPath(); g.rect(0, base - size * 0.74, W, size * 0.9); g.clip(); g.globalAlpha = gone;
    for (const w of l) { g.fillStyle = w.hot ? color : INK; g.fillText(w.text, at, base + (1 - k) * size * 0.85); at += g.measureText(w.text).width; }
    g.restore();
  });
}

export function drawFront(g: G, score: Score, t: number) {
  const s = score.at(t), x = t - s.from, { strings } = score.reel;
  if (!s.card) return;
  const y0 = 1322, row = 31, left = 232, cell = 46, names = strings.flatMap((q) => q.voices.filter((v) => s.now.rows[v]).map((v) => ({ v, color: q.color, label: { kick: 'KICK', snare: 'SNARE', clap: 'CLAP', rim: 'RIM', hat: 'HAT', open: 'OPEN', ride: 'RIDE', shaker: 'SHAKER', tom: 'TOM', conga: 'CONGA', cowbell: 'BELL', bass: 'BASS' }[v] })));
  const now = ((t - s.from) / s.step) % 16, k = ease(clamp(x / 0.35)) * ease(clamp((s.to - t - 0.15) / 0.3));
  g.globalAlpha = k; g.textBaseline = 'middle'; g.letterSpacing = '0px'; g.textAlign = 'left';
  names.forEach(({ v, color, label }, i) => {
    const y = y0 + i * row, text = s.now.rows[v]!, hits = new Map<number, number>();
    if (v === 'bass') for (const m of text.matchAll(/(\d+):\S+?(?:\*(\d+))?(?=\s|$)/g)) { if (+m[1] < 16) hits.set(+m[1], 0.85); } else [...text.replace(/\s/g, '')].slice(0, 16).forEach((c, n) => c !== '.' && hits.set(n, ({ X: 1, x: 0.85, o: 0.55, '-': 0.3 } as Record<string, number>)[c] ?? 0.7));
    g.fillStyle = color; g.font = `800 19px ${MONO}`; g.fillText(label, LEFT, y + 11);
    for (let n = 0; n < 16; n++) {
      const vel = hits.get(n), live = vel && now >= n && now < n + 1.4 && x > 0;
      g.globalAlpha = k * (vel ? 0.35 + 0.65 * vel : n % 4 ? 0.1 : 0.2); g.fillStyle = vel ? (live ? '#ffffff' : color) : '#ffffff';
      g.fillRect(left + n * cell, y, cell - 6, 23); g.globalAlpha = k;
    }
  });
  g.fillStyle = INK; g.font = `500 21px ${MONO}`; g.globalAlpha = k * 0.75; g.fillText(s.card, LEFT, y0 + names.length * row + 24); g.globalAlpha = 1;
}
