/**
 * The sand. A round plate, and every drum throws its own share of the sand to its own line, hit by hit.
 * What lies there when all of them play is the picture of the beat.
 */
import * as T from 'three';
import { build, HOUSE, PARTS } from './beat.ts';
import { Lens } from './lens.ts';
import type { Hit, Reel, Score } from './score.ts';
import { H, lines, recipe, W, type Look } from './type.ts';

export const reel: Reel = { id: 'sand', parts: PARTS, beat: HOUSE, scenes: build([
  ['If you could see', 'a house beat.'], ['The kick throws it', 'into a ring.'], ['The clap cuts it', 'in half.'], ['Hats shiver', 'round the edge.'], ['Four open hats,', 'four petals.'], ['Bass turns', 'with every note.'], ['This is what', 'house looks like.'],
]) };

const N = 170000, RATE = 120, G = 24, INK = '#ecebe6';
/** the line a drum throws its own sand to: a circle with `m` waves of `a` on it, turned by `turn` at every hit. The clap's is straight. */
interface Line { share: number; r: number; a: number; m: number; /** seconds in the air */ air: number; mess: number; turn: (h: Hit) => number }
const TAU = Math.PI * 2;
const LINES: Record<string, Line> = {
  kick: { share: 0.3, r: 0.62, a: 0, m: 0, air: 0.25, mess: 0.02, turn: () => 0 },
  clap: { share: 0.13, r: 0, a: 0, m: 0, air: 0.24, mess: 0.008, turn: (h) => (h.n % 2 ? 0 : Math.PI / 2) },
  hat: { share: 0.23, r: 0.85, a: 0.055, m: 16, air: 0.085, mess: 0.0055, turn: (h) => ((h.n % 2) * TAU) / 32 },
  open: { share: 0.18, r: 0.39, a: 0.14, m: 4, air: 0.17, mess: 0.0075, turn: (h) => TAU / 8 + (h.n % 2 ? 0.2 : -0.2) },
  bass: { share: 0.16, r: 0.145, a: 0.07, m: 3, air: 0.17, mess: 0.009, turn: (h) => ((h.notes[0] - 28) / 12) * (TAU / 3) },
};

class Sand implements Look {
  private lens: Lens; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(20, W / H, 1, 60);
  private p = new Float32Array(N * 3); private v = new Float32Array(N * 3); private step = 0; private seed = 1; private geo = new T.BufferGeometry(); private next = 0; private mine = new Uint8Array(N); private home = new Float32Array(N);
  constructor(readonly score: Score, readonly front: HTMLCanvasElement, gl: HTMLCanvasElement) {
    this.lens = new Lens(gl, { bg: '#000000', glow: 0.35, cut: 0.95 });
    const kind = new Float32Array(N * 2);
    const upTo = PARTS.map((_, k) => PARTS.slice(0, k + 1).reduce((n, q) => n + LINES[q.id].share, 0));
    for (let i = 0; i < N; i++) { const w = this.rnd(); this.mine[i] = upTo.findIndex((u) => w <= u); this.home[i] = this.rnd(); const r = 0.97 * Math.sqrt(this.rnd()), a = this.rnd() * Math.PI * 2; this.p.set([r * Math.cos(a), 0, r * Math.sin(a)], i * 3); kind.set([this.rnd(), this.rnd()], i * 2); }
    this.geo.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage)); this.geo.setAttribute('speed', new T.BufferAttribute(this.v, 3).setUsage(T.DynamicDrawUsage)); this.geo.setAttribute('kind', new T.BufferAttribute(kind, 2));
    const uniforms = { dt: { value: 0 } }, head = 'attribute vec3 speed; attribute vec2 kind; uniform float dt; varying float vK; varying float vUp;';
    const at = 'vec3 q = position + speed * dt; q.y = max(0., q.y) + .004 + .012 * kind.x * kind.x;';
    const sand = new T.Points(this.geo, new T.ShaderMaterial({ uniforms, vertexShader: `${head} void main(){ ${at} vK = kind.y; vUp = clamp(position.y * 9., 0., 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); gl_PointSize = 1.7 + 1.5 * kind.x; }`,
      fragmentShader: 'varying float vK, vUp; void main(){ float l = .16 + .62 * vK * vK + .25 * step(.985, vK); gl_FragColor = vec4(mix(vec3(1., .95, .87), vec3(1., .93, .8), vUp) * l * (1. + .9 * vUp), 1.); }' }));
    const shade = new T.Points(this.geo, new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: `${head} void main(){ ${at} q.xz += vec2(.9, .25) * q.y; q.y = .002; vK = 0.; vUp = clamp(position.y * 5., 0., 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); gl_PointSize = 3.2; }`,
      fragmentShader: 'varying float vK, vUp; void main(){ gl_FragColor = vec4(0., 0., 0., .5 - .36 * vUp + vK * 0.); }' }));
    sand.frustumCulled = shade.frustumCulled = false; shade.renderOrder = 1; sand.renderOrder = 2;
    const S = 2048, c = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d')!, fall = g.createRadialGradient(S * 0.36, S * 0.3, 0, S * 0.5, S * 0.5, S * 0.62);
    fall.addColorStop(0, '#2b2b2d'); fall.addColorStop(0.5, '#171718'); fall.addColorStop(1, '#0a0a0b'); g.fillStyle = fall; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2);
    for (let r = 4; r < S / 2; r += 2.5) { g.strokeStyle = `rgba(255,255,255,${0.02 * Math.abs(Math.sin(r * 12.9))})`; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 16;
    const plate = new T.Mesh(new T.CircleGeometry(1, 200), new T.MeshBasicMaterial({ map })); plate.rotation.x = -Math.PI / 2;
    const edge = new T.Mesh(new T.CylinderGeometry(1, 1, 0.03, 200, 1, true), new T.MeshBasicMaterial({ color: '#3a3937' })); edge.position.y = -0.016;
    const rim = new T.Mesh(new T.TorusGeometry(1, 0.0028, 8, 260), new T.MeshBasicMaterial({ color: '#cfcac0' })); rim.rotation.x = Math.PI / 2;
    this.scene.add(plate, edge, rim, shade, sand);
    // two bars of the whole beat before the first frame: the reel begins as it ends
    this.step = -Math.round(score.stages[0].step * 32 * RATE); this.lead = score.hits.filter((h) => h.t >= score.seconds + this.step / RATE);
  }
  private lead: Hit[];
  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 2 ** 32; }
  /** a grain goes with its own drum while that one plays, and with the kick while it does not */
  private hit(h: Hit, on: boolean[]) {
    const { p, v, mine, home } = this, o = LINES[h.voice], turn = o.turn(h), cs = Math.cos(turn), sn = Math.sin(turn), air = o.air * (0.45 + 0.55 * h.vel);
    for (let i = 0; i < N; i++) {
      const own = mine[i] === h.part || (h.voice === 'kick' && !on[mine[i]]), a = i * 3;
      if (!own) { if (h.voice === 'kick' && p[a + 1] === 0) { v[a + 1] = G * 0.018 * this.rnd() * 2; } continue; }
      const q = home[i], far = this.rnd() < 0.03 ? 5 : 1, e = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * o.mess * 2.4 * far; let x: number, z: number;
      if (h.voice === 'clap') { const d = (q * 2 - 1) * 0.95; x = d * cs; z = d * sn; } else { const th = q * TAU, r = o.r + o.a * Math.cos(o.m * (th - turn)); x = r * Math.cos(th); z = r * Math.sin(th); }
      x += e(); z += e(); const r = Math.hypot(x, z); if (r > 0.975) { x *= 0.97 / r; z *= 0.97 / r; }
      const T0 = air * (0.5 + 0.5 * Math.sqrt(this.rnd())); v[a] = (x - p[a]) / T0; v[a + 2] = (z - p[a + 2]) / T0; v[a + 1] = (G * T0) / 2 - p[a + 1] / T0;
    }
  }
  private advance(to: number) {
    const { p, v, score } = this, dt = 1 / RATE;
    for (; this.step < to; this.step++) {
      const now = this.step / RATE, end = now + dt;
      if (this.step < 0) for (const h of this.lead) { const t = h.t - score.seconds; if (t >= now && t < end) this.hit(h, score.at(h.t).on); }
      else while (this.next < score.hits.length && score.hits[this.next].t < end) { const h = score.hits[this.next++]; this.hit(h, score.at(h.t).on); }
      for (let a = 0; a < N * 3; a += 3) if (v[a + 1] !== 0 || p[a + 1] > 0) { p[a] += v[a] * dt; p[a + 2] += v[a + 2] * dt; p[a + 1] += v[a + 1] * dt - (G * dt * dt) / 2; v[a + 1] -= G * dt; if (p[a + 1] <= 0) { p[a + 1] = 0; v[a] = v[a + 1] = v[a + 2] = 0; } }
    }
  }
  /** frames are asked for in order: the sand only moves forward */
  draw(t: number, samples = 1, fps = 30) {
    this.advance(Math.round(t * RATE)); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.speed.needsUpdate = true;
    const { score } = this;
    this.lens.shoot(this.scene, t, samples, fps, (x) => {
      for (const m of this.scene.children) { const u = ((m as T.Mesh).material as T.ShaderMaterial).uniforms; if (u?.dt) u.dt.value = x - t; }
      const az = T.MathUtils.degToRad(10 * Math.sin((x / score.seconds) * Math.PI * 2)), el = T.MathUtils.degToRad(52), d = 11.2;
      this.cam.position.set(d * Math.cos(el) * Math.sin(az), d * Math.sin(el), d * Math.cos(el) * Math.cos(az)); this.cam.lookAt(0, 0.02, 0); return this.cam;
    });
    const g = this.front.getContext('2d')!, s = score.at(t); g.clearRect(0, 0, W, H);
    lines(g, s, t, s.say ?? [], { x: 76, y: 330, size: 88, ink: INK, hot: INK });
    recipe(g, score, s, t, { y: 1424, ink: INK, hit: '#ffb400' });
  }
}
export const make = (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement): Look => new Sand(score, front, gl);
