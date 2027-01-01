/**
 * The chase. A glass ball runs through a machine whose every part is a drum, and every part misses it by 19 ms.
 * Then one kick comes 20 ms early.
 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { HOUSE, PARTS } from './beat.ts';
import { chance, Lens, studio } from './lens.ts';
import type { Hit, Reel, Score } from './score.ts';
import { clamp, ease, H, lines, W, type Look } from './type.ts';

const kick = ['kick'], all = PARTS.map((p) => p.id);
export const reel: Reel = { id: 'chase', parts: PARTS, beat: HOUSE, scenes: [
  { bars: 1, say: ['Every hit', 'misses.'] },
  { bars: 1, say: ['The kick misses', 'by 19 ms.'], of: 'kick', play: kick },
  { bars: 1, say: ['The clap shuts', 'behind it.'], of: 'clap', play: all.slice(0, 2) },
  { bars: 1, say: ['Hats', 'on both sides.'], of: 'hat', play: all.slice(0, 3) },
  { bars: 1, say: ['Open hat', 'over the top.'], of: 'open', play: all.slice(0, 4) },
  { bars: 1, say: ['Bass', 'lifts the floor.'], of: 'bass', play: all },
  { bars: 1, say: ['That gap', 'is the groove.'] },
  { bars: 1, say: ['Now one kick', '*20 ms early.*'] },
  // half a bar of nothing but the splinters, so that the loop keeps its feet
  { bars: 0.5, say: ['Now one kick', '*20 ms early.*'], play: kick, beat: { rows: { ...HOUSE.rows, kick: 'X...............' }, late: { kick: -20 } }, crash: true },
] };

const INK = '#f0eee8', HOT = '#ff5a1f';
/** metres a second; the ball; half of the kick's depth. The kick lands `BACK` behind the middle of the ball: (0.95 - 0.38 - 0.4) / 9 = 19 ms */
const V = 9, BALL = 0.38, DEEP = 0.4, BACK = 0.95, SPARKS = 46;

interface Tool { h: Hit; body: T.Object3D[]; glow: T.MeshStandardMaterial[]; sparks?: T.Points<T.BufferGeometry, T.ShaderMaterial> }

class Chase implements Look {
  private lens: Lens; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(42, W / H, 0.1, 80);
  private tools: Tool[] = []; private tiles: T.Mesh[] = []; private ribs: T.Object3D[] = []; private ball: T.Mesh; private bits: { m: T.Mesh; v: T.Vector3; spin: T.Vector3; p: T.Vector3 }[] = [];
  private lamp = new T.PointLight(HOT, 9, 9, 1.8); private key = new T.SpotLight('#fff0dc', 620, 0, 0.5, 0.9, 2); private crash: number;
  constructor(readonly score: Score, readonly front: HTMLCanvasElement, gl: HTMLCanvasElement) {
    this.lens = new Lens(gl, { bg: '#07080a', glow: 0.55, cut: 0.95, grain: 0.03 });
    const { scene } = this; scene.fog = new T.Fog('#07080a', 9, 30);
    scene.environment = studio(this.lens.r, [['#fff1de', 9, 4, 2, 0, 8, 1], ['#ffffff', 5, 1, 9, 8, 2, 2], ['#ffd9b0', 4, 1, 9, -8, 2, -2], ['#e6ebf5', 2, 9, 1, 0, 3, -9]]); scene.environmentIntensity = 0.85;
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.02; this.key.shadow.camera.near = 2; this.key.shadow.camera.far = 16;
    const back = new T.DirectionalLight('#c9d4e6', 0.55), side = new T.DirectionalLight('#ffd9ae', 0.9); back.position.set(-2.5, 3, -9); side.position.set(6, 3, 4); scene.add(back, side);
    scene.add(this.key, this.key.target, this.lamp);
    const broken = score.stages.find((s) => s.crash)!; this.crash = score.hits.find((h) => h.voice === 'kick' && Math.abs(h.t - broken.from) < 0.05)!.t;
    this.ball = new T.Mesh(new T.SphereGeometry(BALL, 64, 48), new T.MeshStandardMaterial({ color: '#ff6a2a', emissive: HOT, emissiveIntensity: 0.62, roughness: 0.06, metalness: 0, envMapIntensity: 1.6 })); this.ball.castShadow = true; scene.add(this.ball);
    for (let i = 0; i < 130; i++) {
      const g = new T.TetrahedronGeometry(0.05 + 0.13 * chance(i, 1) ** 2), m = new T.Mesh(g, new T.MeshStandardMaterial({ color: '#ff6a2a', emissive: HOT, emissiveIntensity: 1, roughness: 0.1, flatShading: true, envMapIntensity: 2 })), a = chance(i, 2) * Math.PI * 2, up = chance(i, 3), r = chance(i, 4);
      m.scale.set(1, 0.35 + 0.5 * chance(i, 9), 1); this.bits.push({ m, p: new T.Vector3(Math.cos(a) * BALL * r, BALL * 2 * up, Math.sin(a) * BALL * r), v: new T.Vector3(Math.cos(a) * (1.5 + 5 * r), 0.6 + 5 * up, 3 + Math.sin(a) * 4 + 5 * chance(i, 5)), spin: new T.Vector3(chance(i, 6) * 18, chance(i, 7) * 18, chance(i, 8) * 18) }); scene.add(m);
    }
    this.floor(); for (const h of score.hits) this.tools.push(this.tool(h));
  }
  private steel = (c = '#3b3c40', rough = 0.42) => new T.MeshStandardMaterial({ color: c, metalness: 0.92, roughness: rough });
  private edge = () => new T.MeshStandardMaterial({ color: '#201612', emissive: HOT, emissiveIntensity: 0.25, roughness: 0.5 });
  private floor() {
    const step = V * this.score.stages[0].step, g = new RoundedBoxGeometry(1.9, 0.6, step - 0.05, 3, 0.03), m = this.steel('#2f3034', 0.55);
    for (let i = 0; i < 34; i++) { const t = new T.Mesh(g, m); t.receiveShadow = t.castShadow = true; this.tiles.push(t); this.scene.add(t); }
    const side = new RoundedBoxGeometry(0.5, 0.8, step * 4 - 0.06, 3, 0.04), rib = new RoundedBoxGeometry(0.16, 6, 0.16, 2, 0.03), strip = new T.BoxGeometry(0.02, 0.035, step * 2.2);
    for (let i = 0; i < 9; i++) { const o = new T.Group(); for (const s of [-1, 1]) { const a = new T.Mesh(side, this.steel('#26272b', 0.55)), b = new T.Mesh(rib, this.steel('#55585f')), c = new T.Mesh(strip, new T.MeshBasicMaterial({ color: new T.Color('#ffe2c0').multiplyScalar(1.6) })); a.position.set(s * 1.28, -0.12, 0); b.position.set(s * 2.9, 2.2, 0); c.position.set(s * 1.02, 0.2, 0); a.receiveShadow = true; o.add(a, b, c); } this.ribs.push(o); this.scene.add(o); }
  }
  private tool(h: Hit): Tool {
    const body: T.Object3D[] = [], glow: T.MeshStandardMaterial[] = [], add = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; }, lit = () => { const m = this.edge(); glow.push(m); return m; };
    if (h.voice === 'kick') { const o = new T.Group(); o.add(add(new RoundedBoxGeometry(2.1, 1.7, DEEP * 2, 4, 0.06), this.steel('#9ea1a8', 0.3), 0, 0.99), add(new RoundedBoxGeometry(2.14, 0.14, DEEP * 2 + 0.03, 3, 0.03), lit(), 0, 0.07), add(new T.CylinderGeometry(0.24, 0.24, 5, 32), this.steel('#9a9ca2', 0.2), 0, 4.3), add(new T.CylinderGeometry(0.42, 0.42, 0.3, 32), this.steel('#55575d'), 0, 1.95)); body.push(o); }
    if (h.voice === 'clap') for (const s of [-1, 1]) { const o = new T.Group(); o.add(add(new RoundedBoxGeometry(1, 1.5, 0.34, 4, 0.05), this.steel('#b9a88c', 0.32), s * 0.56, 0.78), add(new RoundedBoxGeometry(0.1, 1.5, 0.36, 3, 0.03), lit(), s * 0.05, 0.78), add(new T.CylinderGeometry(0.11, 0.11, 3, 20).rotateZ(Math.PI / 2), this.steel('#9a9ca2', 0.2), s * 2.5, 0.8)); body.push(o); }
    if (h.voice === 'hat') for (const s of [-1, 1]) { const o = new T.Group(); o.add(add(new T.CylinderGeometry(0.055, 0.055, 0.95, 20), this.steel('#c8cacf', 0.18), 0, -0.47), add(new T.CylinderGeometry(0.06, 0.06, 0.07, 20), lit(), 0, 0.02)); o.position.x = s * 0.74; body.push(o); }
    if (h.voice === 'open') { const o = new T.Group(), s = h.n % 2 ? 1 : -1; o.add(add(new T.CylinderGeometry(0.95, 0.95, 0.035, 72), this.steel('#c9a35c', 0.24)), add(new T.TorusGeometry(0.95, 0.018, 10, 72).rotateX(Math.PI / 2), lit()), add(new T.CylinderGeometry(0.09, 0.09, 3, 20).rotateZ(Math.PI / 2), this.steel('#9a9ca2', 0.2), s * 1.6, 0.06)); o.userData.side = s; body.push(o); }
    for (const o of body) this.scene.add(o);
    const out: Tool = { h, body, glow };
    if (h.voice === 'kick' || h.voice === 'clap') {
      const n = h.voice === 'kick' ? SPARKS * 2 : SPARKS, vel = new Float32Array(n * 3), pos = new Float32Array(n * 3), seed = h.t * 7;
      for (let i = 0; i < n; i++) { const a = chance(i, seed) * Math.PI * 2, k = 1.5 + 6 * chance(i, seed + 1) ** 2; if (h.voice === 'kick') { const s = chance(i, seed + 4) < 0.5 ? -1 : 1; pos.set([(chance(i, seed + 3) - 0.5) * 2, 0.05, s * DEEP], i * 3); vel.set([Math.cos(a) * k * 0.8, 1 + 3.5 * chance(i, seed + 2), s * k], i * 3); } else { pos.set([0, 0.2 + 1.3 * chance(i, seed + 3), 0], i * 3); vel.set([Math.cos(a) * k * 0.4, 0.5 + 4 * chance(i, seed + 2), Math.sin(a) * k], i * 3); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('vel', new T.BufferAttribute(vel, 3));
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { age: { value: 0 }, px: { value: this.lens.r.domElement.height / 1920 } }, vertexShader: 'attribute vec3 vel; uniform float age, px; varying float k; void main(){ float t = (1. - exp(-age * 2.2)) / 2.2; vec3 p = position + vel * t - vec3(0., 4.9 * age * age, 0.); k = exp(-age * (4. + 5. * fract(vel.y * 7.))) * step(0., p.y); vec4 e = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e; gl_PointSize = max(1.5, 46. / -e.z) * px; }', fragmentShader: 'varying float k; void main(){ vec2 q = gl_PointCoord - .5; float d = smoothstep(.5, .1, length(q)); gl_FragColor = vec4(vec3(1., .55 + .3 * k, .2 + .5 * k) * 5. * k * d, 0.); }' });
      out.sparks = new T.Points(g, m); out.sparks.frustumCulled = false; this.scene.add(out.sparks);
    }
    return out;
  }
  /** how high the floor stands under a moment of the reel: the bass lifts it */
  private lift(x: number) {
    let y = 0; for (const { hit, age } of this.score.near(this.score.part('bass'), x, 1, 0.12)) { const top = 0.2 + 0.06 * (hit.notes[0] - 28); y = Math.max(y, top * ease((age + 0.07) / 0.09) * (1 - ease((age - hit.len) / 0.12))); }
    return y;
  }
  private pose(t: number, soft: [number, number]) {
    const { score } = this, L = score.seconds, x = ((t % L) + L) % L, step = score.stages[0].step, dead = x >= this.crash ? x - this.crash : -1, run = dead >= 0 ? this.crash + 0.11 * (1 - Math.exp(-dead / 0.11)) : x, near = (a: number) => { let d = a - run; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };
    let shake = 0;
    for (const { h, body, glow, sparks } of this.tools) {
      const d = near(h.t), age = -(h.t - x - (h.t - x > L / 2 ? L : 0) + (h.t - x < -L / 2 ? L : 0)), z = V * d, show = z > -24 && z < 8.5 && !(dead >= 0 && h.t < 1), hit = age >= 0 ? Math.exp(-age / 0.16) : 0;
      // after the crash the reel starts over with what comes next out of sight
      for (const m of body) m.visible = show; if (sparks) sparks.visible = show && age >= 0 && age < 0.9; if (!show) continue;
      for (const m of glow) m.emissiveIntensity = 0.22 + 6 * hit;
      if (h.voice === 'kick') { const y = age < 0 ? 3.5 * (1 - clamp(1 + age / 0.13) ** 2.4) : 3.5 * ease((age - 0.16) / 0.9); body[0].position.set(0, y + 0.01, z - BACK); if (age >= 0) shake = Math.max(shake, Math.exp(-age / 0.07) * (age < 0.5 ? 1 : 0)); }
      if (h.voice === 'clap') body.forEach((m, i) => { const s = i ? 1 : -1, o = age < 0 ? 1.75 * (1 - clamp(1 + age / 0.1) ** 2.2) : 1.75 * ease((age - 0.14) / 0.7); m.position.set(s * o, 0, z - 1.85); });
      if (h.voice === 'hat') body.forEach((m) => { const up = h.vel * (age < 0 ? ease(1 + age / 0.045) : Math.exp(-Math.max(0, age - 0.02) / 0.09)); m.position.y = -0.1 + 1.05 * up; m.position.z = z; });
      if (h.voice === 'open') { const s = body[0].userData.side as number, o = age < 0 ? 1 - ease(1 + age / 0.07) : ease((age - 0.17) / 0.16); body[0].position.set(s * 2.9 * o, 1.16 + this.lift(h.t), z); body[0].rotation.y = age * 14; }
      if (sparks) { sparks.position.set(0, 0, z - (h.voice === 'kick' ? BACK : 1.85)); sparks.material.uniforms.age.value = Math.max(0, age); }
    }
    const first = Math.floor(run / step) - 22; this.tiles.forEach((m, i) => { const n = first + i, at = (n + 0.5) * step; m.position.set(0, -0.3 + (dead >= 0 ? 0 : this.lift(at)), V * (at - run)); });
    const bay = step * 4, b0 = Math.floor(run / bay) - 6; this.ribs.forEach((o, i) => o.position.set(0, 0, V * ((b0 + i + 0.5) * bay - run)));
    const y = BALL + this.lift(run); this.ball.visible = dead < 0; this.ball.position.set(0, y, 0); this.ball.rotation.x = (run * V) / BALL;
    const slow = dead < 0 ? 0 : 0.075 * (1 - Math.exp(-dead / 0.05)) + 0.3 * dead;
    for (const { m, p, v, spin } of this.bits) { m.visible = dead >= 0; if (dead < 0) continue; const k = (1 - Math.exp(-slow * 1.6)) / 1.6, yy = p.y + v.y * k - 6 * slow * slow; m.position.set(p.x + v.x * k, Math.max(0.04, yy), p.z + v.z * k); const turn = yy > 0.04 ? slow : Math.min(slow, 0.5); m.rotation.set(spin.x * turn, spin.y * turn, spin.z * turn); (m.material as T.MeshStandardMaterial).emissiveIntensity = 0.15 + 2.2 * Math.exp(-dead / 0.35); }
    this.lamp.position.set(0, y + 0.1, 0.2); this.lamp.intensity = dead < 0 ? 2.4 : 40 * Math.exp(-dead / 0.07) + 2 * Math.exp(-dead / 0.5);
    this.key.position.set(2.4 + soft[0] * 0.8, 7.5, 3.5 + soft[1] * 0.8); this.key.target.position.set(0, 0, -1.6);
    const sway = Math.sin((x / L) * Math.PI * 4), q = shake * 0.05, sx = Math.sin(x * 190) * q, sy = Math.sin(x * 233 + 1) * q, close = dead >= 0 ? ease(dead / 0.9) * 1.5 : 0;
    this.cam.position.set(1.55 + 0.3 * sway + sx, 2.75 + sy, 7.2 - close * 1.6); this.cam.lookAt(0.02 * sway, 1.18 + sy, -1.2); return this.cam;
  }
  draw(t: number, samples = 1, fps = 30) {
    this.lens.shoot(this.scene, t, samples, fps, (x, soft) => this.pose(clamp(x / this.score.seconds, 0, 1 - 1e-6) * this.score.seconds, soft), 0.5); // the loop is a cut here: no blur across it
    const g = this.front.getContext('2d')!, s = this.score.at(t); g.clearRect(0, 0, W, H);
    const dim = g.createLinearGradient(0, 0, 0, 620); dim.addColorStop(0, 'rgba(5,6,8,.8)'); dim.addColorStop(0.6, 'rgba(5,6,8,.5)'); dim.addColorStop(1, 'rgba(5,6,8,0)'); g.fillStyle = dim; g.fillRect(0, 0, W, 620);
    const held = s.crash ? { ...s, from: this.score.before(s).from } : this.score.next(s).crash ? { ...s, to: this.score.next(s).to } : s;
    lines(g, held, t, s.say ?? [], { x: 76, y: 330, size: 104, lead: 1.04, ink: INK, hot: HOT })
  }
}
export const make = (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement): Look => new Chase(score, front, gl);
