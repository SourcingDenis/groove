/**
 * The body: nineteen points held together by sticks. The strings draw the points to where the dance wants them; a limb whose
 * string is silent only hangs, and without the legs' string everything falls. Worked out once for the whole reel, in small steps.
 */
import type { Score } from './score.ts';

export type V3 = [number, number, number];
const P = {
  pelvis: [0, 0.94, 0], chest: [0, 1.2, 0.01], neck: [0, 1.42, 0], head: [0, 1.6, 0.015],
  shL: [-0.185, 1.375, 0], shR: [0.185, 1.375, 0], elL: [-0.27, 1.1, -0.02], elR: [0.27, 1.1, -0.02], haL: [-0.29, 0.84, 0.06], haR: [0.29, 0.84, 0.06],
  hiL: [-0.095, 0.9, 0], hiR: [0.095, 0.9, 0], knL: [-0.12, 0.49, 0.03], knR: [0.12, 0.49, 0.03], ftL: [-0.13, 0.075, 0], ftR: [0.13, 0.075, 0], toL: [-0.16, 0.03, 0.15], toR: [0.16, 0.03, 0.15],
} as const satisfies Record<string, V3>;
export type Point = keyof typeof P;
export const POINTS = Object.keys(P) as Point[];
const I = Object.fromEntries(POINTS.map((p, i) => [p, i])) as Record<Point, number>;
const N = POINTS.length, RATE = 240, KEEP = 2;

const dist = (a: Point, b: Point) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1], P[a][2] - P[b][2]);
/** [a, b, shortest, longest] */
type Stick = [number, number, number, number];
const rod = (a: Point, b: Point, lo = 1, hi = 1): Stick => [I[a], I[b], dist(a, b) * lo, dist(a, b) * hi];
const apart = (a: Point, b: Point, d: number): Stick => [I[a], I[b], d, 9];
const STICKS: Stick[] = [
  rod('pelvis', 'chest'), rod('chest', 'neck'), rod('pelvis', 'neck', 0.93), rod('neck', 'head'), rod('shL', 'shR'), rod('neck', 'shL'), rod('neck', 'shR'), rod('chest', 'shL'), rod('chest', 'shR'),
  rod('hiL', 'hiR'), rod('pelvis', 'hiL'), rod('pelvis', 'hiR'), rod('chest', 'hiL', 0.96, 1.04), rod('chest', 'hiR', 0.96, 1.04), rod('shL', 'hiL', 0.9, 1.06), rod('shR', 'hiR', 0.9, 1.06), rod('shL', 'hiR', 0.9, 1.06), rod('shR', 'hiL', 0.9, 1.06),
  rod('shL', 'elL'), rod('elL', 'haL'), rod('shR', 'elR'), rod('elR', 'haR'), rod('hiL', 'knL'), rod('knL', 'ftL'), rod('hiR', 'knR'), rod('knR', 'ftR'),
  rod('ftL', 'toL'), rod('ftR', 'toR'), rod('knL', 'toL', 0.78, 1.12), rod('knR', 'toR', 0.78, 1.12),
  apart('head', 'chest', 0.33), apart('head', 'shL', 0.2), apart('head', 'shR', 0.2), apart('haL', 'haR', 0.05), apart('haL', 'pelvis', 0.19), apart('haR', 'pelvis', 0.19), apart('haL', 'chest', 0.17), apart('haR', 'chest', 0.17),
  apart('elL', 'chest', 0.19), apart('elR', 'chest', 0.19), apart('elL', 'pelvis', 0.2), apart('elR', 'pelvis', 0.2), apart('knL', 'knR', 0.13), apart('ftL', 'ftR', 0.14), apart('knL', 'chest', 0.27), apart('knR', 'chest', 0.27), apart('hiL', 'ftL', 0.3), apart('hiR', 'ftR', 0.3), apart('head', 'knL', 0.2), apart('head', 'knR', 0.2), apart('haL', 'head', 0.16), apart('haR', 'head', 0.16),
];
const FAT: Record<Point, number> = { pelvis: 0.11, chest: 0.11, neck: 0.06, head: 0.105, shL: 0.06, shR: 0.06, elL: 0.04, elR: 0.04, haL: 0.03, haR: 0.03, hiL: 0.08, hiR: 0.08, knL: 0.055, knR: 0.055, ftL: 0.045, ftR: 0.045, toL: 0.025, toR: 0.025 };

const clamp = (x: number) => Math.min(1, Math.max(0, x)), ease = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); }, lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** the middle joint of two bones from a to b, bent towards `pole` */
function bend(a: V3, b: V3, la: number, lb: number, pole: V3): V3 {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], full = Math.hypot(...d) || 1e-6, l = Math.min(full, la + lb - 1e-4), u = d.map((x) => x / full) as V3;
  const x = (la * la - lb * lb + l * l) / (2 * l), h = Math.sqrt(Math.max(0, la * la - x * x)), k = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const p = pole.map((q, i) => q - k * u[i]) as V3, pl = Math.hypot(...p) || 1;
  return [0, 1, 2].map((i) => a[i] + u[i] * x + (p[i] / pl) * h) as V3;
}

/** Where the dance wants every point, all strings pulling. */
function wanted(s: Score, t: number): Record<Point, V3> {
  const legs = s.limb('legs'), hands = s.limb('hands'), head = s.limb('head'), hips = s.limb('hips'), lift = s.limb('chest');
  const K = s.bump(legs, t, 0.09, 0.15), C = clamp(s.bump(hands, t, 0.17, 0.11, undefined, 0.05) * 1.25), H = s.bump(head, t, 0.07, 0.08), O = Math.max(s.bump(head, t, 0.1, 0.13, 'open'), s.bump(lift, t, 0.1, 0.13));
  // the weight goes from foot to foot, and lands with the kick
  const { prev, next } = s.pair(legs, t), side = (n: number) => (n % 2 ? 1 : -1);
  const gap = prev && next ? prev.age - next.age : 1, go = Math.min(0.36, gap * 0.85), u = next ? clamp(1 + next.age / go) : 0;
  const from = prev ? side(prev.hit.n) : 0, to = next && go > 0 ? side(next.hit.n) : from, w = lerp(from, to, ease(u));
  // the hips land with the bass
  const b = s.pair(hips, t), h0 = b.prev ? side(b.prev.hit.n) : 0, h1 = b.next ? side(b.next.hit.n) : 0;
  const sway = lerp(h0, h1, b.next ? ease(1 + b.next.age / 0.15) : 0) * s.alive(hips, t), deep = s.bump(hips, t, 0.12, 0.2) * s.alive(hips, t);

  const x = w * 0.035 + sway * 0.085, y = 0.945 - 0.085 * K - 0.02 * deep + 0.018 * Math.sin(u * Math.PI);
  const at = (p: V3): V3 => p;
  const pelvis = at([x, y, -0.02 - 0.05 * K - 0.02 * deep]), chest = at([w * 0.03 - sway * 0.035, y + 0.255, 0.02 + 0.045 * K + 0.04 * O]), neck = at([w * 0.02 - sway * 0.04, y + 0.47 + 0.01 * O, 0.02 + 0.05 * K]);
  const tilt = sway * 0.028, twist = (w * 0.035 + sway * 0.05);
  const out = { pelvis, chest, neck } as Record<Point, V3>;
  for (const [L, sgn] of [['L', -1], ['R', 1]] as const) {
    const hip: V3 = [pelvis[0] + sgn * 0.095, y - 0.04 + sgn * tilt, pelvis[2] - sgn * twist], foot = side(next?.hit.n ?? 0) === sgn && next;
    const up = foot ? Math.sin(Math.PI * Math.pow(u, 0.8)) : 0, wide = 0.135 + 0.05 * ((side(prev?.hit.n ?? 0) === sgn ? 1 - ease(u) : 0) + (foot ? ease(u) : 0));
    const ft: V3 = [sgn * wide, 0.075 + 0.17 * up, 0.02 + 0.1 * up];
    out[`hi${L}`] = hip; out[`ft${L}`] = ft; out[`to${L}`] = [ft[0] + sgn * 0.045, 0.03 + 0.17 * up - 0.05 * up, ft[2] + 0.145];
    out[`kn${L}`] = bend(hip, ft, dist('hiL', 'knL'), dist('knL', 'ftL'), [sgn * 0.45, 0, 1]);
    const sh: V3 = [neck[0] + sgn * 0.185, neck[1] - 0.045 + 0.055 * O - sgn * tilt * 0.8, neck[2] + sgn * twist * 0.9];
    const swing = Math.sin(u * Math.PI) * 0.03 + sgn * w * 0.055;
    const rest: V3 = [neck[0] + sgn * (0.3 + 0.05 * O), y + 0.13 + swing + 0.05 * O, 0.25 + swing * 0.8], clap: V3 = [neck[0] + sgn * 0.022, y + 0.27, 0.33];
    // they open before they meet
    const wind = hands >= 0 ? s.bump(hands, t + 0.16, 0.16, 0.05) * (1 - C) : 0;
    const ha = rest.map((q, i) => lerp(q, clap[i], C)) as V3; ha[0] += sgn * 0.1 * wind; ha[1] += 0.14 * wind;
    out[`sh${L}`] = sh; out[`ha${L}`] = ha; out[`el${L}`] = bend(sh, ha, dist('shL', 'elL'), dist('elL', 'haL'), [sgn * 0.9, -0.55, -0.5]);
  }
  const nod = 0.06 + 0.62 * H, roll = -w * 0.1 - sway * 0.14;
  out.head = [neck[0] + Math.sin(roll) * 0.18, neck[1] + 0.18 * Math.cos(nod), neck[2] + 0.18 * Math.sin(nod)];
  return out;
}

const GROUP: Record<Point, 'legs' | 'hands' | 'head'> = Object.fromEntries(POINTS.map((p) => [p, p === 'head' ? 'head' : /^(el|ha)/.test(p) ? 'hands' : 'legs'])) as never;

export class Puppet {
  private frames: Float32Array;
  private count: number;
  constructor(private score: Score) {
    const pos = new Float64Array(N * 3), old = new Float64Array(N * 3), steps = Math.round(score.seconds * RATE);
    POINTS.forEach((p, i) => P[p].forEach((v, k) => { pos[i * 3 + k] = old[i * 3 + k] = v; }));
    this.count = Math.floor(steps / KEEP); this.frames = new Float32Array(this.count * N * 3);
    const dt = 1 / RATE, legs = score.limb('legs'), strOf = { legs, hands: score.limb('hands'), head: score.limb('head') };
    let fallen = false;
    // a lap to get going, and the lap that is kept: it ends the way it began
    for (let i = -steps; i < steps; i++) {
      const t = i / RATE, want = wanted(score, t + 0.03), stand = score.alive(legs, t);
      if (!stand && !fallen) for (const [p, vx, vz] of [['pelvis', 0.5, -0.5], ['chest', 0.15, 0.25], ['knL', 0.2, 1.2], ['knR', 0.9, 1.1]] as const) { old[I[p] * 3] -= vx * dt; old[I[p] * 3 + 2] -= vz * dt; }
      fallen = !stand;
      for (let n = 0; n < N; n++) {
        const p = POINTS[n], g = GROUP[p], a = score.alive(strOf[g], t) * stand, k = a * a * (g === 'legs' ? 0.2 : g === 'head' ? 0.16 : 0.12);
        for (let c = 0; c < 3; c++) {
          const j = n * 3 + c, v = (pos[j] - old[j]) * (a ? 0.93 : 0.996);
          old[j] = pos[j];
          pos[j] += v - (c === 1 ? 9.8 * dt * dt * (1 - a * 0.9) : 0) + (want[p][c] - pos[j] - v) * k;
        }
      }
      // a string that still plays goes on pulling at what lies on the floor
      if (!stand) for (const g of ['head', 'hands'] as const) {
        const str = strOf[g];
        if (str >= 0) for (const { hit, age } of score.near(str, t, dt * 0.999, 0)) if (age >= 0) for (const p of g === 'head' ? ['head'] as const : hit.n % 2 ? ['haL'] as const : ['haR'] as const) old[I[p] * 3 + 1] -= hit.vel * (g === 'head' ? 1.5 : 2.7) * dt;
      }
      for (let it = 0; it < 14; it++) {
        for (const [a, b, lo, hi] of STICKS) {
          const A = a * 3, B = b * 3, x = pos[B] - pos[A], y = pos[B + 1] - pos[A + 1], z = pos[B + 2] - pos[A + 2], d = Math.hypot(x, y, z) || 1e-6, l = d < lo ? lo : d > hi ? hi : d;
          if (l === d) continue;
          const k = ((d - l) / d) * 0.5;
          pos[A] += x * k; pos[A + 1] += y * k; pos[A + 2] += z * k; pos[B] -= x * k; pos[B + 1] -= y * k; pos[B + 2] -= z * k;
        }
        for (let n = 0; n < N; n++) {
          const r = FAT[POINTS[n]], j = n * 3;
          if (pos[j + 1] < r) { pos[j + 1] = r; old[j + 1] = Math.min(r, old[j + 1] + (r - old[j + 1]) * 0.5); old[j] = lerp(old[j], pos[j], 0.12); old[j + 2] = lerp(old[j + 2], pos[j + 2], 0.12); }
        }
      }
      if (i >= 0 && !(i % KEEP) && i / KEEP < this.count) for (let j = 0; j < N * 3; j++) this.frames[(i / KEEP) * N * 3 + j] = pos[j];
    }
  }
  /** the points at a moment of the reel */
  at(t: number): Record<Point, V3> {
    const x = ((t / this.score.seconds) % 1 + 1) % 1 * this.count, a = Math.floor(x) % this.count, b = (a + 1) % this.count, k = x - Math.floor(x);
    return Object.fromEntries(POINTS.map((p, n) => [p, [0, 1, 2].map((c) => lerp(this.frames[(a * N + n) * 3 + c], this.frames[(b * N + n) * 3 + c], k))])) as never;
  }
}
