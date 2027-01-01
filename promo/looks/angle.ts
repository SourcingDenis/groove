/**
 * One angle. A bar of this beat has 28 hits, and the word is made of 28 splinters hung at random in the dark. Each is cut so that it is in its place
 * only for an eye that stands at one point.
 */
import * as T from 'three';
import { HOUSE, PARTS } from './beat.ts';
import { chance, Lens, studio } from './lens.ts';
import type { Reel, Score } from './score.ts';
import { clamp, ease, H, lerp, lines, steps, W, type Look } from './type.ts';

const all = PARTS.map((p) => p.id);
export const reel: Reel = { id: 'angle', parts: PARTS, beat: HOUSE, scenes: [
  { bars: 1, say: ['Looks simple.'] },
  { bars: 1, say: ["It's 28 hits."] },
  { bars: 1, say: ['4 are the kick.'], of: 'kick', play: all.slice(0, 1) },
  { bars: 1, say: ['2 are the clap.'], of: 'clap', play: all.slice(0, 2) },
  { bars: 1, say: ['12 are hats.'], of: 'hat', play: all.slice(0, 3) },
  { bars: 1, say: ['4 are open hats.'], of: 'open', play: all.slice(0, 4) },
  { bars: 1, say: ['6 are the bass.'], of: 'bass', play: all },
  { bars: 1, say: ['And from one angle', "it's house."] },
] };

const INK = '#f0ece2', HOT = '#ff5a1f', FOV = 24, FAR = 20, U = (2 * FAR * Math.tan((FOV * Math.PI) / 360)) / H;
type P2 = [number, number];
/** the letters as strokes on the screen, a stroke a hit: H four, O two, U twelve, S four, E six */
const LETTERS: Record<string, P2[][]> = (() => {
  const LW = 178, S = 62, GAP = 14, top = 600, base = 1340, m = S / 2, R = (LW - S) / 2, mid = (top + base) / 2, x0 = (W - 5 * LW - 4 * GAP) / 2, X = (i: number) => x0 + i * (LW + GAP);
  const arc = (cx: number, cy: number, a: number, b: number): P2[] => Array.from({ length: 25 }, (_, i) => { const q = lerp(a, b, i / 24); return [cx + R * Math.cos(q), cy + R * Math.sin(q)]; }), cut = (a: P2, b: P2, n: number, gap: number): P2[][] => Array.from({ length: n }, (_, i) => { const at = (k: number): P2 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], g = gap / Math.hypot(b[0] - a[0], b[1] - a[1]) / 2; return [at(i / n + (i ? g : 0)), at((i + 1) / n - (i < n - 1 ? g : 0))]; });
  const L = (i: number) => X(i) + m, Q = (i: number) => X(i) + LW - m, C = (i: number) => X(i) + LW / 2, hi = top + m + R, lo = base - m - R, PI = Math.PI;
  const wave = (a: number, b: number): P2[] => Array.from({ length: 21 }, (_, i) => { const k = lerp(a, b, i / 20), n = 1 - k, q = (p0: number, p1: number, p2: number, p3: number) => n ** 3 * p0 + 3 * n * n * k * p1 + 3 * n * k * k * p2 + k ** 3 * p3; return [q(L(3), L(3), Q(3), Q(3)), q(mid - 130, mid - 30, mid + 30, mid + 130)]; });
  return {
    kick: [[[L(0), top], [L(0), base]], [[X(0) + S, mid], [X(0) + LW - S, mid]], [[Q(0), top], [Q(0), mid - 3]], [[Q(0), mid + 3], [Q(0), base]]],
    clap: [[[L(1), mid - 3], [L(1), hi], ...arc(C(1), hi, PI, 2 * PI), [Q(1), hi], [Q(1), mid - 3]], [[L(1), mid + 3], [L(1), lo], ...arc(C(1), lo, PI, 0), [Q(1), lo], [Q(1), mid + 3]]],
    hat: [...cut([L(2), top], [L(2), lo], 5, 7), arc(C(2), lo, PI, PI / 2), arc(C(2), lo, PI / 2, 0), ...cut([Q(2), lo], [Q(2), top], 5, 7)],
    open: [[[Q(3), hi + 90], [Q(3), hi], ...arc(C(3), hi, 2 * PI, PI), [L(3), hi], [L(3), hi + 50]], [[L(3), hi + 56], ...wave(0, 0.49)], [...wave(0.51, 1), [Q(3), lo - 56]], [[Q(3), lo - 50], [Q(3), lo], ...arc(C(3), lo, 0, PI), [L(3), lo], [L(3), lo - 90]]],
    bass: [...cut([L(4), base], [L(4), top], 3, 7), [[X(4) + S, base - m], [X(4) + LW, base - m]], [[X(4) + S, mid], [X(4) + LW - 14, mid]], [[X(4) + S, top + m], [X(4) + LW, top + m]]],
  };
})();
interface Bit { id: string; k: number; at: number; group: T.Group; face: T.MeshStandardMaterial; side: T.MeshStandardMaterial; centre: T.Vector3 }

class Angle implements Look {
  private lens: Lens; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(FOV, W / H, 0.2, 120); private bits: Bit[] = [];
  constructor(readonly score: Score, readonly front: HTMLCanvasElement, gl: HTMLCanvasElement) {
    this.lens = new Lens(gl, { bg: '#060607', glow: 0.5, cut: 0.95, grain: 0.028 });
    const { scene } = this; scene.environment = studio(this.lens.r, [['#fff1de', 8, 6, 3, 2, 8, 3], ['#ffffff', 5, 1.5, 9, 8, 1, -3], ['#ffd9b0', 4, 1.5, 9, -8, 1, 2]]); scene.environmentIntensity = 1;
    const sun = new T.DirectionalLight('#fff0da', 1.6); sun.position.set(6, 9, 4); scene.add(sun);
    let n = 0; for (const id of all) { const on = steps(score, id); LETTERS[id].forEach((line, i) => this.bits.push(this.bit(id, line, on[i] - 1, n++))); }
  }
  /** a stroke thrown from the eye on to a tilted plane somewhere on its way: from the eye it looks as it was drawn */
  private bit(id: string, line: P2[], at: number, n: number): Bit {
    const w = 31, ray = ([x, y]: P2) => new T.Vector3((x - W / 2) * U, (H / 2 - y) * U, -FAR), left: P2[] = [], right: P2[] = [];
    const pts = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 0.5);
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * w, ny = ((b[0] - a[0]) / l) * w; left.push([p[0] + nx, p[1] + ny]); right.push([p[0] - nx, p[1] - ny]); });
    const c2: P2 = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length], k = 0.66 + 0.8 * ((n * 0.618034 + 0.13) % 1), centre = ray(c2).multiplyScalar(k), normal = new T.Vector3((chance(n, 1) - 0.5) * 1.7, (chance(n, 2) - 0.5) * 1.3, 1).normalize(), d = centre.dot(normal), thick = 0.16 + 0.3 * chance(n, 3);
    const put = (p: P2, back: number) => { const r = ray(p), s = d / r.dot(normal); return r.multiplyScalar(s).addScaledVector(ray(p).normalize(), back).sub(centre); };
    const build = (quads: T.Vector3[][]) => { const g = new T.BufferGeometry(), v: number[] = []; for (const [a, b, c, e] of quads) for (const q of [a, b, c, a, c, e]) v.push(q.x, q.y, q.z); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
    const faces: T.Vector3[][] = [], sides: T.Vector3[][] = [], F = (p: P2) => put(p, 0), B = (p: P2) => put(p, thick);
    for (let i = 0; i < pts.length - 1; i++) { faces.push([F(left[i]), F(left[i + 1]), F(right[i + 1]), F(right[i])]); sides.push([B(right[i]), B(right[i + 1]), B(left[i + 1]), B(left[i])], [F(left[i]), B(left[i]), B(left[i + 1]), F(left[i + 1])], [F(right[i + 1]), B(right[i + 1]), B(right[i]), F(right[i])]); }
    const z = pts.length - 1; sides.push([F(right[0]), B(right[0]), B(left[0]), F(left[0])], [F(left[z]), B(left[z]), B(right[z]), F(right[z])]);
    const face = new T.MeshStandardMaterial({ color: '#000000', emissive: INK, emissiveIntensity: 1, roughness: 1, side: T.DoubleSide, envMapIntensity: 0 }), side = new T.MeshStandardMaterial({ color: '#c9cbd1', metalness: 0.75, roughness: 0.42, emissive: HOT, emissiveIntensity: 0, side: T.DoubleSide, flatShading: true });
    const group = new T.Group(); group.add(new T.Mesh(build(faces), face), new T.Mesh(build(sides), side)); group.position.copy(centre); this.scene.add(group);
    return { id, k, at, group, face, side, centre };
  }
  private pose(t: number) {
    const { score } = this, L = score.seconds, x = ((t % L) + L) % L, s = score.at(x), bar = s.step * 16, white = new T.Color(INK), hot = new T.Color(HOT), swing = ((s.now.mpc ?? 50) - 50) / 50, whole = s.index === 0 || s.index === 1 || s.index === 7;
    for (const b of this.bits) {
      const on = s.on[score.part(b.id)], at = (b.at + (b.at % 2 ? swing : 0)) * s.step, a = x - s.from - at, age = a >= -1e-6 ? a : score.before(s).on[score.part(b.id)] ? a + bar : 9, hit = (on || a < 0) && age < 3 ? Math.exp(-Math.max(0, age) / 0.15) : 0;
      const about = s.of === b.id ? 1 : 0, was = score.before(s), rest = whole || about ? 1 : on ? 0.42 : 0.16, before = was.index === 0 || was.index === 1 || was.index === 7 ? 1 : was.of === b.id ? 1 : was.on[score.part(b.id)] ? 0.42 : 0.16, lvl = lerp(before, rest, ease((x - s.from) / 0.25));
      b.face.emissive.copy(white).lerp(hot, clamp(hit * 1.25)); b.face.emissiveIntensity = lvl * 0.9 + hit * 0.75; b.side.emissive.copy(white).lerp(hot, clamp(hit * 1.6)); b.side.emissiveIntensity = 0.13 * lvl + (about ? 0.2 : 0) + 0.85 * hit; b.side.envMapIntensity = 0.45 + 0.75 * lvl;
      // it jumps towards the eye: seen from there it stays where it is
      b.group.position.copy(b.centre).multiplyScalar(1 - 0.085 * hit); b.group.scale.setScalar(1 - 0.085 * hit);
    }
    // once round the whole swarm: away from the one right point in the first bar, back in it on the last downbeat
    const from = 0.55 * bar, to = score.stages[7].from, u = clamp((x - from) / (to - from)), go = u < 1 ? ease(u) * 0.45 + u * 0.55 : 1, soft = ease(Math.min(u, 1 - u) / 0.17), turn = lerp(ease(u), go, soft) * Math.PI * 2;
    const el = T.MathUtils.degToRad(38) * soft, d = FAR + 8.5 * soft, thump = score.part('kick'), push = s.on[thump] ? score.bump(thump, x, 0.012, 0.07) * soft : 0;
    this.cam.fov = lerp(FOV, 31, soft) - push * 0.5; this.cam.updateProjectionMatrix();
    this.cam.position.set(d * Math.cos(el) * Math.sin(turn), d * Math.sin(el), -FAR + d * Math.cos(el) * Math.cos(turn)); this.cam.lookAt(0, 0.4 * soft, -FAR); return this.cam;
  }
  draw(t: number, samples = 1, fps = 30) {
    this.lens.shoot(this.scene, t, samples, fps, (x) => this.pose(x), 0.5);
    const g = this.front.getContext('2d')!, s = this.score.at(t); g.clearRect(0, 0, W, H);
    lines(g, s, t, s.say ?? [], { x: 68, y: 330, size: 104, lead: 1.04, ink: INK, hot: HOT });
  }
}
export const make = (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement): Look => new Angle(score, front, gl);
