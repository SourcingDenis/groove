/** A slow camera: one picture is many moments of an open shutter laid over each other, so the blur, the smooth edges and the soft shadows come at once. */
import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { H, W } from './type.ts';

const halton = (i: number, b: number) => { let f = 1, x = 0; for (let k = i + 1; k > 0; k = Math.floor(k / b)) { f /= b; x += f * (k % b); } return x; };

export class Lens {
  readonly r: T.WebGLRenderer;
  private one; private sum; private a; private b; private wa; private wb;
  private add; private blur; private show;
  /** `?px=0.67` draws fewer pixels: a trial is done in half the time, and its words stay sharp */
  constructor(canvas: HTMLCanvasElement, readonly look: { bg: string; glow?: number; cut?: number; grain?: number }, px = +(new URLSearchParams(location.search).get('px') ?? 1)) {
    const r = (this.r = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(Math.round(W * px), Math.round(H * px), false); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    const rt = (k: number, depthBuffer = false) => new T.WebGLRenderTarget(Math.round((W * px) / k), Math.round((H * px) / k), { type: T.HalfFloatType, depthBuffer });
    this.one = rt(1, true); this.sum = rt(1); this.a = rt(4); this.b = rt(4); this.wa = rt(12); this.wb = rt(12);
    const quad = (uniforms: Record<string, { value: unknown }>, fragmentShader: string, more: T.ShaderMaterialParameters = {}) => new FullScreenQuad(new T.ShaderMaterial({ uniforms, fragmentShader, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, ...more }));
    this.add = quad({ a: { value: this.one.texture }, k: { value: 1 } }, 'uniform sampler2D a; uniform float k; varying vec2 v; void main(){ gl_FragColor = min(texture2D(a, v), vec4(14.)) * k; }', { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, transparent: true });
    this.blur = quad({ a: { value: null }, d: { value: new T.Vector2() }, cut: { value: 0 } }, `uniform sampler2D a; uniform vec2 d; uniform float cut; varying vec2 v;
      void main(){ vec3 s = vec3(0.); float w = 0.; for(int i = -7; i <= 7; i++){ float g = exp(-float(i * i) / 18.); s += max(texture2D(a, v + d * float(i)).rgb - cut, 0.) * g; w += g; } gl_FragColor = vec4(s / w, 1.); }`);
    this.show = quad({ a: { value: this.sum.texture }, g: { value: this.b.texture }, w: { value: this.wb.texture }, bg: { value: new T.Color(look.bg) }, glow: { value: look.glow ?? 0.6 }, grain: { value: look.grain ?? 0.022 }, n: { value: 0 } }, `uniform sampler2D a, g, w; uniform vec3 bg; uniform float n, glow, grain; varying vec2 v;
      vec3 knee(vec3 x){ float m = max(x.r, max(x.g, x.b)); return m > .7 ? x / m * (.7 + .3 * (1. - exp(-(m - .7) / .5))) : x; }
      vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      float r(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + n) * 43758.5453); }
      void main(){ vec4 m = texture2D(a, v); vec3 c = m.rgb + (texture2D(g, v).rgb + texture2D(w, v).rgb) * glow * .5 + bg * (1. - clamp(m.a, 0., 1.));
        gl_FragColor = vec4(enc(knee(c)) + (r(gl_FragCoord.xy) - .5) * grain, 1.); }`);
  }
  /** `pose` sets the scene for a moment and gives its camera; `soft` is a point of the lamp, -0.5..0.5 each way */
  shoot(scene: T.Scene, t: number, samples: number, fps: number, pose: (t: number, soft: [number, number]) => T.PerspectiveCamera, open = 0.55) {
    const { r } = this, u = (q: FullScreenQuad) => (q.material as T.ShaderMaterial).uniforms;
    r.autoClear = true; r.setRenderTarget(this.sum); r.clear(); u(this.add).k.value = 1 / samples;
    for (let i = 0; i < samples; i++) {
      const many = samples > 1, cam = pose(many ? t + ((i + 0.5) / samples - 0.5) * (open / fps) : t, many ? [halton(i, 3) - 0.5, halton(i, 5) - 0.5] : [0, 0]);
      cam.setViewOffset(W, H, many ? halton(i, 2) - 0.5 : 0, many ? halton(i, 3) - 0.5 : 0, W, H); cam.updateMatrixWorld();
      r.setRenderTarget(this.one); r.clear(); r.render(scene, cam);
      r.setRenderTarget(this.sum); r.autoClear = false; this.add.render(r); r.autoClear = true;
    }
    const b = u(this.blur), pass = (from: T.WebGLRenderTarget, to: T.WebGLRenderTarget, x: number, y: number, cut = 0) => { b.a.value = from.texture; b.d.value.set(x, y); b.cut.value = cut; r.setRenderTarget(to); this.blur.render(r); };
    pass(this.sum, this.a, 2 / W, 0, this.look.cut ?? 0.8); pass(this.a, this.b, 0, 4 / H); pass(this.b, this.wa, 12 / W, 0); pass(this.wa, this.wb, 0, 12 / H);
    u(this.show).n.value = (t * 7.13) % 1; r.setRenderTarget(null); this.show.render(r);
  }
}

/** soft boxes in a black room, for metal to have something to mirror: colour, strength, width, height, and where it stands */
export function studio(r: T.WebGLRenderer, boxes: [string, number, number, number, number, number, number][], dark = '#050506') {
  const room = new T.Scene(); room.background = new T.Color(dark);
  for (const [c, k, sx, sy, x, y, z] of boxes) { const m = new T.Mesh(new T.PlaneGeometry(sx, sy), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); }
  return new T.PMREMGenerator(r).fromScene(room, 0.01).texture;
}
/** the same number for the same seed, 0..1 */
export const chance = (a: number, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
