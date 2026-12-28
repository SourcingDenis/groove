// What every reel draws with: easing, type, the notes and the sound of a beat, the end card.
export const W = 1080, H = 1920, FPS = 30;
export const C = { bg: '#141414', panel: '#1e1e1e', line: '#3d3d3d', dim: '#6f6f6f', soft: '#b4b4b4', ink: '#f2f2f2', amber: '#ffb400', blue: '#5cb8ff', orange: '#ff9f5a', green: '#7ddc7a', purple: '#c79bff', teal: '#4de0d0', lime: '#c2e05a', pink: '#ff4fd8', red: '#ff5252' };
export const CLIP = [C.blue, C.orange, C.green, C.purple, '#d9b38c', C.teal, C.lime, '#dcdcdc'];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, x) => a + (b - a) * x;
export const out = (x) => 1 - (1 - x) ** 4;
export const snap = (x) => 1 - Math.pow(2, -10 * x) * Math.cos(x * 9) * (x < 1 ? 1 : 0);
export const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const font = (g, size, weight = 800) => { g.font = `${weight} ${size}px JB`; g.letterSpacing = `${-size * 0.045}px`; };
/** Words that come up from under their own line, one after another; `x` 0..1 in, `away` 0..1 out. */
export function say(g, lines, x, y, size, o = {}) {
  const { t = 1, away = 0, color = C.ink, lead = 1.04, align = 'left', weight = 800, marks = {} } = o;
  font(g, size, weight);
  let n = 0;
  lines.forEach((line, i) => {
    const words = line.split(' ');
    const wide = g.measureText(line).width;
    let at = align === 'center' ? x - wide / 2 : align === 'right' ? x - wide : x;
    const base = y + i * size * lead;
    for (const w of words) {
      const k = out(clamp(t * (1 + words.length * lines.length * 0.16) - n * 0.16)) - out(away);
      g.save();
      g.beginPath(); g.rect(-50, base - size * 0.86, W + 100, size * 1.12); g.clip();
      g.fillStyle = marks[w] ?? color;
      g.fillText(w, at, base + (1 - k) * size * 1.15 * (away ? -1 : 1));
      g.restore();
      at += g.measureText(`${w} `).width;
      n++;
    }
  });
}
export function fit(g, text, wide, weight = 800) { font(g, 100, weight); return (100 * wide) / g.measureText(text).width; }

/** A beat as data: its project, and each track's sound at any moment of the eight bars. */
export async function loadBeat(name, scene = 'Drop') {
  const { fromFile } = await import('../../src/projects.ts');
  const project = fromFile(await (await fetch(`/promo/out/beats/${name}.groove`)).text()).project;
  const s = project.patterns.findIndex((p) => p.name === scene);
  const pt = project.patterns[s];
  const bar = 240 / project.bpm;
  const tracks = {};
  await Promise.all(project.tracks.map(async (t, i) => {
    if (!pt.has[i]) return;
    const hits = [];
    for (let k = 0; k < 128; k++) { const x = pt.steps[i][k % pt.trackLen[i]]; if (x.on) hits.push({ s: k, n: x.notes, l: x.len ?? 1, v: x.vel, slide: !!x.slide, accent: !!x.accent, d: x.nudge ?? 0, r: x.ratchet ?? 1 }); }
    tracks[t.name] = { ...(await load(`/promo/out/stems/${name}/${scene}-${t.name}.s16`, bar)), name: t.name, kind: t.kind, color: CLIP[t.color % 8], hits, track: t };
  }));
  return { name, project, scene, bpm: project.bpm, bar, tracks, list: Object.values(tracks) };
}
/** a stem that is not rendered yet is silence (the dev server answers with a page) */
export async function load(url, bar) {
  const r = await fetch(url);
  return sound(r.ok && !(r.headers.get('content-type') ?? '').includes('html') ? new Int16Array(await r.arrayBuffer()) : null, bar);
}
export function sound(pcm, bar) {
  const n = pcm ? pcm.length / 2 : 1;
  const win = 735; // a sixtieth of a second
  const env = new Float32Array(Math.ceil(n / win));
  let max = 1e-6;
  if (pcm) for (let i = 0; i < env.length; i++) { let e = 0; for (let k = i * win; k < Math.min(n, (i + 1) * win); k++) e += ((pcm[2 * k] + pcm[2 * k + 1]) / 65536) ** 2; env[i] = Math.sqrt(e / win); max = Math.max(max, env[i]); }
  return {
    /** loudness 0..1 at `b` bars */
    at: (b) => env[Math.floor(((((b % 8) + 8) % 8) * bar * 44100) / win) % env.length] / max,
    /** `len` samples from `b` bars on */
    wave: (b, len) => { const o = new Float32Array(len); if (!pcm) return o; const from = Math.floor((((b % 8) + 8) % 8) * bar * 44100); for (let i = 0; i < len; i++) { const k = ((from + i) % n) * 2; o[i] = (pcm[k] + pcm[k + 1]) / 65536; } return o; },
  };
}
/** how recently a track was hit, 1 at the hit, falling over `steps` */
export const hitAt = (tr, b, steps = 3) => { const s = (((b % 8) + 8) % 8) * 16; let d = 99; for (const h of tr.hits) if (h.s <= s) d = Math.min(d, s - h.s); return clamp(1 - d / steps); };

/** The notes of some tracks on one roll, seen from bar `from` for `bars` bars. */
export function roll(g, tracks, b, box, o = {}) {
  const { from = 0, bars = 2, pad = 0.12, tint } = o;
  const all = tracks.flatMap((t) => t.hits.flatMap((h) => h.n));
  const [lo, hi] = [Math.min(...all) - 1, Math.max(...all) + 1];
  const { x, y, w, h } = box;
  const cell = w / (bars * 16), row = h / (hi - lo + 1);
  g.save(); g.beginPath(); g.rect(x - 4, y - 4, w + 8, h + 8); g.clip();
  g.strokeStyle = C.line; g.lineWidth = 2;
  for (let i = 0; i <= bars * 4; i++) { g.globalAlpha = i % 4 ? 0.35 : 0.9; g.beginPath(); g.moveTo(x + i * cell * 4, y); g.lineTo(x + i * cell * 4, y + h); g.stroke(); }
  g.globalAlpha = 1;
  const now = (((b % 8) + 8) % 8) * 16;
  for (const t of tracks) for (const n of t.hits) {
    const s = n.s - from * 16;
    if (s + n.l < 0 || s >= bars * 16) continue;
    const on = now >= n.s && now < n.s + clamp(n.l, 1, 4);
    const seen = o.reveal === undefined ? 1 : clamp(o.reveal * bars * 16 - s);
    if (seen <= 0) continue;
    for (const p of n.n) {
      const ry = y + (hi - p) * row;
      g.fillStyle = on ? '#fff' : (tint?.(n, t) ?? t.color);
      g.globalAlpha = on ? 1 : 0.55 + 0.45 * n.v;
      const grow = on ? 4 : 0;
      g.beginPath(); g.roundRect(x + s * cell + cell * pad * 0.5 - grow, ry + row * pad - grow, Math.max(cell * 0.7, n.l * cell - cell * pad) * seen + grow * 2, Math.max(8, row * (1 - 2 * pad)) + grow * 2, 8); g.fill();
    }
  }
  g.globalAlpha = 1;
  if (o.head !== false) { const px = x + (now - from * 16) * cell; if (px >= x && px <= x + w) { g.fillStyle = '#fff'; g.fillRect(px - 2, y, 4, h); } }
  g.restore();
}

const RING = 'M271.81 84.73A172 172 0 0 1 357.1 116.85L317.09 164.52A110 110 0 0 0 272.98 147.32Z|M414.83 322A172 172 0 0 1 349.06 400.65L321.21 344.58A110 110 0 0 0 344 322Z|M315.03 417.55A172 172 0 0 1 231.13 426.19L246.97 365.63A110 110 0 0 0 287.18 361.49Z|M194.37 416.58A172 172 0 0 1 125.44 367.97L177.17 332.72A110 110 0 0 0 210.2 356.01Z|M104.04 336.57A172 172 0 0 1 84.01 254.64L146.17 262.05A110 110 0 0 0 155.77 301.32Z|M88.5 216.91A172 172 0 0 1 127.22 141.98L169.22 188.4A110 110 0 0 0 150.66 224.32Z|M155.4 116.49A172 172 0 0 1 233.81 85.44L234.98 148.03A110 110 0 0 0 197.4 162.91Z'.split('|').map((d) => new Path2D(d));
/** The mark: seven steps of the ring and the amber bar. `k` 0..1 puts them in one by one. */
export function logo(g, cx, cy, size, k = 1) {
  g.save(); g.translate(cx - (size * 256) / 404, cy - (size * 256) / 404); g.scale(size / 404, size / 404);
  g.lineWidth = 24; g.lineJoin = 'round';
  const order = [6, 5, 4, 3, 2, 1, 0];
  order.forEach((n, i) => { const a = clamp(k * 9 - i); if (!a) return; g.globalAlpha = a; g.fillStyle = g.strokeStyle = '#ececee'; g.fill(RING[n]); g.stroke(RING[n]); });
  const bar = out(clamp((k * 9 - 7) / 2));
  if (bar) { g.globalAlpha = 1; g.fillStyle = C.amber; g.beginPath(); g.roundRect(262, 216, 178 * bar, 80, 12); g.fill(); }
  g.restore();
}
/** The full stop: one line, the mark, the address. `s` seconds since it came. */
export function endCard(g, s, lines, o = {}) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  logo(g, W / 2, 620, 420, clamp(s / 0.5));
  const size = Math.min(o.size ?? 108, ...lines.map((l) => fit(g, l, 920)));
  say(g, lines, W / 2, 1010, size, { t: clamp((s - 0.1) / 0.6), align: 'center' });
  const k = out(clamp((s - 0.35) / 0.4));
  if (k > 0) {
    const y = 1010 + lines.length * size * 1.04 + 40, w = 800 * k;
    g.fillStyle = C.amber; g.beginPath(); g.roundRect(W / 2 - w / 2, y, w, 128, 64); g.fill();
    if (k > 0.8) { g.fillStyle = '#000'; font(g, 60); g.textAlign = 'center'; g.fillText(o.pill ?? 'groovebox.online', W / 2, y + 84); g.textAlign = 'left'; }
    g.globalAlpha = clamp((s - 0.6) / 0.3); g.fillStyle = C.soft; font(g, 38, 500); g.textAlign = 'center'; g.fillText(o.sub ?? 'free, in your browser', W / 2, y + 206); g.textAlign = 'left'; g.globalAlpha = 1;
  }
}
/** The same picture under the whole reel: a faint grid of steps that lights with the kick. */
export function floor(g, b, kick, color = C.amber) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const s = Math.floor(b * 16) % 16;
  for (let i = 0; i < 16; i++) { g.fillStyle = i === s ? color : C.line; g.globalAlpha = i === s ? 1 : i % 4 ? 0.35 : 0.8; g.fillRect(70 + i * 58.9, 1660, 48, i === s ? 14 + 10 * kick : 14); }
  g.globalAlpha = 1;
}
