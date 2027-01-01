/**
 * The train. Night goes by a window, and everything that goes by is a drum: pylons, signals, fence posts, lit houses, hills.
 * Then the eye leaves the carriage: it is the head of a tonearm, and the land is a record.
 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { build, HOUSE, PARTS } from './beat.ts';
import { chance, Lens, studio } from './lens.ts';
import type { Reel, Score } from './score.ts';
import { clamp, ease, H, lerp, lines, W, type Look } from './type.ts';

const scenes = build([['Look out', 'of the window.'], ['Every pylon', 'is a kick.'], ['Every signal', 'is a clap.'], ['Fence posts', 'are the hats.'], ['Lit houses', 'are open hats.'], ['Hills', 'are the bass.'], []]);
export const reel: Reel = { id: 'train', parts: PARTS, beat: HOUSE, scenes: [...scenes.slice(0, 6), { bars: 0.75, say: ["You're not", 'on a train.'] }, { bars: 1.25, say: ["You're in", '*the groove.*'] }] };

const INK = '#f2ede2', AMBER = '#ffb45a', RED = '#ff3b1f', TAU = Math.PI * 2;
/** bars in a turn of the record; its edge; where the train runs, and where its drums stand */
const ROUND = 4, EDGE = 30, RAIL = 20.6, RING: Record<string, number> = { kick: 13.2, clap: 18.1, hat: 17.2, open: 15.6, bass: 8.6 };
interface Thing { part: number; t: number; o: T.Object3D; lamp: T.MeshBasicMaterial[]; glow: T.Color; low: number; high: number }

class Train implements Look {
  private lens: Lens; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(46, W / H, 0.1, 420); private land = new T.Group(); private things: Thing[] = []; private out = { value: 0 }; private turn: number; private car = new T.Group(); private shell = new T.Group(); private moon = new T.DirectionalLight('#8fa9d8', 2.2); private top = new T.DirectionalLight('#fff0d8', 0);
  constructor(readonly score: Score, readonly front: HTMLCanvasElement, gl: HTMLCanvasElement) {
    this.lens = new Lens(gl, { bg: '#000000', glow: 0.75, cut: 0.9, grain: 0.032 }); this.turn = score.stages[0].step * 16 * ROUND;
    const { scene } = this; scene.fog = new T.Fog('#0b1322', 6, 24);
    scene.environment = studio(this.lens.r, [['#fff1de', 8, 6, 3, 2, 8, 3], ['#ffffff', 4, 1.5, 9, 8, 1, -3], ['#9db7ff', 3, 9, 1.5, 0, 3, -9]]); scene.environmentIntensity = 0.25;
    this.moon.position.set(-5, 7, -14); this.top.position.set(-30, 60, 10); scene.add(this.land, this.moon, this.top, this.car); this.sky(); this.record(); this.carriage();
    // a turn of the record holds four bars: everything stands where it will pass the window on its own hit
    const first = score.stages[0]; score.hits.filter((h) => h.t < first.to - 1e-6).forEach((h) => { for (let b = 0; b < ROUND; b++) this.thing(h.voice, h.t + b * first.step * 16, h.vel, h.notes[0] ?? 0, this.things.length); });
  }
  private sky() {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { out: this.out }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 d; uniform float out;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec3 n = normalize(d); float y = n.y; vec3 c = mix(vec3(.095, .085, .1), vec3(.006, .011, .026), smoothstep(-.02, .42, y)); c += vec3(.2, .085, .03) * exp(-max(y, 0.) * 15.);
        vec2 g = vec2(atan(n.x, n.z) * 60., y * 60.); vec2 q = floor(g); float s = h(q); c += step(.972, s) * smoothstep(.16, .02, length(fract(g) - .5)) * (.25 + .75 * h(q + 3.)) * smoothstep(.05, .3, y);
        vec3 mo = normalize(vec3(.15, .185, -1.)); float a = acos(clamp(dot(n, mo), -1., 1.)); c += vec3(1., .95, .84) * (1.1 * smoothstep(.034, .031, a) + .1 * exp(-a * 9.));
        gl_FragColor = vec4(c * (1. - out), 1.); }`.replace(/uniform float out;/, 'uniform float out_;').replace(/- out\)/, '- out_)') });
    m.uniforms = { out_: this.out }; const o = new T.Mesh(new T.SphereGeometry(200, 48, 32), m); o.renderOrder = -1; this.scene.add(o);
  }
  private record() {
    const m = new T.ShaderMaterial({ uniforms: { far: this.out, hot: { value: new T.Color('#0b1322') } }, vertexShader: 'varying vec3 w; varying vec3 l; varying float z; void main(){ l = position; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; vec4 e = viewMatrix * p; z = -e.z; gl_Position = projectionMatrix * e; }', fragmentShader: `varying vec3 w, l; varying float z; uniform float far; uniform vec3 hot;
      float n(float x){ return fract(sin(x * 91.7) * 437.5); }
      void main(){ float r = length(w.xz), a = atan(w.x, w.z); float px = fwidth(r), line = mix(.5, abs(fract(r * 3.) - .5) * 2., clamp(.25 / (px * 3.), 0., 1.)), v = .5 + .5 * n(floor(r * 3.));
        vec3 c = vec3(.011, .0115, .014) * (.5 + line * v * 1.3);
        float shine = pow(abs(cos(a - 2.45)), 46.) + .6 * pow(abs(cos(a - 1.1)), 90.); c += vec3(.34, .32, .3) * shine * (.35 + .65 * line * v) * far; c += vec3(.02, .028, .05) * line * v * (1. - far);
        c *= 1. - .6 * smoothstep(.06, .0, abs(r - 6.9)) * far; float f = clamp((z - 6.) / 18., 0., 1.) * (1. - far); gl_FragColor = vec4(mix(c, hot, f), 1.); }` });
    const disc = new T.Mesh(new T.CircleGeometry(EDGE, 256), m); disc.rotation.x = -Math.PI / 2; this.scene.add(disc);
    const rim = new T.Mesh(new T.TorusGeometry(EDGE, 0.16, 12, 256), new T.MeshStandardMaterial({ color: '#15161a', metalness: 0.4, roughness: 0.3 })); rim.rotation.x = Math.PI / 2; this.scene.add(rim);
    const S = 1024, c = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d')!; g.fillStyle = '#e8491f'; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2); g.fillStyle = '#140a06'; g.textAlign = 'center';
    g.font = '900 150px "Onest Variable"'; g.letterSpacing = '-6px'; g.fillText('GROOVE', 0, -150); g.letterSpacing = '0px'; g.font = '500 44px "Martian Mono Variable"'; g.fillText('HOUSE  124 BPM', 0, 210); g.fillText('ONE BAR', 0, 280); g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fillStyle = '#000'; g.fill();
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 16; const label = new T.Mesh(new T.CircleGeometry(5.6, 128), new T.MeshStandardMaterial({ map, roughness: 0.7, envMapIntensity: 0.6 })); label.rotation.x = -Math.PI / 2; label.position.y = 0.02; this.land.add(label);
    const pin = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 1.4, 32), new T.MeshStandardMaterial({ color: '#d5d7dc', metalness: 1, roughness: 0.2 })); pin.position.y = 0.7; this.scene.add(pin);
  }
  private dark = (c: string, rough = 0.85) => new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.1 });
  private thing(voice: string, t: number, vel: number, note: number, n: number) {
    const o = new T.Group(), lamp: T.MeshBasicMaterial[] = [], add = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, rz = 0) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); q.rotation.z = rz; o.add(q); return q; }, lit = () => { const m = new T.MeshBasicMaterial({ color: '#fff', fog: false }); lamp.push(m); return m; }, steel = this.dark('#3d4656', 0.6);
    let glow = new T.Color(AMBER), low = 0.5, high = 5;
    if (voice === 'kick') {
      glow = new T.Color(RED); low = 0.7; high = 16; const rod = (x0: number, y0: number, x1: number, y1: number, w = 0.055) => add(new T.BoxGeometry(w, Math.hypot(x1 - x0, y1 - y0), w), steel, (x0 + x1) / 2, (y0 + y1) / 2, 0, -Math.atan2(x1 - x0, y1 - y0));
      rod(-0.85, 0, -0.16, 4.6, 0.09); rod(0.85, 0, 0.16, 4.6, 0.09); rod(-0.16, 4.6, 0, 5.7, 0.07); rod(0.16, 4.6, 0, 5.7, 0.07); const at = (y: number) => 0.85 - (0.69 * y) / 4.6;
      for (let i = 0; i < 5; i++) { const a = i * 0.92, b = a + 0.92; rod(-at(a), a, at(b), b, 0.04); rod(at(a), a, -at(b), b, 0.04); } for (const [y, l] of [[3.5, 1.5], [4.4, 1.15]]) { rod(-l, y, l, y, 0.07); rod(-l, y, 0, y + 0.45, 0.035); rod(l, y, 0, y + 0.45, 0.035); } add(new T.SphereGeometry(0.11, 20, 14), lit(), 0, 5.78);
    }
    if (voice === 'clap') { glow = new T.Color('#fff4df'); low = 0.25; high = 22; add(new T.BoxGeometry(0.09, 3.1, 0.09), steel, 0, 1.55); add(new RoundedBoxGeometry(0.44, 0.95, 0.16, 3, 0.07), this.dark('#14171d'), 0, 2.85); for (const y of [2.63, 3.06]) add(new T.CylinderGeometry(0.135, 0.135, 0.06, 28).rotateX(Math.PI / 2), lit(), 0, y, 0.09); }
    if (voice === 'hat') { const y = 0.45 + 0.75 * vel; low = 0.35; high = 9 * vel + 1; add(new T.BoxGeometry(0.05, y, 0.05), steel, 0, y / 2); add(new T.BoxGeometry(0.075, 0.075, 0.075), lit(), 0, y + 0.03); }
    if (voice === 'open') { const w = 1.15, wall = this.dark('#20242e'), roof = new T.CylinderGeometry(0.01, 0.86, 0.55, 4).rotateY(Math.PI / 4); low = 0.55; high = 5; add(new T.BoxGeometry(w, 0.8, 0.9), wall, 0, 0.4); add(roof, this.dark('#11141b'), 0, 1.07); for (const x of [-0.27, 0.27]) add(new T.PlaneGeometry(0.26, 0.34), lit(), x, 0.42, 0.455); }
    if (voice === 'bass') { const y = 1.5 + 0.34 * (note - 28); const q = add(new T.SphereGeometry(1, 40, 20, 0, TAU, 0, Math.PI / 2), this.dark('#26344a', 1), 0, -0.05); q.scale.set(1.5, y, 1.1); low = 0; high = 0; }
    const a = (t / this.turn) * TAU, r = RING[voice]; o.position.set(r * Math.sin(a), 0, r * Math.cos(a)); o.rotation.y = a + (voice === 'open' ? 0.12 * (chance(n) - 0.5) : 0); if (voice === 'kick') o.scale.setScalar(0.76); this.land.add(o);
    this.things.push({ part: this.score.part(voice), t, o, lamp, glow, low, high });
  }
  private carriage() {
    // inside: a wall with a window; outside: the head of a tonearm
    const wall = new T.Shape(); wall.moveTo(-6, -4); wall.lineTo(6, -4); wall.lineTo(6, 7); wall.lineTo(-6, 7); wall.lineTo(-6, -4);
    const w = 1.12, y0 = 0.72, y1 = 3.5, r = 0.34, hole = new T.Path(); hole.moveTo(-w + r, y0); hole.lineTo(w - r, y0); hole.absarc(w - r, y0 + r, r, -Math.PI / 2, 0, false); hole.lineTo(w, y1 - r); hole.absarc(w - r, y1 - r, r, 0, Math.PI / 2, false); hole.lineTo(-w + r, y1); hole.absarc(-w + r, y1 - r, r, Math.PI / 2, Math.PI, false); hole.lineTo(-w, y0 + r); hole.absarc(-w + r, y0 + r, r, Math.PI, Math.PI * 1.5, false); wall.holes.push(hole);
    const inside = new T.Mesh(new T.ExtrudeGeometry(wall, { depth: 0.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 20 }), new T.MeshStandardMaterial({ color: '#1a1512', roughness: 0.55, metalness: 0.2, envMapIntensity: 0.5, fog: false })); inside.position.z = RAIL; this.car.add(inside);
    const lamp = new T.PointLight('#ffb878', 1.1, 7, 2); lamp.position.set(1.2, 4.2, RAIL + 1.6); this.car.add(lamp);
    const metal = new T.MeshStandardMaterial({ color: '#d9dbe0', metalness: 1, roughness: 0.26, envMapIntensity: 5, fog: false }), black = new T.MeshStandardMaterial({ color: '#1b1c20', metalness: 0.5, roughness: 0.35, envMapIntensity: 3, fog: false }), pane = new T.MeshBasicMaterial({ color: new T.Color(AMBER).multiplyScalar(2.6), fog: false });
    const body = new T.Mesh(new RoundedBoxGeometry(8.4, 3.5, 2.9, 5, 0.5), black); body.position.set(0, 2.35, RAIL + 1.6); this.shell.add(body);
    for (let i = 0; i < 5; i++) { const p = new T.Mesh(new RoundedBoxGeometry(1, 1.15, 0.06, 3, 0.03), pane); p.position.set(-3 + i * 1.5, 2.75, RAIL + 3.06); this.shell.add(p); }
    const stripe = new T.Mesh(new T.BoxGeometry(8.2, 0.14, 0.04), new T.MeshBasicMaterial({ color: '#e8491f', fog: false })); stripe.position.set(0, 1.5, RAIL + 3.06); this.shell.add(stripe);
    const arm = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(3.6, 3.4, RAIL + 1.4), new T.Vector3(9, 5.6, RAIL - 1.5), new T.Vector3(19, 8.4, 9), new T.Vector3(31, 9, -9), new T.Vector3(37, 9, -20)]), 90, 0.62, 24), metal); this.shell.add(arm);
    const post = new T.Mesh(new T.CylinderGeometry(3.1, 3.6, 10, 64), metal); post.position.set(37, 4, -20); this.shell.add(post); const cap = new T.Mesh(new T.CylinderGeometry(2.3, 2.3, 1.4, 64), black); cap.position.set(37, 9.6, -20); this.shell.add(cap);
    this.scene.add(this.shell);
  }
  private pose(t: number) {
    const { score, turn } = this, L = score.seconds, x = ((t % L) + L) % L, leave = score.stages[6], u = clamp((x - leave.from) / (leave.to - leave.from + 0.35)), go = ease(u), far = ease((u - 0.1) / 0.6), kick = score.part('kick'), thump = score.bump(kick, x, 0.01, 0.06);
    this.land.rotation.y = -(x / turn) * TAU; this.out.value = far;
    for (const q of this.things) {
      // it is there if its drum plays when it passes the window
      const near = q.t + Math.round((x - q.t) / turn) * turn, pass = ((near % L) + L) % L, on = x >= leave.from - 0.02 || score.at(pass + 1e-4).on[q.part], age = x - near, hit = age >= -0.02 ? Math.exp(-Math.max(0, age) / 0.16) : 0;
      q.o.visible = on; if (!on) continue; for (const m of q.lamp) m.color.copy(q.glow).multiplyScalar(q.low * lerp(1, 2.2, far) + q.high * hit);
      if (q.part === score.part('bass')) q.o.scale.y = 1 + 0.16 * hit; if (q.part === kick) q.o.scale.y = 0.76 * (1 - 0.06 * hit);
    }
    const fog = this.scene.fog as T.Fog; fog.near = lerp(6, 300, far); fog.far = lerp(24, 600, far); this.scene.environmentIntensity = lerp(0.25, 0.8, far); this.moon.intensity = lerp(2.2, 0.7, far); this.top.intensity = 1.6 * far;
    this.car.visible = u < 0.13; this.shell.visible = u >= 0.13;
    const rock = Math.sin(x * 9) * 0.006 * (1 - far), a = new T.Vector3(0.02 * Math.sin(x * 2.1), 2.18 + rock - 0.035 * thump * (1 - far), RAIL + 4.15), b = new T.Vector3(-17, 84, 90), p = a.clone().lerp(b, go ** 1.35), look = new T.Vector3(0, 2.2 + rock, RAIL - 10).lerp(new T.Vector3(2.5, 0, 1.5), ease(go * 1.1));
    p.y += Math.sin(go * Math.PI) * 9; if (x >= leave.to) { const k = (x - leave.to) / (L - leave.to); p.multiplyScalar(1 - 0.05 * k); }
    this.cam.fov = lerp(46, 40, go); this.cam.updateProjectionMatrix(); this.cam.position.copy(p); this.cam.lookAt(look); return this.cam;
  }
  draw(t: number, samples = 1, fps = 30) {
    this.lens.shoot(this.scene, t, samples, fps, (x) => this.pose(clamp(x / this.score.seconds, 0, 1 - 1e-6) * this.score.seconds), 0.5); // the loop is a cut here: no blur across it
    const g = this.front.getContext('2d')!, s = this.score.at(t); g.clearRect(0, 0, W, H);
    lines(g, s, t, s.say ?? [], { x: 76, y: 330, size: 104, lead: 1.04, ink: INK, hot: '#ff6a3a' });
  }
}
export const make = (score: Score, front: HTMLCanvasElement, gl: HTMLCanvasElement): Look => new Train(score, front, gl);
