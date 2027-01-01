/**
 * The crown. A bar is a circle; every drum is a steel ball that runs round it and lands on its steps. The longer it has to wait, the higher it jumps,
 * and the wire it leaves is the shape of the groove.
 */
import * as T from 'three';
import { ideaReel } from './ideas.ts';
import { Lens } from './lens.ts';
import type { Reel, Score } from './score.ts';
import { clamp, ease, H, lerp, lines, recipe, SANS, W, type Look } from './type.ts';

export const reel: Reel = ideaReel('house');

const TAU = Math.PI * 2, INK = '#ecebe6';
/** a drum's own colour: its ball, its wire and its numbers */
export const HUE: Record<string, string> = { kick: '#ff3d1f', snare: '#f27dff', clap: '#f27dff', rim: '#5fe3ff', hat: '#ffc42e', open: '#2fd69a', ride: '#f6e7bd', shaker: '#b4e04c', tom: '#ff9650', conga: '#ff9650', cowbell: '#cdb8ff', bass: '#4a82ff', guitar: '#2fd69a' };
/** ball and wire, in the order the drums stand from the middle out */
const SIZE: Record<string, [number, number]> = { snare: [0.115, 0.0135], clap: [0.115, 0.0135], rim: [0.09, 0.0125], kick: [0.215, 0.024], tom: [0.14, 0.016], bass: [0.115, 0.0125], guitar: [0.11, 0.0125], conga: [0.1, 0.0115], cowbell: [0.085, 0.0105], open: [0.078, 0.0095], ride: [0.066, 0.009], shaker: [0.056, 0.0075], hat: [0.06, 0.0075] };
/** a ring for every drum, so that no two balls touch */
function rings(ids: string[]) {
  const row = Object.keys(SIZE).filter((id) => ids.includes(id)), from = 0.46, to = 1.72, need = row.slice(1).reduce((n, id, i) => n + SIZE[id][0] + SIZE[row[i]][0], 0), k = Math.min(1, (to - from) / (need * 1.08)), air = row.length > 1 ? (to - from - need * k) / (row.length - 1) : 0;
  let r = from; return new Map(row.map((id, i) => { if (i) r += (SIZE[id][0] + SIZE[row[i - 1]][0]) * k + air; return [id, [r, SIZE[id][0] * k, SIZE[id][1]] as const]; }));
}
/** the top of the picture: the words end above it */
const CEILING = 500;

interface Run { id: string; k: number; ring: number; ball: number; /** the bar's landings, in steps with the swing in them */ at: number[]; vel: number[]; path: (u: number) => T.Vector3; mesh: T.Mesh; u: Record<'from' | 'drawn' | 'now' | 'warm' | 'live', { value: number }> & { hot: { value: T.Color } }; bead: T.Mesh; pads: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]; ripple: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; /** it lands here for the first time after the opening */ first: number }

/** the same material, seen only where the disc is there to mirror it */
function within(m: T.MeshStandardMaterial) {
  const c = m.clone(), before = m.onBeforeCompile; c.onBeforeCompile = (s, r) => {
    before.call(c, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec3 thru = cameraPosition + (vAt - cameraPosition) * cameraPosition.y / (cameraPosition.y - vAt.y); if (length(thru.xz) > 1.985) discard;');
  }; c.customProgramCacheKey = () => 'within' + (before.length ? 'wire' : ''); return c;
}

class Crown implements Look {
  private lens: Lens; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(20, W / H, 1, 60);
  private runs: Run[]; private all = new T.Group(); private twin = new T.Group(); private hand: T.Mesh; private key = new T.SpotLight('#fff1dc', 620, 0, 0.3, 0.9, 2); private bar: number;
  constructor(readonly score: Score, readonly front: HTMLCanvasElement, gl: HTMLCanvasElement) {
    this.lens = new Lens(gl, { bg: '#000000', glow: 0.55, cut: 0.9 }); this.bar = score.stages[0].step * score.round;
    const { scene } = this, studio = new T.Scene(), box = (c: string, k: number, sx: number, sy: number, x: number, y: number, z: number) => { const m = new T.Mesh(new T.PlaneGeometry(sx, sy), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
    studio.background = new T.Color('#050506');
    box('#fff4e4', 11, 5, 2.2, -3, 7, 3.5); box('#ffffff', 7, 1.1, 8, 7.5, 2.5, 1); box('#ffe2bd', 6, 1.1, 8, -7.5, 2, -3); box('#dfe8ff', 5, 9, 0.8, 0, 3, -8);
    scene.environment = new T.PMREMGenerator(this.lens.r).fromScene(studio, 0.01).texture; scene.environmentIntensity = 0.9;
    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.008; this.key.shadow.camera.near = 4; this.key.shadow.camera.far = 14; this.key.target.position.set(0, 0, 0);
    scene.add(this.key, this.key.target, this.all, this.twin);
    const ids = score.reel.parts.map((p) => p.id), ring = rings(ids), bars = new Map(ids.map((id) => [id, score.bar(id)])), gaps = ids.map((id) => bars.get(id)!.map((h, i, l) => (l[i + 1]?.at ?? l[0].at + 16) - h.at)), most = Math.max(...gaps.flat()), bend = most > 8.5 ? 1.05 : 1.25;
    // the highest jump goes as high as the picture lets it, and the others by their silence
    const arc = (id: string, k: number) => (u: number) => { const at = bars.get(id)!.map((h) => h.at), [r, ball] = ring.get(id)!, x = ((u % 16) + 16) % 16; let i = at.length - 1; while (i >= 0 && at[i] > x) i--; const a = i < 0 ? at[at.length - 1] - 16 : at[i], b = i + 1 < at.length ? at[i + 1] : at[0] + 16, v = (x - a) / (b - a), th = (x / 16) * TAU; return new T.Vector3(r * Math.sin(th), ball + k * ((b - a) / most) ** bend * 4 * v * (1 - v), -r * Math.cos(th)); };
    const fits = (k: number) => [-8, 0, 8].every((az) => { this.stand(az, 23.6); this.cam.updateMatrixWorld(); return ids.every((id) => { const f = arc(id, k), ball = ring.get(id)![1]; for (let u = 0; u < 16; u += 0.125) { const q = f(u); q.y += ball; if (((1 - q.project(this.cam).y) / 2) * H < CEILING) return false; } return true; }); });
    let low = 0.3, high = 2.6; for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; }
    this.runs = ids.map((id) => this.run(id, ring.get(id)!, bars.get(id)!, arc(id, low)));
    this.hand = new T.Mesh(new T.PlaneGeometry(0.012, 1.5), new T.MeshBasicMaterial({ color: new T.Color(INK).multiplyScalar(0.9), transparent: true, opacity: 0.35 })); this.hand.rotation.order = 'YXZ'; this.hand.renderOrder = 3; scene.add(this.hand);
    this.disc();
    // what the polished disc gives back
    for (const r of this.runs) for (const m of [r.mesh, r.bead]) { const c = m.clone(); c.castShadow = false; c.material = within(m.material as T.MeshStandardMaterial); m.userData.twin = c; this.twin.add(c); }
    this.twin.scale.y = -1;
  }
  /** the eye goes round the disc: degrees from the front, and how far */
  private stand(turn: number, d: number) {
    const az = T.MathUtils.degToRad(turn), el = T.MathUtils.degToRad(33), y = 0.34;
    this.cam.position.set(d * Math.cos(el) * Math.sin(az), y + d * Math.sin(el), d * Math.cos(el) * Math.cos(az)); this.cam.lookAt(0, y - 0.14, 0);
  }
  private disc() {
    const S = 2048, c = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d')!, px = S / 2 / 2;
    g.fillStyle = '#050506'; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2);
    for (let r = 0.2; r < 1.96; r += 0.014) { g.strokeStyle = `rgba(255,255,255,${0.02 + 0.035 * Math.abs(Math.sin(r * 91) * Math.sin(r * 23))})`; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, r * px, 0, TAU); g.stroke(); }
    for (const r of this.runs) { g.strokeStyle = 'rgba(236,235,230,.13)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r.ring * px, 0, TAU); g.stroke(); }
    for (let n = 0; n < 16; n++) {
      g.save(); g.rotate((n / 16) * TAU); g.fillStyle = n % 4 ? 'rgba(236,235,230,.26)' : 'rgba(236,235,230,.85)'; g.fillRect(-1.5, -1.9 * px, 3, (n % 4 ? 0.04 : 0.085) * px);
      g.restore();
    }
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 16;
    const top = new T.Mesh(new T.CircleGeometry(2, 200), new T.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.9, envMapIntensity: 0.28 })); top.rotation.x = -Math.PI / 2; top.receiveShadow = true; top.renderOrder = 2;
    const rim = new T.Mesh(new T.TorusGeometry(2, 0.012, 12, 260), new T.MeshStandardMaterial({ color: '#b9bcc2', metalness: 1, roughness: 0.3 })); rim.rotation.x = Math.PI / 2;
    this.scene.add(top, rim);
  }
  private run(id: string, [ring, ball, wire]: readonly [number, number, number], hits: { at: number; vel: number }[], path: Run['path']): Run {
    const { score } = this, k = score.part(id), at = hits.map((h) => h.at);
    // the wire: a tube with the time of the bar written on it, so that it can be drawn and can cool behind its ball
    const N = 1400, R = 10, pos: number[] = [], nor: number[] = [], ph: number[] = [], ix: number[] = [], up = new T.Vector3(), side = new T.Vector3(), tan = new T.Vector3();
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 16, p = path(u); tan.copy(path(u + 0.004)).sub(path(u - 0.004)).normalize(); side.set(p.x, 0, p.z).normalize(); side.addScaledVector(tan, -side.dot(tan)).normalize(); up.crossVectors(tan, side);
      for (let j = 0; j <= R; j++) { const q = (j / R) * TAU, n = side.clone().multiplyScalar(Math.cos(q)).addScaledVector(up, Math.sin(q)); pos.push(p.x + n.x * wire, p.y + n.y * wire, p.z + n.z * wire); nor.push(n.x, n.y, n.z); ph.push(i / N); if (i < N && j < R) { const a = i * (R + 1) + j, b = a + R + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setAttribute('ph', new T.Float32BufferAttribute(ph, 1)); geo.setIndex(ix);
    const u = { from: { value: 0 }, drawn: { value: 1 }, now: { value: 0 }, warm: { value: 0 }, live: { value: 1 }, hot: { value: new T.Color(HUE[id]) } };
    const mat = new T.MeshStandardMaterial({ color: new T.Color(HUE[id]), metalness: 0.55, roughness: 0.3, side: T.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ph; varying float vPh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPh = ph;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPh; uniform float from, drawn, now, warm, live; uniform vec3 hot;').replace('#include <emissivemap_fragment>', `if (fract(vPh - from + .00001) > drawn) discard;
        float cool = fract(now - vPh); diffuseColor.rgb *= .22 + .78 * warm; totalEmissiveRadiance += hot * (live * 2.4 * exp(-cool * 26.) + live * .35 * exp(-cool * 6.) + .2 * warm);`);
    };
    const mesh = new T.Mesh(geo, mat); mesh.castShadow = true; mesh.frustumCulled = false;
    const bead = new T.Mesh(new T.SphereGeometry(ball, 48, 32), new T.MeshPhysicalMaterial({ color: HUE[id], roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, emissive: HUE[id], emissiveIntensity: 0.28, envMapIntensity: 1.1 })); bead.castShadow = true;
    const pads = at.map((x) => { const m = new T.Mesh(new T.PlaneGeometry(0.022, ball * 2.1), new T.MeshStandardMaterial({ color: HUE[id], roughness: 0.6, emissive: HUE[id], emissiveIntensity: 0, transparent: true })); m.rotation.set(-Math.PI / 2, 0, -(x / 16) * TAU); m.position.set(ring * Math.sin((x / 16) * TAU), 0.002, -ring * Math.cos((x / 16) * TAU)); m.renderOrder = 3; this.scene.add(m); return m; });
    const ripple = new T.Mesh(new T.RingGeometry(0.965, 1, 90), new T.MeshBasicMaterial({ color: HUE[id], transparent: true, depthWrite: false })); ripple.rotation.x = -Math.PI / 2; ripple.renderOrder = 3; this.scene.add(ripple);
    this.all.add(mesh, bead);
    return { id, k, ring, ball, at, vel: hits.map((h) => h.vel), path, mesh, u, bead, pads, ripple, first: score.of[k].find((h) => h.t >= score.stages[1].from - 1e-6)!.t };
  }
  private pose(t: number, soft: [number, number]) {
    const { score, bar } = this, x = ((t % score.seconds) + score.seconds) % score.seconds, s = score.at(x), now = (x % bar) / bar, open = s.index === 0;
    // the opening's crown lies down before the first ball starts to draw it again
    const stand = open ? 1 - ease((x - s.to + 0.34) / 0.32) : 1; let thump = 0;
    for (const r of this.runs) {
      const age = x - r.first, there = open ? 1 : age >= 0 ? 1 : 0, show = r.k ? (open ? stand : ease((age + 0.3) / 0.16)) : 1, p = r.path(now * 16);
      r.u.from.value = open ? 0 : (r.first % bar) / bar; r.u.drawn.value = open ? 1 : clamp(age / bar); r.u.now.value = now; r.u.live.value = there;
      // the scene's own drum in full colour, the others stand back
      const was = score.before(s), full = (q: typeof s) => (!q.of || q.of === r.id ? 1 : 0.3); r.u.warm.value = lerp(full(was), full(s), ease((x - s.from) / 0.25));
      r.mesh.visible = there > 0 && stand > 0.01; r.mesh.scale.set(1, Math.max(0.001, stand), 1);
      r.bead.position.set(p.x, r.k === 0 ? p.y : r.ball + (p.y - r.ball) * stand, p.z); r.bead.scale.setScalar(Math.max(0.0001, show)); r.bead.visible = show > 0.001;
      for (const m of [r.mesh, r.bead]) { const c = m.userData.twin as T.Mesh; c.visible = m.visible; c.position.copy(m.position); c.scale.copy(m.scale); }
      r.pads.forEach((m, i) => { const since = ((now * 16 - r.at[i] + 16) % 16) * (bar / 16), lit = there * r.vel[i] * Math.exp(-since / 0.14); m.material.emissiveIntensity = 3.2 * lit; m.material.opacity = there * (open ? stand : clamp(age / bar) > ((r.at[i] / 16 - r.u.from.value + 1) % 1) - 0.002 ? 1 : 0) * (0.5 + 0.5 * lit); });
      let i = r.at.length - 1; while (i >= 0 && r.at[i] > now * 16) i--;
      const a = i < 0 ? r.at[r.at.length - 1] - 16 : r.at[i], since = (now * 16 - a) * (bar / 16), th = (a / 16) * TAU, land = there && show > 0.5 && (open || age >= since - 1e-4) ? Math.exp(-since / 0.13) : 0;
      r.ripple.visible = land > 0.02; r.ripple.position.set(r.ring * Math.sin(th), 0.003, -r.ring * Math.cos(th)); r.ripple.scale.setScalar(r.ball * (0.9 + 4.2 * r.vel[i < 0 ? r.at.length - 1 : i] * (1 - Math.exp(-since / 0.12)))); r.ripple.material.opacity = 0.75 * land;
      if (r.id === 'kick') thump = Math.exp(-since / 0.09);
    }
    this.hand.rotation.set(-Math.PI / 2, -now * TAU, 0); const th = now * TAU, mid = 1.08; this.hand.position.set(mid * Math.sin(th), 0.004, -mid * Math.cos(th));
    // for the card it makes room: down and away, still turning
    const c = s.card ? ease((x - s.from) / 0.6) : 0;
    this.key.position.set(-3.2 + soft[0] * 0.7, 7.6, 2.6 + soft[1] * 0.7);
    this.stand(-8 + 16 * Math.sin((x / score.seconds) * TAU), (23.6 - 0.22 * thump) * (1 + 0.95 * c)); this.cam.rotateX(Math.atan(((765 * c) / (H / 2)) * Math.tan(T.MathUtils.degToRad(10))));
    return this.cam;
  }
  draw(t: number, samples = 1, fps = 30) {
    this.lens.shoot(this.scene, t, samples, fps, (x, soft) => this.pose(clamp(x / this.score.seconds, 0, 1 - 1e-6) * this.score.seconds, soft), 0.42); // the loop is a cut, from the card to the crown: no blur across it
    const g = this.front.getContext('2d')!, { score } = this, s = score.at(t); g.clearRect(0, 0, W, H);
    // the beats are written round the disc: a number of the pattern is a place on it
    const now = (t % this.bar) / this.bar; g.font = `600 30px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK;
    if (!s.card) for (let n = 0; n < 16; n += 4) { const th = (n / 16) * TAU, p = new T.Vector3(2.16 * Math.sin(th), 0, -2.16 * Math.cos(th)).project(this.cam), since = (((now * 16 - n) % 16) + 16) % 16; g.globalAlpha = 0.5 + 0.5 * Math.exp(-since / 1.5); g.fillText(String((n * score.round) / 16 + 1), ((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H); }
    g.globalAlpha = 1;
    lines(g, s, t, s.say ?? [], { x: 76, y: 330, size: 88, ink: INK, hot: HUE[s.of ?? ''] ?? INK });
    recipe(g, score, s, t, { y: 1358, ink: INK, hue: HUE });
  }
}
export const make = (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement): Look => new Crown(score, front, gl);
