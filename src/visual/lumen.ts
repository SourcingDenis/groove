import { SCENES, VERT, type SceneId } from './shaders';
import { mapSignal, type MapEntry, type VisualParams, type VisualSignal } from './signal';

export interface LumenOptions {
  signal: () => VisualSignal;
  map: () => MapEntry[];
  scene: () => SceneId;
  palette: () => number;
  intensity: () => number;
  /** BPM of the transport, so slow drift follows the tempo */
  bpm: () => number;
}

const UNIFORMS = ['uRes', 'uTime', 'uZoom', 'uWarp', 'uHue', 'uBloom', 'uSym', 'uGlitch', 'uBass', 'uMid', 'uHigh', 'uKick', 'uLevel', 'uPal', 'uBins'];

/** WebGL scene renderer with a Canvas2D fallback; pauses when hidden and lowers its resolution when frames get slow. */
type Progs = Map<SceneId, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }>;

function compileAll(gl: WebGLRenderingContext): Progs | null {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return s;
    console.warn('shader failed', gl.getShaderInfoLog(s));
    return null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  if (!vs) return null;
  const progs: Progs = new Map();
  for (const sc of SCENES) {
    const fs = compile(gl.FRAGMENT_SHADER, sc.frag);
    if (!fs) return null;
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const n of UNIFORMS) u[n] = gl.getUniformLocation(p, n);
    progs.set(sc.id, { p, u });
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  return progs;
}

export class Lumen {
  mode: 'webgl' | '2d' = '2d';
  scale = 1;
  private gl: WebGLRenderingContext | null = null;
  private progs: Progs = new Map();
  private ctx2d: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private last = 0;
  private ema = 16;
  private clock = 0;
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private o: LumenOptions) {
    // a canvas keeps the first context type it was given, so prove WebGL works on a spare canvas first
    if (Lumen.probe()) {
      this.gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' }) as WebGLRenderingContext | null;
      const progs = this.gl ? compileAll(this.gl) : null;
      if (progs) { this.progs = progs; this.mode = 'webgl'; }
      else this.gl = null;
    }
    canvas.dataset.mode = this.mode;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
  }

  static probe(): boolean {
    try {
      const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
      if (!gl) return false;
      const ok = compileAll(gl) !== null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return ok;
    } catch { return false; }
  }

  private resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1) * this.scale;
    const w = Math.max(2, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) { this.last = now; return; }
      const ms = now - this.last;
      if (ms < 15) return; // ~60 fps cap
      this.last = now;
      this.adapt(ms);
      this.draw(Math.min(0.1, ms / 1000));
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.stop(); this.ro.disconnect(); }

  /** frames slower than ~24 ms lower the resolution; comfortably fast frames raise it again */
  private adapt(ms: number) {
    this.ema += (ms - this.ema) * 0.1;
    let s = this.scale;
    if (this.ema > 24) s = Math.max(0.5, s - 0.1);
    else if (this.ema < 14 && s < 1) s = Math.min(1, s + 0.05);
    if (Math.abs(s - this.scale) > 1e-6) { this.scale = s; this.resize(); this.ema = 16; }
  }

  private params(sig: VisualSignal): VisualParams {
    return mapSignal(sig, this.o.map(), this.o.intensity());
  }

  draw(dt: number) {
    const sig = this.o.signal();
    const p = this.params(sig);
    this.clock += dt * p.speed * (this.o.bpm() / 120);
    if (this.mode === 'webgl' && this.gl) this.drawGl(this.gl, sig, p);
    else this.draw2d(sig, p);
  }

  private drawGl(gl: WebGLRenderingContext, sig: VisualSignal, p: VisualParams) {
    const pr = this.progs.get(this.o.scene()) ?? this.progs.get('kaleido')!;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(pr.p);
    const loc = gl.getAttribLocation(pr.p, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = pr.u;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, this.clock);
    gl.uniform1f(u.uZoom, p.zoom);
    gl.uniform1f(u.uWarp, p.warp);
    gl.uniform1f(u.uHue, p.hue);
    gl.uniform1f(u.uBloom, p.bloom);
    gl.uniform1f(u.uSym, Math.round(p.symmetry));
    gl.uniform1f(u.uGlitch, p.glitch);
    gl.uniform1f(u.uBass, sig.bass);
    gl.uniform1f(u.uMid, sig.mid);
    gl.uniform1f(u.uHigh, sig.high);
    gl.uniform1f(u.uKick, sig.kick);
    gl.uniform1f(u.uLevel, sig.level);
    gl.uniform1f(u.uPal, this.o.palette());
    gl.uniform1fv(u.uBins, new Float32Array(sig.bins));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** a plain radial version of the same signal for devices without WebGL */
  private draw2d(sig: VisualSignal, p: VisualParams) {
    const c = (this.ctx2d ??= this.canvas.getContext('2d'));
    if (!c) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    c.fillStyle = 'rgba(4,4,8,0.22)';
    c.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const base = Math.min(w, h) * 0.2 * p.zoom;
    const n = Math.round(p.symmetry) * 8;
    c.lineWidth = Math.max(1.5, w / 400);
    for (let i = 0; i < n; i++) {
      const v = sig.bins[Math.floor((Math.abs(((i / n) * 2) % 2 - 1)) * 15)] ?? 0;
      const a = (i / n) * Math.PI * 2 + this.clock * 0.1;
      const r0 = base;
      const r1 = base + (v + sig.kick * 0.4) * Math.min(w, h) * 0.3;
      c.strokeStyle = `hsl(${((p.hue + i / n + this.clock * 0.03) * 360) % 360} 90% ${40 + v * 30}%)`;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.stroke();
    }
  }
}
