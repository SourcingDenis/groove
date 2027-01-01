/** The dark room: the puppet under one lamp, its strings with the notes running down them, and the words behind it. Any frame can be drawn on its own. */
import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Puppet, type Point, type V3 } from './puppet.ts';
import type { Limb, Score, Stage } from './score.ts';
import { clamp, drawBack, drawFront, ease, H, lerp, out, W } from './words.ts';

type Pose = Record<Point, V3>;
const v = (p: V3) => new T.Vector3(...p);
/** where a limb's strings are tied, and where they come from */
const TIES: Record<Limb, { at: (p: Pose) => T.Vector3; top: V3 }[]> = {
  legs: [-1, 1].map((s) => ({ at: (p: Pose) => v(s < 0 ? p.knL : p.knR).add(new T.Vector3(0, 0.03, 0.055)), top: [s * 0.52, 3.7, 0.5] })),
  hands: [-1, 1].map((s) => ({ at: (p: Pose) => v(s < 0 ? p.haL : p.haR).add(new T.Vector3(0, 0.03, 0)), top: [s * 0.92, 3.7, 0.35] })),
  head: [{ at: (p: Pose) => v(p.head).add(v(p.head).sub(v(p.neck)).multiplyScalar(0.66)), top: [0, 3.7, 0.1] }],
  hips: [-1, 1].map((s) => ({ at: (p: Pose) => v(s < 0 ? p.hiL : p.hiR).add(new T.Vector3(s * 0.05, 0.02, 0.075)), top: [s * 0.24, 3.7, 0.6] })),
  chest: [-1, 1].map((s) => ({ at: (p: Pose) => v(s < 0 ? p.shL : p.shR).add(new T.Vector3(0, 0.055, 0)), top: [s * 0.3, 3.7, 0] })),
};
/** metres a note runs in a second */
const RUN = 1.55;
const SEG = 110;

export class Room {
  readonly puppet: Puppet;
  private r: T.WebGLRenderer;
  private scene = new T.Scene();
  private cam = new T.PerspectiveCamera(24, W / H, 0.5, 40);
  private key = new T.SpotLight('#ffe3bd', 130, 0, 0.36, 0.85, 2);
  private body = new T.Group();
  private twin = new T.Group();
  private bits: { m: T.Mesh; place: (p: Pose) => T.Matrix4 }[] = [];
  private rings: { m: T.MeshStandardMaterial; str: number }[] = [];
  private lines: { mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; str: number; tie: (typeof TIES)[Limb][number]; side: number }[] = [];
  private lamps: T.PointLight[] = [];
  private back = Object.assign(document.createElement('canvas'), { width: W, height: H });
  private backTex = new T.CanvasTexture(this.back);
  private one; private sum; private glowA; private glowB; private wideA; private wideB;
  private add: FullScreenQuad; private show: FullScreenQuad; private blur: FullScreenQuad;

  constructor(readonly score: Score, readonly front: HTMLCanvasElement, canvas: HTMLCanvasElement) {
    this.puppet = new Puppet(score);
    this.r = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(1); this.r.setSize(W, H, false); this.r.setClearColor(0, 0);
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    const rt = (w: number, h: number, depth = false, f: T.MagnificationTextureFilter = T.LinearFilter) => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: f, magFilter: f, depthBuffer: depth });
    this.one = rt(W, H, true); this.sum = rt(W, H); this.glowA = rt(W / 4, H / 4); this.glowB = rt(W / 4, H / 4); this.wideA = rt(W / 12, H / 12); this.wideB = rt(W / 12, H / 12);
    this.backTex.colorSpace = T.SRGBColorSpace; this.backTex.generateMipmaps = false; this.backTex.minFilter = T.LinearFilter;
    const vertexShader = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', flat = { vertexShader, depthTest: false, depthWrite: false };
    this.add = new FullScreenQuad(new T.ShaderMaterial({ ...flat, uniforms: { a: { value: this.one.texture }, k: { value: 1 } }, fragmentShader: 'uniform sampler2D a; uniform float k; varying vec2 v; void main(){ gl_FragColor = min(texture2D(a, v), vec4(12.)) * k; }', blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, transparent: true }));
    this.blur = new FullScreenQuad(new T.ShaderMaterial({ ...flat, uniforms: { a: { value: null }, d: { value: new T.Vector2() }, cut: { value: 0 } }, fragmentShader: `uniform sampler2D a; uniform vec2 d; uniform float cut; varying vec2 v;
      void main(){ vec3 s = vec3(0.); float w = 0.; for(int i = -7; i <= 7; i++){ float g = exp(-float(i * i) / 18.); s += max(texture2D(a, v + d * float(i)).rgb - cut, 0.) * g; w += g; } gl_FragColor = vec4(s / w, 1.); }` }));
    this.show = new FullScreenQuad(new T.ShaderMaterial({ ...flat, uniforms: { a: { value: this.sum.texture }, b: { value: this.backTex }, g: { value: this.glowB.texture }, w: { value: this.wideB.texture }, n: { value: 0 } },
      fragmentShader: `uniform sampler2D a, b, g, w; uniform float n; varying vec2 v;
        vec3 knee(vec3 x){ return x / (1. + max(max(x.r, max(x.g, x.b)) - .75, 0.)); }
        vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
        float r(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + n) * 43758.5453); }
        void main(){ vec4 m = texture2D(a, v); vec3 glow = texture2D(g, v).rgb * .6 + texture2D(w, v).rgb * .4;
          vec3 c = knee(m.rgb + glow) + texture2D(b, v).rgb * (1. - clamp(m.a, 0., 1.)); vec3 e = enc(min(c, 1.));
          gl_FragColor = vec4(e + (r(gl_FragCoord.xy) - .5) * (.03 + .02 * (1. - e.g)), 1.); }` }));
    this.light(); this.build(); this.tie();
  }

  private light() {
    const room = new T.Scene(), box = (c: string, k: number, sx: number, sy: number, x: number, y: number, z: number) => { const m = new T.Mesh(new T.PlaneGeometry(sx, sy), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.background = new T.Color('#020203');
    box('#fff0da', 9, 3, 3, -1, 8, 2); box('#9fc0ff', 7, 1, 9, 8, 1, -5); box('#ffd2a0', 6, 1, 9, -8, 1, -5);
    this.scene.environment = new T.PMREMGenerator(this.r).fromScene(room, 0.02).texture; this.scene.environmentIntensity = 0.42;
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0005; this.key.shadow.normalBias = 0.01; this.key.shadow.camera.near = 2; this.key.shadow.camera.far = 9;
    this.key.target.position.set(0, 0.7, 0);
    const cold = new T.DirectionalLight('#8fb4ff', 1.5), warm = new T.DirectionalLight('#ffb070', 1.1); cold.position.set(3, 2.2, -3.4); warm.position.set(-3, 1.6, -3.2);
    this.scene.add(this.key, this.key.target, cold, warm);
    this.score.reel.strings.forEach((s) => { const l = new T.PointLight(s.color, 0, 1.6, 2); this.lamps.push(l); this.scene.add(l); });
    // the floor: polished, and gone a few steps away from the lamp
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = c.getContext('2d')!, fade = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    fade.addColorStop(0, '#fff'); fade.addColorStop(0.16, '#d8d8d8'); fade.addColorStop(0.34, '#585858'); fade.addColorStop(0.55, '#121212'); fade.addColorStop(0.72, '#000'); g.fillStyle = fade; g.fillRect(0, 0, 512, 512);
    const floor = new T.Mesh(new T.CircleGeometry(3.4, 96), new T.MeshStandardMaterial({ color: '#2b2723', roughness: 0.72, transparent: true, alphaMap: new T.CanvasTexture(c), opacity: 0.94, envMapIntensity: 0 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = 2;
    this.scene.add(floor);
  }

  private build() {
    const wood = new T.MeshPhysicalMaterial({ color: '#d9b98c', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3 }), dark = new T.MeshPhysicalMaterial({ color: '#3a2a1e', roughness: 0.4, clearcoat: 0.4 });
    const put = (g: T.BufferGeometry, m: T.Material, place: (p: Pose) => T.Matrix4) => { const o = new T.Mesh(g, m); o.matrixAutoUpdate = false; o.castShadow = o.receiveShadow = true; this.body.add(o); this.bits.push({ m: o, place }); return o; };
    /** a stick from a to b whose front looks to `fwd` */
    const along = (a: T.Vector3, b: T.Vector3, fwd: T.Vector3, sx = 1, k = 0) => {
      const y = b.clone().sub(a), len = y.length(); y.divideScalar(len || 1);
      const x = y.clone().cross(fwd).normalize(), z = x.clone().cross(y);
      return new T.Matrix4().makeBasis(x.multiplyScalar(sx), y.multiplyScalar(sx), z.multiplyScalar(sx)).setPosition(a.clone().addScaledVector(b.clone().sub(a), k));
    };
    const front = (p: Pose) => { const x = v(p.shR).sub(v(p.shL)), y = v(p.neck).sub(v(p.chest)); return x.cross(y).normalize(); };
    const low = (p: Pose) => { const x = v(p.hiR).sub(v(p.hiL)), y = v(p.chest).sub(v(p.pelvis)); return x.cross(y).normalize(); };
    const limb = (prof: [number, number][]) => new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), 36);
    const taper = (len: number, r0: number, r1: number, belly = 0) => { const pts: [number, number][] = [[0, 0.02]]; for (let i = 0; i <= 16; i++) { const k = i / 16, cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(k * 2 - 1), 7))); pts.push([Math.max(0.001, (lerp(r0, r1, k) + belly * Math.sin(Math.PI * Math.pow(k, 0.7))) * (0.35 + 0.65 * cap)), 0.022 + (len - 0.044) * k]); } pts.push([0, len - 0.02]); return limb(pts); };
    const ball = (p: Point, r: number, m: T.Material = dark) => put(new T.SphereGeometry(r, 28, 20), m, (q) => new T.Matrix4().setPosition(...q[p]));
    const back = new T.Vector3(0, 0, 1);
    for (const L of ['L', 'R'] as const) {
      const s = L === 'L' ? -1 : 1, P = (n: string) => `${n}${L}` as Point;
      put(taper(0.288, 0.045, 0.037, 0.004), wood, (p) => along(v(p[P('sh')]), v(p[P('el')]), back)); put(taper(0.272, 0.037, 0.024, 0.006), wood, (p) => along(v(p[P('el')]), v(p[P('ha')]), back));
      put(taper(0.412, 0.071, 0.05, 0.006), wood, (p) => along(v(p[P('hi')]), v(p[P('kn')]), low(p))); put(taper(0.416, 0.046, 0.03, 0.016), wood, (p) => along(v(p[P('kn')]), v(p[P('ft')]), low(p)));
      ball(P('sh'), 0.05); ball(P('el'), 0.035); ball(P('ha'), 0.026); ball(P('hi'), 0.062); ball(P('kn'), 0.046); ball(P('ft'), 0.034);
      // the hand goes on from the forearm, palm inwards
      const palm = new RoundedBoxGeometry(0.03, 0.088, 0.066, 4, 0.014), tips = new RoundedBoxGeometry(0.024, 0.085, 0.06, 4, 0.011), thumb = new T.CapsuleGeometry(0.0115, 0.045, 5, 12);
      const hand = (g: T.BufferGeometry, off: V3, turn: number) => put(g, wood, (p) => { const a = v(p[P('el')]), b = v(p[P('ha')]), d = b.clone().sub(a).normalize(), up = new T.Vector3(0, 0.75, 0.25).addScaledVector(d, 0).normalize(); const near = ease(clamp((0.34 - v(p.haL).distanceTo(v(p.haR))) / 0.22)), y = d.clone().lerp(up, 0.3 + 0.62 * near).normalize(), x = new T.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y); return new T.Matrix4().makeBasis(x, y, z).setPosition(b).multiply(new T.Matrix4().makeTranslation(...off)).multiply(new T.Matrix4().makeRotationX(turn)); });
      hand(palm, [0, 0.062, 0], 0); hand(tips, [-s * 0.004, 0.142, 0], 0); hand(thumb, [-s * 0.008, 0.07, -0.046], -0.5);
      const foot = new T.SphereGeometry(1, 32, 20); foot.scale(0.042, 0.04, 0.115); foot.translate(0, 0.012, 0.058); const fp = foot.attributes.position; for (let i = 0; i < fp.count; i++) if (fp.getY(i) < -0.012) fp.setY(i, -0.012 + (fp.getY(i) + 0.012) * 0.12); foot.computeVertexNormals();
      put(foot, wood, (p) => { const a = v(p[P('ft')]), z = v(p[P('to')]).sub(a).normalize(), shin = v(p[P('kn')]).sub(a), x = shin.cross(z).normalize(), y = z.clone().cross(x); return new T.Matrix4().makeBasis(x, y, z).setPosition(a.addScaledVector(y, -0.035)); });
    }
    const egg = (sx: number, sy: number, sz: number, pinch: number) => { const g = new T.SphereGeometry(1, 48, 36), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i), k = 1 + pinch * y; a.setXYZ(i, a.getX(i) * sx * k, y * sy, a.getZ(i) * sz * k); } g.computeVertexNormals(); return g; };
    put(egg(0.138, 0.172, 0.088, 0.27), wood, (p) => along(v(p.chest), v(p.neck), front(p), 1, 0.16));
    put(egg(0.083, 0.09, 0.066, -0.05), dark, (p) => along(v(p.pelvis), v(p.chest), low(p), 1, 0.5));
    put(egg(0.126, 0.098, 0.088, -0.16), wood, (p) => along(v(p.pelvis), v(p.chest), low(p), 1, 0.06));
    put(new T.CylinderGeometry(0.034, 0.042, 0.11, 28), dark, (p) => along(v(p.neck), v(p.head), front(p), 1, 0.1));
    const face = egg(0.086, 0.122, 0.1, 0.17); face.translate(0, 0.012, 0.008);
    put(face, wood, (p) => along(v(p.neck), v(p.head), front(p), 1, 1));

    // a band of light where a string is tied
    this.score.reel.strings.forEach((s, str) => {
      const mat = new T.MeshStandardMaterial({ color: '#111111', emissive: s.color, emissiveIntensity: 1, roughness: 0.4 }); this.rings.push({ m: mat, str });
      const ring = (r: number, place: (p: Pose) => T.Matrix4, sq = 1) => { const g = new T.TorusGeometry(r, 0.0065, 12, 64); g.rotateX(Math.PI / 2); g.scale(1, 1, sq); put(g, mat, place).castShadow = false; };
      if (s.limb === 'hands') for (const L of ['L', 'R'] as const) ring(0.033, (p) => along(v(p[`el${L}`]), v(p[`ha${L}`]), back, 1, 0.9));
      if (s.limb === 'legs') for (const L of ['L', 'R'] as const) ring(0.058, (p) => along(v(p[`kn${L}`]), v(p[`hi${L}`]), low(p), 1, 0.13));
      if (s.limb === 'hips') ring(0.128, (p) => along(v(p.pelvis), v(p.chest), low(p), 1, 0.16), 0.71);
      if (s.limb === 'head') ring(0.1, (p) => along(v(p.neck), v(p.head), front(p), 1, 1.28), 1.16);
      if (s.limb === 'chest') for (const L of ['L', 'R'] as const) ring(0.05, (p) => along(v(p[`sh${L}`]), v(p[`el${L}`]), back, 1, 0.18));
    });
    // the floor gives back a little of it, less with every step down
    const dim = new Map<T.Material, T.Material>(), under = (m: T.MeshStandardMaterial) => {
      let d = dim.get(m) as T.MeshStandardMaterial | undefined;
      if (!d) {
        d = m.clone(); dim.set(m, d); d.transparent = true; d.depthWrite = true;
        d.onBeforeCompile = (q) => {
          q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <project_vertex>', '#include <project_vertex>\nvDeep = -(modelMatrix * vec4(transformed, 1.)).y;');
          q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor *= .34 * exp(-max(vDeep, 0.) * 2.6);');
        };
        const ring = this.rings.find((r) => r.m === m); if (ring) this.rings.push({ m: d, str: ring.str });
      }
      return d;
    };
    for (const { m } of this.bits) { const o = new T.Mesh(m.geometry, under(m.material as T.MeshStandardMaterial)); o.matrixAutoUpdate = false; this.twin.add(o); }
    this.twin.scale.y = -1; this.scene.add(this.body, this.twin);
  }

  private tie() {
    this.score.reel.strings.forEach((s, str) => TIES[s.limb].forEach((tie, side) => {
      const g = new T.BufferGeometry(), index: number[] = [];
      for (const k of ['position', 'color']) g.setAttribute(k, new T.BufferAttribute(new Float32Array((SEG + 1) * 6), 3).setUsage(T.DynamicDrawUsage));
      for (let i = 0; i < SEG; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(index);
      const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, transparent: true, depthWrite: false, side: T.DoubleSide }));
      mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh); this.lines.push({ mesh, str, tie, side });
    }));
  }

  /** how much of a string is seen: it is lit from the top down */
  private seen(t: number) {
    const s = this.score.at(t), b = this.score.before(s), x = t - s.from;
    if (s.seen === false) return b.seen === false ? 0 : 1 - ease(clamp(x / 0.3));
    return b.seen === false ? clamp(x / 0.34) : 1;
  }

  private strings(t: number, pose: Pose) {
    const { score } = this, s = score.at(t), age = t - s.from, seen = this.seen(t), right = new T.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0);
    for (const { mesh, str, tie, side } of this.lines) {
      const from = tie.at(pose), to = new T.Vector3(...tie.top), long = from.distanceTo(to), pos = mesh.geometry.attributes.position as T.BufferAttribute, col = mesh.geometry.attributes.color as T.BufferAttribute;
      const color = new T.Color(score.reel.strings[str].color), on = score.alive(str, t), cut = s.cut === score.reel.strings[str].id, runs = score.near(str, t, 0.5, long / RUN);
      const last = runs.filter((r) => r.age >= 0).sort((a, b) => a.age - b.age)[0], ring = last ? last.hit.vel * Math.exp(-last.age * 8) : 0;
      const slack = (1 - on) * (cut ? 0 : 0.16), free = cut ? out(clamp(age / 0.5)) * long * 0.45 : 0;
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG, d = free + (long - free) * k, q = from.clone().lerp(to, d / long), bow = Math.sin(Math.PI * (d / long));
        q.x += (tie.top[0] < 0 || (!tie.top[0] && side) ? -1 : 1) * slack * bow + ring * 0.014 * bow * Math.sin(t * 2 * Math.PI * 21 + d * 5);
        if (cut) { const e = Math.exp(-(d - free) * 3.2); q.x += e * 0.16 * Math.sin(age * 15 + d * 7) * Math.exp(-age * 1.1); q.z += e * 0.1 * Math.cos(age * 12 + d * 6) * Math.exp(-age); }
        let lit = lerp(0.05, 0.26, on) + ring * 0.8 * Math.exp(-d * 1.8), fat = 1;
        for (const r of runs) { const g = d + r.age * RUN; if (r.age > 0.02) continue; const near = Math.exp(-((g / 0.022) ** 2)), tail = g > 0 ? Math.exp(-g / 0.1) * 0.4 : 0; lit += (near * 7 + tail * 2.4) * (0.35 + 0.65 * r.hit.vel); fat += near * (1.1 + 1.9 * r.hit.vel); }
        if (cut) lit += 9 * Math.exp(-age * 5) * Math.exp(-(d - free) * 9) + 1.2 * Math.exp(-age * 2.2);
        // the far end goes up into the dark
        lit *= clamp((3.5 - q.y) / 0.9) * (seen >= 1 ? 1 : d / long > 1 - seen ? 1 + 5 * Math.exp(-(d / long - 1 + seen) * 9) : 0);
        const w = 0.0034 * fat;
        pos.setXYZ(i * 2, q.x - right.x * w, q.y, q.z - right.z * w); pos.setXYZ(i * 2 + 1, q.x + right.x * w, q.y, q.z + right.z * w);
        const hot = clamp((lit - 1.5) / 7) * 0.6;
        for (let e = 0; e < 2; e++) col.setXYZ(i * 2 + e, lit * lerp(color.r, 1, hot), lit * lerp(color.g, 1, hot), lit * lerp(color.b, 1, hot));
      }
      pos.needsUpdate = col.needsUpdate = true;
    }
    score.reel.strings.forEach((q, str) => {
      const on = score.alive(str, t) * clamp(seen * 1.5), hit = score.bump(str, t, 0.015, 0.1) * clamp(seen * 1.5), ties = TIES[q.limb].map((x) => x.at(pose));
      for (const r of this.rings) if (r.str === str) r.m.emissiveIntensity = on * (0.35 + 5 * hit);
      const c = ties.reduce((a, b) => a.add(b), new T.Vector3()).divideScalar(ties.length); this.lamps[str].position.copy(c).add(new T.Vector3(0, 0.05, 0.28)); this.lamps[str].intensity = hit * 1.25;
    });
  }

  /** target y, distance, elevation, turn */
  private frame(s: Stage): number[] {
    const turn = s.index % 2 ? 1 : -1;
    switch (s.cam) {
      case 'legs': return [0.98, 8.4, 5, turn * 16, 0];
      case 'hands': return [1.22, 7.6, 7, turn * 20, 0];
      case 'head': return [1.5, 6.9, 7, turn * 24, 0];
      case 'hips': return [1.1, 8, 5, turn * 14, 0];
      case 'low': return [0.9, 9.6, 12, turn * 8, 0];
      // the head stays under the words, the feet above Instagram's caption
      default: return [s.card ? 0.83 : 1.03, s.card ? 11.8 : 9.7, 8, turn * 5, 0];
    }
  }
  private look(t: number) {
    const { score } = this, s = score.at(t), x = t - s.from, k = s.index ? ease(clamp((x + 0.06) / 0.7)) : 1;
    const a = this.frame(score.before(s)), b = this.frame(s); let u = a.map((q, i) => lerp(q, b[i], k));
    u[1] -= Math.min(1.2, x * (s.card ? 0.05 : 0.16)) * k;
    // back at the first scene's place before the reel starts over: the hook is never covered
    const first = score.next(s); if (!first.index) { const f = this.frame(first), z = ease(clamp(1 - (s.to - t) / 0.45)); u = u.map((q, i) => lerp(q, f[i], z)); }
    u[3] += Math.sin(t / score.seconds * Math.PI * 4) * 6;
    u[1] += 0.1 * score.bump(score.limb('legs'), t, 0.02, 0.09) * (s.on[Math.max(0, score.limb('legs'))] ? 1 : 0);
    return u;
  }

  private pose(t: number, jx: number, jy: number, lx: number, lz: number) {
    const x = ((t % this.score.seconds) + this.score.seconds) % this.score.seconds, p = this.puppet.at(x), [y, d, el, az] = this.look(x), e = T.MathUtils.degToRad(el), a = T.MathUtils.degToRad(az);
    this.cam.position.set(d * Math.cos(e) * Math.sin(a), y + d * Math.sin(e), d * Math.cos(e) * Math.cos(a)); this.cam.lookAt(0, y, 0); this.cam.setViewOffset(W, H, jx, jy, W, H); this.cam.updateMatrixWorld();
    this.key.position.set(-1.5 + lx, 5.4, 2.3 + lz);
    this.bits.forEach(({ m, place }, i) => { m.matrix.copy(place(p)); this.twin.children[i].matrix.copy(m.matrix); });
    this.strings(x, p);
  }

  /** One picture. `samples` moments of the shutter are laid over each other: the blur, the smooth edges and the soft shadows at once. */
  draw(t: number, samples = 1, fps = 30) {
    const { r } = this, far = samples > 1 ? 0.22 : 0;
    drawBack(this.back.getContext('2d')!, this.score, t); this.backTex.needsUpdate = true;
    r.setRenderTarget(this.sum); r.clear(); (this.add.material as T.ShaderMaterial).uniforms.k.value = 1 / samples;
    for (let i = 0; i < samples; i++) {
      const h = (b: number) => { let f = 1, x = 0; for (let k = i + 1; k > 0; k = Math.floor(k / b)) { f /= b; x += f * (k % b); } return x; };
      const at = samples > 1 ? t + ((i + 0.5) / samples - 0.5) * (0.55 / fps) : t;
      this.pose(at, samples > 1 ? h(2) - 0.5 : 0, samples > 1 ? h(3) - 0.5 : 0, (h(3) - 0.5) * far, (h(5) - 0.5) * far);
      r.setRenderTarget(this.one); r.clear(); r.render(this.scene, this.cam);
      r.setRenderTarget(this.sum); r.autoClear = false; this.add.render(r); r.autoClear = true;
    }
    const b = (this.blur.material as T.ShaderMaterial).uniforms, pass = (from: T.WebGLRenderTarget, to: T.WebGLRenderTarget, x: number, y: number, cut = 0) => { b.a.value = from.texture; b.d.value.set(x, y); b.cut.value = cut; r.setRenderTarget(to); this.blur.render(r); };
    pass(this.sum, this.glowA, 2 / W, 0, 0.85); pass(this.glowA, this.glowB, 0, 4 / H); pass(this.glowB, this.wideA, 12 / W, 0); pass(this.wideA, this.wideB, 0, 12 / H);
    (this.show.material as T.ShaderMaterial).uniforms.n.value = (t * 7.13) % 1;
    r.setRenderTarget(null); this.show.render(r);
    const g = this.front.getContext('2d')!; g.clearRect(0, 0, W, H); drawFront(g, this.score, t);
  }
}
