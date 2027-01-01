/** The word. Five letters, five drums: in each letter one part is red, and that part plays. */
import { build, HOUSE, PARTS } from './beat.ts';
import type { Reel, Score } from './score.ts';
import { clamp, ease, H, lines, recipe, W, type G, type Look } from './type.ts';

export const reel: Reel = { id: 'word', parts: PARTS, beat: HOUSE, scenes: build([
  ['Every letter', 'is a drum.'], ['H is the kick.'], ['O is the clap.'], ['U is the hats.'], ['S is the open hat.'], ['E is the bass.'], ["That's how you", 'spell house.'],
]) };

const PAPER = '#e9e5dc', INK = '#0d0d0c', RED = '#ff3a17', OFF = '#cfcabf';
/** letter width, stroke, gap, the line they stand on, their height */
const LW = 178, S = 62, GAP = 14, BASE = 1316, TALL = 730, X0 = (W - 5 * LW - 4 * GAP) / 2;

/** nothing starts at full size, not even a hit */
const hitIn = (a: number) => 1 - Math.exp(-a / 0.009);

class Word implements Look {
  private tmp = Object.assign(document.createElement('canvas'), { width: W, height: H });
  constructor(readonly score: Score, readonly front: HTMLCanvasElement) {}
  /** seconds since the last hit of a part and to the next one, its strength, and the gap they stand in */
  private near(id: string, t: number) {
    const k = this.score.part(id), { prev, next } = this.score.pair(k, t), on = this.score.at(t).on[k];
    return { a: prev && on ? prev.age : 9, b: next && on ? -next.age : 9, hit: prev?.hit, vel: prev?.hit.vel ?? 0, soon: next?.hit, on };
  }
  private bar(g: G, x: number, y: number, w: number, h: number) { g.fillRect(x, y, w, h); }
  private one(g: G, t: number) {
    const top = BASE - TALL, mid = S / 2, R = (LW - S) / 2, kick = this.near('kick', t), jolt = kick.on ? hitIn(kick.a) * Math.exp(-kick.a / 0.06) : 0;
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.lineWidth = S; g.lineCap = 'butt'; g.lineJoin = 'round';
    const letter = (i: number, id: string, draw: (x: number, ink: string, red: string, n: ReturnType<Word['near']>) => void) => {
      const n = this.near(id, t); g.save(); if (i) g.translate(0, -16 * jolt); draw(X0 + i * (LW + GAP), n.on ? INK : OFF, n.on ? RED : OFF, n); g.restore();
    };
    // H: the crossbar is the beater. It climbs, falls on the floor with the kick and springs back; the letter gives under it
    letter(0, 'kick', (x, ink, red, { a, b, on }) => {
      const y = top + (on ? 180 * hitIn(a) * Math.exp(-a / 0.09) * Math.cos(a * 15) : 0), floor = BASE - S, rest = BASE - TALL * 0.5;
      const down = on ? Math.exp(-a / 0.075) : 0, up = on ? ease(1 - b / 0.3) * (1 - down) : 0, fall = on ? clamp(1 - b / 0.04) ** 2 : 0, bar = rest - 190 * up + (floor - rest) * down;
      g.fillStyle = ink; this.bar(g, x, y, S, BASE - y); this.bar(g, x + LW - S, y, S, BASE - y);
      g.fillStyle = red; this.bar(g, x + S, bar + (floor - bar) * fall, LW - 2 * S, S);
    });
    // O: two hands. They part while they wait, and meet on the clap
    letter(1, 'clap', (x, ink, red, { a, b, on }) => {
      const open = on ? 158 * ease(a / 0.55) * (b < 0.07 ? 1 - ease(1 - b / 0.07) : 1) : 0, m = BASE - TALL / 2, hop = on ? 26 * hitIn(a) * Math.exp(-a / 0.05) : 0;
      g.strokeStyle = ink; g.beginPath(); g.moveTo(x + mid, m); g.lineTo(x + mid, BASE - mid - R); g.arc(x + LW / 2, BASE - mid - R, R, Math.PI, 0, true); g.lineTo(x + LW - mid, m); g.stroke();
      const y = m - open + hop; g.strokeStyle = red; g.beginPath(); g.moveTo(x + mid, y); g.lineTo(x + mid, top + mid + R - open + hop); g.arc(x + LW / 2, top + mid + R - open + hop, R, Math.PI, 0); g.lineTo(x + LW - mid, y); g.stroke();
    });
    // U: two sticks, left and right in turn
    letter(2, 'hat', (x, ink, red, { a, b, hit, vel, on, soon }) => {
      const last = (hit?.n ?? 0) % 2;
      g.fillStyle = ink; g.strokeStyle = ink; g.beginPath(); g.moveTo(x + mid, top + 90); g.lineTo(x + mid, BASE - mid - R); g.arc(x + LW / 2, BASE - mid - R, R, Math.PI, 0, true); g.lineTo(x + LW - mid, top + 90); g.stroke();
      for (const n of [0, 1]) {
        const xx = n ? x + LW - S : x, d = !on ? 0 : n === last ? -55 * vel * hitIn(a) * Math.exp(-a / 0.045) : 150 * (soon?.vel ?? 0.6) * ease(1.3 - b / 0.1) * ease(b / 0.03);
        this.bar(g, xx, top + 90 - Math.max(0, d), S, 10 + Math.max(0, d)); g.fillStyle = red; this.bar(g, xx, top - d, S, 140); g.fillStyle = ink;
      }
    });
    // S: it opens upwards, and the next closed hat shuts it
    letter(3, 'open', (x, ink, red, { a, on }) => {
      const hat = this.near('hat', t), stop = hat.on ? Math.max(0, ...this.score.near(this.score.part('hat'), t, a - 0.001, 0).map((h) => h.age)) : Math.max(0, a - 0.16), d = on ? 250 * (1 - Math.exp(-a / 0.03)) * Math.exp(-a / 0.5) * (1 - ease(stop / 0.055)) : 0;
      const m = BASE - TALL * 0.5, xl = x + mid, xr = x + LW - mid, cx = x + LW / 2, tt = top + mid + R - d, bb = BASE - mid - R;
      g.strokeStyle = ink; g.beginPath(); g.moveTo(xl, bb - 90); g.lineTo(xl, bb); g.arc(cx, bb, R, Math.PI, 0, true); g.lineTo(xr, m + 130); g.bezierCurveTo(xr, m + 30, xl, m - 30, xl, m - 130); g.stroke();
      g.strokeStyle = red; g.beginPath(); g.moveTo(xl, m - 129); g.lineTo(xl, tt); g.arc(cx, tt, R, Math.PI, 0); g.lineTo(xr, tt + 90); g.stroke();
    });
    // E: three arms, the higher the note the higher the arm
    letter(4, 'bass', (x, ink, red, { a, hit, on }) => {
      const note = hit?.notes[0] ?? 0, arm = note >= 35 ? 0 : note >= 33 ? 1 : 2, len = hit?.len ?? 0.1, go = on ? (1 - Math.exp(-a / 0.018)) * (a < len ? 1 - 0.35 * (a / len) : 0.65 * Math.exp(-(a - len) / 0.05)) : 0;
      g.fillStyle = ink; this.bar(g, x, top, S, TALL);
      [top, BASE - TALL / 2 - S / 2, BASE - S].forEach((y, i) => { const d = i === arm ? go : 0; g.fillStyle = red; this.bar(g, x + S, y - d * 16, LW - S - (i === 1 ? 14 : 0) + d * 150, S + d * 32); });
    });
    g.fillStyle = INK; g.fillRect(X0, BASE + 14 + 10 * jolt, W - 2 * X0, 6);
  }
  draw(t: number, samples = 1, fps = 30) {
    const g = this.front.getContext('2d')!, k = this.tmp.getContext('2d')!, n = Math.max(1, Math.min(16, samples)), s = this.score.at(t);
    for (let i = 0; i < n; i++) { this.one(k, t + (n > 1 ? ((i + 0.5) / n - 0.5) * (0.45 / fps) : 0)); g.globalAlpha = 1 / (i + 1); g.drawImage(this.tmp, 0, 0); }
    g.globalAlpha = 1; lines(g, s, t, s.say ?? [], { x: 64, y: 306, size: 76, ink: INK, hot: RED });
    recipe(g, this.score, s, t, { y: 1382, ink: INK, hit: RED });
  }
}
export const make = (score: Score, front: HTMLCanvasElement): Look => new Word(score, front);
